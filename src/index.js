const fs = require("node:fs");
const path = require("node:path");
const { Client, GatewayIntentBits, Events, MessageFlags } = require("discord.js");
const { joinVoiceChannel, createAudioPlayer, NoSubscriberBehavior, AudioPlayerStatus, VoiceConnectionStatus, entersState } = require("@discordjs/voice");
const config = require("./config");
const { AutomixManager } = require("./automix/automix-manager");
const { validateSource } = require("./automix/audio-utils");

const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates] });
const sessions = new Map();

function sessionFor(guildId) { return sessions.get(guildId); }
function resolveTrack(query) {
  const source = validateSource(query, config.musicLibrary);
  const title = source.startsWith("https://") ? new URL(source).pathname.split("/").pop() || "Direct audio stream" : path.basename(source);
  return { source, title };
}

client.once(Events.ClientReady, ready => console.log(`Automix online as ${ready.user.tag}`));

client.on(Events.InteractionCreate, async interaction => {
  if (!interaction.isChatInputCommand()) return;
  const reply = content => interaction.reply({ content, flags: MessageFlags.Ephemeral });
  try {
    const name = interaction.commandName;
    if (name === "play") {
      const member = interaction.member;
      const channel = member?.voice?.channel;
      if (!channel) return reply("Join a voice channel first.");
      await interaction.deferReply();
      let session = sessionFor(interaction.guildId);
      if (!session) {
        const connection = joinVoiceChannel({
          channelId: channel.id, guildId: interaction.guildId,
          adapterCreator: interaction.guild.voiceAdapterCreator,
          selfDeaf: true
        });
        await entersState(connection, VoiceConnectionStatus.Ready, 20_000);
        const player = createAudioPlayer({ behaviors: { noSubscriber: NoSubscriberBehavior.Pause } });
        connection.subscribe(player);
        const manager = new AutomixManager({
          player,
          settings: { crossfadeSeconds: config.crossfadeSeconds, maxTempoShift: config.maxTempoShift },
          onStatus: status => {
            if (status.type === "error") console.error("Automix:", status.error);
            if (status.type === "mix") console.log(`Mixing: ${status.current.title}`);
          }
        });
        session = { connection, player, manager };
        sessions.set(interaction.guildId, session);
        player.on(AudioPlayerStatus.Idle, () => {
          if (!manager.child && manager.current) setImmediate(() => manager.playNext());
        });
        connection.on(VoiceConnectionStatus.Disconnected, async () => {
          try { await Promise.race([entersState(connection, VoiceConnectionStatus.Signalling, 5_000), entersState(connection, VoiceConnectionStatus.Connecting, 5_000)]); }
          catch { manager.stop(); connection.destroy(); sessions.delete(interaction.guildId); }
        });
      } else if (session.connection.joinConfig.channelId !== channel.id) {
        return interaction.editReply("I'm already playing in another voice channel in this server.");
      }
      const track = resolveTrack(interaction.options.getString("query", true));
      await session.manager.enqueue(track);
      return interaction.editReply(`Added **${track.title}**. The automatic DJ engine will handle the transition.`);
    }

    const session = sessionFor(interaction.guildId);
    if (name === "queue") {
      const items = session?.manager.queue || [];
      return reply(items.length ? items.map((t, i) => `${i + 1}. ${t.title} (${t.analysis?.bpm || "BPM n/a"})`).join("\n") : "The queue is empty.");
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
    if (name === "skip") { session.manager.skip(); return reply("Skipped."); }
    if (name === "pause") { session.manager.pause(); return reply("Paused."); }
    if (name === "resume") { session.manager.resume(); return reply("Resumed."); }
    if (name === "stop") {
      session.manager.stop();
      session.connection.destroy();
      sessions.delete(interaction.guildId);
      return reply("Stopped playback and left the voice channel.");
    }
  } catch (error) {
    console.error(error);
    const message = `Music error: ${error.message}`;
    if (interaction.deferred || interaction.replied) await interaction.editReply(message).catch(() => {});
    else await reply(message).catch(() => {});
  }
});

client.login(config.token);
