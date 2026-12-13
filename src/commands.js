const { SlashCommandBuilder } = require("discord.js");

module.exports = [
  new SlashCommandBuilder().setName("play").setDescription("Play from your library, a direct URL, or SoundCloud")
    .addStringOption(o => o.setName("query").setDescription("Filename, HTTPS audio URL, SoundCloud URL, or SoundCloud search").setRequired(true)),
  new SlashCommandBuilder().setName("queue").setDescription("Show the upcoming queue"),
  new SlashCommandBuilder().setName("skip").setDescription("Skip the current track or mix"),
  new SlashCommandBuilder().setName("pause").setDescription("Pause playback"),
  new SlashCommandBuilder().setName("resume").setDescription("Resume playback"),
  new SlashCommandBuilder().setName("stop").setDescription("Stop music and leave voice"),
  new SlashCommandBuilder().setName("automix").setDescription("Configure automatic DJ transitions")
    .addBooleanOption(o => o.setName("enabled").setDescription("Enable automatic mixing"))
    .addIntegerOption(o => o.setName("crossfade_seconds").setDescription("Crossfade duration (2-12 seconds)").setMinValue(2).setMaxValue(12))
].map(command => command.toJSON());
