const URL_PATTERN = /^https:\/\//i;
const SOURCE_PREFIX_PATTERN = /^[a-z][a-z0-9_-]{1,24}search:/i;

function buildSearchQuery(input, defaultPrefix) {
  const query = String(input || "").trim();
  if (!query) throw new Error("Enter a track name or a supported source URL.");
  if (URL_PATTERN.test(query) || SOURCE_PREFIX_PATTERN.test(query)) return query;
  if (/^[a-z][a-z0-9_-]{1,24}:/i.test(query)) return query;
  return `${defaultPrefix}${query}`;
}

async function resolveLavalinkTrack(lavalink, input, requester, defaultPrefix) {
  const query = buildSearchQuery(input, defaultPrefix);
  const result = await lavalink.search(query, requester);
  const tracks = Array.isArray(result?.tracks) ? result.tracks : [];
  if (!tracks.length) {
    const detail = result?.exception?.message || result?.loadType || "No matching tracks";
    throw new Error(`Lavalink could not resolve that query: ${detail}`);
  }

  const track = tracks[0];
  const info = track.info || {};
  return {
    title: info.title || "Unknown track",
    provider: info.sourceName || "Lavalink source",
    uri: info.uri || query,
    duration: info.length || 0,
    attribution: info.author || null,
    lavalinkTrack: track
  };
}

module.exports = { buildSearchQuery, resolveLavalinkTrack };
