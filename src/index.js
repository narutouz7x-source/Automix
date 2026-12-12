const path = require("node:path");
const { Client, GatewayIntentBits, Events, MessageFlags } = require("discord.js");
const { joinVoiceChannel, createAudioPlayer, NoSubscriberBehavior, VoiceConnectionStatus, entersState } = require("@discordjs/voice");
const config = require("./config");
const { AutomixManager } = require("./automix/automix-manager");
const { validateSource } = require("./automix/audio-utils");

const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates] });
const sessions = new Map();

function sessionFor(guildId) { return sessions.get(guildId); }

function resolveTrack(query) {
  const source = validateSource(query, config.musicLibrary);
  const title = source.startsWith("https://")
    ? new URL(source).pathname.split("/").pop() || "Direct audio stream"
    : path.basename(source);
  return { source, title };
}

client.once(Events.ClientReady, ready => console.log(`Automix online as ${ready.user.tag}`));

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
      if (!session) {
        const connection = joinVoiceChannel({
          channelId: channel.id,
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
            if (status.type === "mix") {
              console.log(`Transition: ${status.current.title} → ${status.next.title}`);
            }
          },
          onIdle: () => console.log(`Queue finished in guild ${interaction.guildId}`)
        });

        session = { connection, player, manager };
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
      } else if (session.connection.joinConfig.channelId !== channel.id) {
        return interaction.editReply("I'm already playing in another voice channel in this server.");
      }

      const track = resolveTrack(interaction.options.getString("query", true));
      await session.manager.enqueue(track);
      return interaction.editReply(`Added **${track.title}**. Automix will handle the transition automatically.`);
    }

    const session = sessionFor(interaction.guildId);

    if (name === "queue") {
      const items = session?.manager.queue || [];
      return reply(items.length
        ? items.map((track, index) => `${index + 1}. ${track.title} (${track.analysis?.bpm || "BPM n/a"})`).join("\n")
        : "The upcoming queue is empty.");
    }

    if (name === "automix") {
      if (!session) return reply("Start playback first with /play.");
      const enabled = interaction.options.getBoolean("enabled");
      const crossfade = interaction.options.getInteger("crossfade_seconds");
      if (enabled !== null) session.manager.setAutomix(enabled);
      if (crossfade !== null) session.manager.setCrossfade(crossfade);
      return reply(`Automix: **${session.manager.enabled ? "ON" : "OFF"}** · Crossfade: **${session.manager.settings.crossfadeSeconds}s**`);
    }

    if (!session) return reply("Nothing is playing.");
    if (name === "skip") {
      session.manager.skip();
      return reply("Skipped.");
    }
    if (name === "pause") {
      session.manager.pause();
      return reply("Paused.");
    }
    if (name === "resume") {
      session.manager.resume();
      return reply("Resumed.");
    }
    if (name === "stop") {
      session.manager.stop();
      session.connection.destroy();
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
