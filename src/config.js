const path = require("node:path");
require("dotenv").config();

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

const crossfade = Number(process.env.AUTOMIX_CROSSFADE || 8);
const maxTempoShift = Number(process.env.AUTOMIX_MAX_TEMPO_SHIFT || 6);

module.exports = {
  token: required("DISCORD_TOKEN"),
  clientId: required("CLIENT_ID"),
  guildId: process.env.GUILD_ID || null,
  musicLibrary: path.resolve(process.env.MUSIC_LIBRARY || "./music"),
  soundcloudClientId: process.env.SOUNDCLOUD_CLIENT_ID || null,
  soundcloudClientSecret: process.env.SOUNDCLOUD_CLIENT_SECRET || null,
  crossfadeSeconds: Number.isFinite(crossfade) ? Math.min(12, Math.max(2, crossfade)) : 8,
  maxTempoShift: Number.isFinite(maxTempoShift) ? Math.min(10, Math.max(0, maxTempoShift)) : 6
};
