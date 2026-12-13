const { SlashCommandBuilder } = require("discord.js");

module.exports = [
  new SlashCommandBuilder().setName("play").setDescription("Search and play music through the configured audio backend")
    .addStringOption(o => o.setName("query").setDescription("Track name, HTTPS URL, or Lavalink source query (e.g. scsearch:...)").setRequired(true)),
  new SlashCommandBuilder().setName("queue").setDescription("Show the upcoming queue"),
  new SlashCommandBuilder().setName("skip").setDescription("Skip the current track"),
  new SlashCommandBuilder().setName("pause").setDescription("Pause playback"),
  new SlashCommandBuilder().setName("resume").setDescription("Resume playback"),
  new SlashCommandBuilder().setName("stop").setDescription("Stop music and leave voice"),
  new SlashCommandBuilder().setName("automix").setDescription("Enable or disable automatic queue progression")
    .addBooleanOption(o => o.setName("enabled").setDescription("Enable automatic next-track playback"))
    .addIntegerOption(o => o.setName("crossfade_seconds").setDescription("FFmpeg backend only: crossfade duration (2-12 seconds)").setMinValue(2).setMaxValue(12))
].map(command => command.toJSON());
