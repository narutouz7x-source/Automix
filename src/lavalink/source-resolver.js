function parseSearchInput(input, defaultPrefix) {
  const value = String(input || "").trim();
  if (!value) throw new Error("Enter a track name or a supported source URL.");
  if (/^https:\/\//i.test(value)) return { query: value };
  const explicit = value.match(/^([a-z][a-z0-9_-]{1,24}):\s*(.+)$/i);
  if (explicit) return { query: explicit[2].trim(), source: explicit[1].toLowerCase() };
  return { query: value, source: String(defaultPrefix || "ytmsearch:").replace(/:$/, "") };
}

function buildSearchQuery(input, defaultPrefix) {
  const parsed = parseSearchInput(input, defaultPrefix);
  return parsed.source ? `${parsed.source}:${parsed.query}` : parsed.query;
}

async function resolveLavalinkTrack(player, input, requester, defaultPrefix) {
  const query = parseSearchInput(input, defaultPrefix);
  const result = await player.search(query, requester);
  const tracks = Array.isArray(result?.tracks) ? result.tracks : [];
  if (!tracks.length) {
    const detail = result?.exception?.message || result?.loadType || "No matching tracks";
    throw new Error(`Lavalink could not resolve that query: ${detail}`);
  }

  const track = tracks[0];
  const info = track.info || {};
  return {
    title: info.title || "Unknown track",
    provider: info.sourceName || query.source || "Lavalink source",
    uri: info.uri || input,
    duration: info.length || info.duration || 0,
    attribution: info.author || null,
    lavalinkTrack: track
  };
}

module.exports = { buildSearchQuery, parseSearchInput, resolveLavalinkTrack };
