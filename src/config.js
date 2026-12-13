const path = require("node:path");
require("dotenv").config();

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function optionalNumber(name, fallback, min, max) {
  const value = Number(process.env[name] || fallback);
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

const playbackBackend = (process.env.PLAYBACK_BACKEND || "lavalink").toLowerCase();
if (!["lavalink", "ffmpeg"].includes(playbackBackend)) {
  throw new Error("PLAYBACK_BACKEND must be either 'lavalink' or 'ffmpeg'.");
}

const config = {
  token: required("DISCORD_TOKEN"),
  clientId: required("CLIENT_ID"),
  guildId: process.env.GUILD_ID || null,
  playbackBackend,
  musicLibrary: path.resolve(process.env.MUSIC_LIBRARY || "./music"),
  soundcloudClientId: process.env.SOUNDCLOUD_CLIENT_ID || null,
  soundcloudClientSecret: process.env.SOUNDCLOUD_CLIENT_SECRET || null,
  crossfadeSeconds: optionalNumber("AUTOMIX_CROSSFADE", 8, 2, 12),
  maxTempoShift: optionalNumber("AUTOMIX_MAX_TEMPO_SHIFT", 6, 0, 10),
  lavalinkSearchPrefix: process.env.LAVALINK_SEARCH_PREFIX || "ytmsearch:"
};

if (playbackBackend === "lavalink") {
  config.lavalinkHost = required("LAVALINK_HOST");
  config.lavalinkPassword = required("LAVALINK_PASSWORD");
  config.lavalinkPort = optionalNumber("LAVALINK_PORT", 2333, 1, 65535);
  config.lavalinkSecure = /^(1|true|yes)$/i.test(process.env.LAVALINK_SECURE || "false");
}

module.exports = config;
