const { validateSource } = require("./audio-utils");

const SOUNDCLOUD_API = "https://api.soundcloud.com";
const SOUNDCLOUD_AUTH = "https://secure.soundcloud.com/oauth/token";
const SOUNDCloud_HOSTS = new Set(["soundcloud.com", "www.soundcloud.com", "m.soundcloud.com"]);

let cachedToken = null;
let tokenExpiresAt = 0;

function isSoundCloudUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && SOUNDCloud_HOSTS.has(url.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function safeHttpsUrl(value) {
  let url;
  try { url = new URL(value); } catch { throw new Error("Provider returned an invalid stream URL"); }
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new Error("Only secure public audio streams are supported");
  }
  return url.toString();
}

async function getSoundCloudToken(config) {
  if (cachedToken && Date.now() < tokenExpiresAt - 60_000) return cachedToken;
  if (!config.soundcloudClientId || !config.soundcloudClientSecret) {
    throw new Error("SoundCloud is not configured. Add SOUNDCLOUD_CLIENT_ID and SOUNDCLOUD_CLIENT_SECRET to .env.");
  }

  const credentials = Buffer.from(
    `${config.soundcloudClientId}:${config.soundcloudClientSecret}`
  ).toString("base64");
  const response = await fetch(SOUNDCLOUD_AUTH, {
    method: "POST",
    headers: {
      Authorization: `Basic ${credentials}`,
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json"
    },
    body: "grant_type=client_credentials",
    signal: AbortSignal.timeout(12_000)
  });
  if (!response.ok) {
    throw new Error(`SoundCloud authentication failed (HTTP ${response.status}). Check the app credentials.`);
  }
  const data = await response.json();
  if (!data.access_token) throw new Error("SoundCloud did not return an access token.");
  cachedToken = data.access_token;
  tokenExpiresAt = Date.now() + Math.max(60, Number(data.expires_in) || 3600) * 1000;
  return cachedToken;
}

async function soundCloudRequest(url, token, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      Accept: "application/json; charset=utf-8",
      Authorization: `OAuth ${token}`,
      ...(options.headers || {})
    },
    signal: options.signal || AbortSignal.timeout(12_000)
  });
  if (response.status === 429) throw new Error("SoundCloud rate limit reached. Please wait a moment and try again.");
  if (!response.ok && !(response.status >= 300 && response.status < 400)) {
    throw new Error(`SoundCloud request failed (HTTP ${response.status}).`);
  }
  return response;
}

async function getPlayableTrackStream(track, token) {
  if (!track || track.kind !== "track") throw new Error("That SoundCloud link is not a track.");
  if (track.access !== "playable" || track.streamable === false) {
    throw new Error("That SoundCloud track is not available for streaming.");
  }

  const response = await soundCloudRequest(
    `${SOUNDCLOUD_API}/tracks/${encodeURIComponent(track.id)}/stream`,
    token,
    { redirect: "manual" }
  );

  if (response.status >= 300 && response.status < 400) {
    const location = response.headers.get("location");
    if (!location) throw new Error("SoundCloud did not provide a playable stream URL.");
    return safeHttpsUrl(new URL(location, SOUNDCLOUD_API).toString());
  }

  const payload = await response.json().catch(() => null);
  const progressive = payload?.transcodings?.find(item => item?.format?.protocol === "progressive");
  if (!progressive?.url) throw new Error("SoundCloud did not provide a supported progressive audio stream.");
  const transcoding = await soundCloudRequest(progressive.url, token, { redirect: "manual" });
  if (transcoding.status >= 300 && transcoding.status < 400) {
    const location = transcoding.headers.get("location");
    if (location) return safeHttpsUrl(new URL(location, SOUNDCLOUD_API).toString());
  }
  if (transcoding.ok && transcoding.url && transcoding.url !== progressive.url) {
    return safeHttpsUrl(transcoding.url);
  }
  throw new Error("Unable to resolve the SoundCloud audio stream.");
}

function toTrack(track, streamUrl) {
  return {
    source: streamUrl,
    title: track.title || "SoundCloud track",
    provider: "SoundCloud",
    attribution: {
      creator: track.user?.username || track.publisher_metadata?.artist || "Unknown creator",
      url: track.permalink_url || null
    },
    artworkUrl: track.artwork_url || null
  };
}

async function resolveSoundCloud(input, config) {
  const token = await getSoundCloudToken(config);
  let track;
  if (isSoundCloudUrl(input)) {
    const resolveUrl = new URL(`${SOUNDCLOUD_API}/resolve`);
    resolveUrl.searchParams.set("url", input);
    track = await (await soundCloudRequest(resolveUrl, token)).json();
  } else {
    const searchUrl = new URL(`${SOUNDCLOUD_API}/tracks`);
    searchUrl.searchParams.set("q", input);
    searchUrl.searchParams.set("access", "playable");
    searchUrl.searchParams.set("limit", "10");
    searchUrl.searchParams.set("linked_partitioning", "true");
    const results = await (await soundCloudRequest(searchUrl, token)).json();
    const collection = Array.isArray(results) ? results : results.collection;
    track = collection?.find(item => item?.kind === "track" && item?.access === "playable" && item?.streamable !== false);
  }

  if (!track) throw new Error("No playable SoundCloud track matched that search.");
  const streamUrl = await getPlayableTrackStream(track, token);
  return toTrack(track, streamUrl);
}

async function resolveTrackQuery(query, config) {
  if (typeof query !== "string" || !query.trim()) throw new Error("Enter a track name, local filename, direct audio URL, or SoundCloud link.");
  const input = query.trim();

  if (isSoundCloudUrl(input)) return resolveSoundCloud(input, config);

  if (/^https:\/\//i.test(input)) {
    return {
      source: validateSource(input, config.musicLibrary),
      title: new URL(input).pathname.split("/").filter(Boolean).pop() || "Direct audio stream",
      provider: "Direct URL",
      attribution: null
    };
  }

  try {
    const source = validateSource(input, config.musicLibrary);
    return { source, title: require("node:path").basename(source), provider: "Local library", attribution: null };
  } catch (localError) {
    if (config.soundcloudClientId && config.soundcloudClientSecret) {
      return resolveSoundCloud(input, config);
    }
    throw new Error("Track not found in the local music library. Configure SoundCloud API credentials to enable SoundCloud search.");
  }
}

module.exports = { resolveTrackQuery, isSoundCloudUrl };
