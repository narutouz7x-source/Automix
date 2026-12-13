# Automix Discord

A standalone Node.js Discord music bot with **Lavalink v4 playback** and an optional local FFmpeg Automix backend.

## Requirements
- Node.js 20.11+
- A Discord application/bot with the **bot** and **applications.commands** scopes
- Voice permissions: Connect, Speak, Use Voice Activity
- A reachable Lavalink v4 server for the default backend
- FFmpeg and ffprobe only when using the optional FFmpeg backend

## Hosting setup (Lavalink v4)
1. Copy `.env.example` to `.env` or enter the variables in your hosting provider's environment settings.
2. Set `DISCORD_TOKEN` and `CLIENT_ID`.
3. Set `PLAYBACK_BACKEND=lavalink`.
4. Set `LAVALINK_HOST`, `LAVALINK_PORT`, `LAVALINK_PASSWORD`, and `LAVALINK_SECURE` to match your existing Lavalink v4 server.
5. Run `npm install`, then `npm run register`, then `npm start`.

Do not commit your real bot token or Lavalink password. The Lavalink server must be reachable from the bot hosting environment; localhost only works if both processes share the same machine/network namespace.

## Commands
- `/play query` — searches using the configured Lavalink source, accepts HTTPS URLs, and accepts explicit source prefixes such as `scsearch:` when the corresponding source/plugin is enabled on your node.
- `/queue`, `/skip`, `/pause`, `/resume`, `/stop`
- `/automix enabled` — enable or disable automatic next-track playback.
- `/automix crossfade_seconds` — FFmpeg backend only.

## Lavalink source and plugin support
The bot delegates track resolution and playback to Lavalink. Search providers and plugin-specific source prefixes depend on what is installed and enabled on your Lavalink node. The bot does not install plugins or assume that a provider is available. For example, a source prefix is usable only when your server exposes that source.

The bot forwards Discord gateway voice-state packets to the Lavalink client, creates one Lavalink player per guild, and uses Lavalink's v4 REST/WebSocket session handling through `lavalink-client`. Node connection errors are logged to the hosting console.

## Automix behavior and limitation
In Lavalink mode, Automix provides queue management and automatic sequential track progression. Standard Lavalink v4 playback does **not** expose a generic PCM output stream for the bot to blend two tracks with its own FFmpeg crossfade pipeline. Therefore true overlapping crossfades and the existing BPM/tempo-matched PCM mix are not claimed in Lavalink mode. The existing FFmpeg backend remains available by setting `PLAYBACK_BACKEND=ffmpeg`; that backend retains the original local/direct/SoundCloud resolver and PCM transition engine.

## FFmpeg backend
1. Install FFmpeg and ffprobe and verify both are available on PATH.
2. Set `PLAYBACK_BACKEND=ffmpeg`.
3. Configure `MUSIC_LIBRARY` and optional SoundCloud API credentials.
4. Add audio you own or are licensed to play to the music library.

## Provider and rights notes
Use only sources and plugins whose terms permit the intended playback. Spotify links do not provide unrestricted audio streams for rebroadcast. This bot does not scrape or extract audio from websites. Respect provider terms, attribution requirements, copyright law, and Discord rules.

## Checks
- `npm run check` performs JavaScript syntax checks.
- `npm test` runs the automated test suite.
- A live voice playback test still requires valid Discord credentials and a reachable Lavalink node.
