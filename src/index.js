const { Client, GatewayIntentBits, Events, MessageFlags } = require("discord.js");
const { joinVoiceChannel, createAudioPlayer, NoSubscriberBehavior, VoiceConnectionStatus, entersState } = require("@discordjs/voice");
const config = require("./config");
const { AutomixManager } = require("./automix/automix-manager");
const { resolveTrackQuery } = require("./automix/source-manager");
const { createLavalinkManager } = require("./lavalink/client");
const { resolveLavalinkTrack } = require("./lavalink/source-resolver");
const { LavalinkAutomixManager } = require("./lavalink/automix-manager");

const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates] });
const sessions = new Map();
const lavalink = config.playbackBackend === "lavalink"
  ? createLavalinkManager(client, config)
  : null;
let lavalinkReady = false;
let resolveLavalinkReady;
const lavalinkReadyPromise = new Promise(resolve => { resolveLavalinkReady = resolve; });

function sessionFor(guildId) {
  return sessions.get(guildId);
}

if (lavalink) {
  lavalink.nodeManager.on("connect", () => {
    lavalinkReady = true;
    resolveLavalinkReady();
  });
  lavalink.on("trackEnd", (player, track, payload) => {
    const session = sessionFor(player.guildId);
    if (session) void session.manager.handleTrackEnd(payload?.reason || "finished", track);
  });
  const handleTrackFailure = (player, track, payload) => {
    console.error("Lavalink track error:", payload?.message || payload?.exception?.message || "Unknown error");
    const session = sessionFor(player.guildId);
    if (session) void session.manager.handleTrackEnd("exception", track);
  };
  lavalink.on("trackError", handleTrackFailure);
  lavalink.on("trackStuck", (player, track, payload) => {
    console.warn("Lavalink track stuck:", payload?.thresholdMs || "threshold reached");
    const session = sessionFor(player.guildId);
    if (session) void session.manager.handleTrackEnd("stuck", track);
  });
}

client.once(Events.ClientReady, ready => {
  console.log(`Automix online as ${ready.user.tag}`);
  if (lavalink) {
    void lavalink.init({ ...ready.user }).then(() => {
      if (lavalink.useable) {
        lavalinkReady = true;
        resolveLavalinkReady();
      }
    }).catch(error => console.error("Lavalink initialization failed:", error.message));
  }
});

async function waitForLavalinkReady() {
  if (lavalinkReady) return;
  let timeout;
  try {
    await Promise.race([
      lavalinkReadyPromise,
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error("Lavalink node did not connect within 20 seconds. Check host, port, password, TLS, and server status.")), 20_000);
      })
    ]);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

async function createSession(interaction, voiceChannel) {
  if (config.playbackBackend === "lavalink") {
    await waitForLavalinkReady();
    const manager = new LavalinkAutomixManager({
      lavalink,
      guildId: interaction.guildId,
      voiceChannelId: voiceChannel.id,
      textChannelId: interaction.channelId,
      onStatus: status => {
        if (status.type === "error") console.error("Lavalink playback:", status.error);
        if (status.type === "track") console.log(`Now playing: ${status.current.title}`);
      },
      onIdle: () => console.log(`Queue finished in guild ${interaction.guildId}`)
    });
    await manager.connect();
    const session = { manager, backend: "lavalink", voiceChannelId: voiceChannel.id };
    sessions.set(interaction.guildId, session);
    return session;
  }

  const connection = joinVoiceChannel({
    channelId: voiceChannel.id,
    guildId: interaction.guildId,
    adapterCreator: interaction.guild.voiceAdapterCreator,
    selfDeaf: true
  });
  await entersState(connection, VoiceConnectionStatus.Ready, 20_000);
  const player = createAudioPlayer({
    behaviors: { noSubscriber: NoSubscriberBehavior.Pause }
  });
  connection.subscribe(player);

  const manager = new AutomixManager({
    player,
    settings: {
      crossfadeSeconds: config.crossfadeSeconds,
      maxTempoShift: config.maxTempoShift
    },
    onStatus: status => {
      if (status.type === "error") console.error("Automix:", status.error);
      if (status.type === "mix") console.log(`Transition: ${status.current.title} → ${status.next.title}`);
    },
    onIdle: () => console.log(`Queue finished in guild ${interaction.guildId}`)
  });

  const session = { connection, player, manager, backend: "ffmpeg", voiceChannelId: voiceChannel.id };
  sessions.set(interaction.guildId, session);
  connection.on(VoiceConnectionStatus.Disconnected, async () => {
    try {
      await Promise.race([
        entersState(connection, VoiceConnectionStatus.Signalling, 5_000),
        entersState(connection, VoiceConnectionStatus.Connecting, 5_000)
      ]);
    } catch {
      manager.stop();
      connection.destroy();
      sessions.delete(interaction.guildId);
    }
  });
  return session;
}

client.on(Events.InteractionCreate, async interaction => {
  if (!interaction.isChatInputCommand() || !interaction.inGuild()) return;
  const reply = content => interaction.reply({ content, flags: MessageFlags.Ephemeral });

  try {
    const name = interaction.commandName;
    if (name === "play") {
      const member = await interaction.guild.members.fetch(interaction.user.id);
      const channel = member.voice.channel;
      if (!channel) return reply("Join a voice channel first.");
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      let session = sessionFor(interaction.guildId);
      if (session && session.voiceChannelId !== channel.id) {
        return interaction.editReply("I'm already playing in another voice channel in this server.");
      }
      if (!session) session = await createSession(interaction, channel);

      const input = interaction.options.getString("query", true);
      const track = session.backend === "lavalink"
        ? await resolveLavalinkTrack(session.manager.player, input, interaction.user, config.lavalinkSearchPrefix)
        : await resolveTrackQuery(input, config);

      await session.manager.enqueue(track);
      const source = track.provider ? `\nSource: **${track.provider}**` : "";
      const note = session.backend === "lavalink"
        ? "\nPlayback handled by your Lavalink v4 node."
        : "\nFFmpeg Automix will handle the transition automatically.";
      return interaction.editReply(`Added **${track.title}** to the queue.${source}${note}`);
    }

    const session = sessionFor(interaction.guildId);

    if (name === "queue") {
      const items = session?.manager.queue || [];
      const current = session?.manager.current;
      const lines = [];
      if (current) lines.push(`▶ Now playing: ${current.title}`);
      items.forEach((track, index) => lines.push(`${index + 1}. ${track.title}`));
      return reply(lines.length ? lines.join("\n") : "The upcoming queue is empty.");
    }

    if (name === "automix") {
      if (!session) return reply("Start playback first with /play.");
      const enabled = interaction.options.getBoolean("enabled");
      const crossfade = interaction.options.getInteger("crossfade_seconds");
      if (enabled !== null) session.manager.setAutomix(enabled);
      if (crossfade !== null) {
        if (session.backend === "lavalink") {
          return reply("Crossfade duration is available only with PLAYBACK_BACKEND=ffmpeg. Standard Lavalink playback supports automatic sequential queue progression.");
        }
        session.manager.setCrossfade(crossfade);
      }
      const detail = session.backend === "lavalink"
        ? "Lavalink mode uses automatic sequential transitions; overlapping PCM crossfades are not available in standard Lavalink mode."
        : `Crossfade: ${session.manager.settings.crossfadeSeconds}s.`;
      return reply(`Automix: **${session.manager.enabled ? "ON" : "OFF"}**. ${detail}`);
    }

    if (!session) return reply("Nothing is playing.");
    if (name === "skip") {
      await session.manager.skip();
      return reply("Skipped.");
    }
    if (name === "pause") {
      await session.manager.pause();
      return reply("Paused.");
    }
    if (name === "resume") {
      await session.manager.resume();
      return reply("Resumed.");
    }
    if (name === "stop") {
      await session.manager.stop();
      if (session.connection) session.connection.destroy();
      sessions.delete(interaction.guildId);
      return reply("Stopped playback and left the voice channel.");
    }
  } catch (error) {
    console.error(error);
    const message = `Music error: ${error.message}`;
    if (interaction.deferred || interaction.replied) {
      await interaction.editReply(message).catch(() => {});
    } else {
      await reply(message).catch(() => {});
    }
  }
});

client.login(config.token);

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, async () => {
    for (const session of sessions.values()) {
      await session.manager.stop().catch(() => {});
      session.connection?.destroy();
    }
    client.destroy();
    process.exit(0);
  });
}
