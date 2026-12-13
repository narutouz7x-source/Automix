# Automix Discord

A standalone Node.js Discord music bot with an automatic, FFmpeg-powered transition pipeline. It is designed as an independent experimental bot and does not modify or depend on another bot.

## Requirements
- Node.js 20.11+
- FFmpeg and ffprobe installed and available on PATH
- A Discord application/bot with the **bot** and **applications.commands** scopes
- Voice permissions: Connect, Speak, Use Voice Activity

## Setup
1. Install FFmpeg and verify `ffmpeg -version` and `ffprobe -version`.
2. Copy `.env.example` to `.env`.
3. Set `DISCORD_TOKEN`, `CLIENT_ID`, and optionally `GUILD_ID`.
4. Run `npm install`.
5. Put audio files you own or are licensed to play in `MUSIC_LIBRARY`.
6. To enable SoundCloud search and track links, register a SoundCloud API app and set `SOUNDCLOUD_CLIENT_ID` and `SOUNDCLOUD_CLIENT_SECRET` in `.env`. Never commit credentials.
7. Run `npm run register`, then `npm start`.

## Commands
- `/play query` — local filename, authorized direct HTTPS audio URL, SoundCloud track URL, or SoundCloud search (when configured).
- `/queue`, `/skip`, `/pause`, `/resume`, `/stop`
- `/automix enabled` — enable/disable automatic transitions.
- `/automix crossfade_seconds` — set overlap length.

## Source architecture
`src/automix/source-manager.js` normalizes provider input into track objects. Current adapters:
- Local music library.
- Direct HTTPS audio URLs.
- SoundCloud public tracks and search through the official SoundCloud API. Tracks must be marked playable; blocked, preview-only, private, or restricted tracks are rejected. The bot includes creator and SoundCloud permalink attribution in its response.

The source resolver is separate from the PCM/FFmpeg mixing engine, so additional providers can be added without rewriting the mixer.

### Provider limitations
- Spotify links can identify tracks, but Spotify does not provide unrestricted audio streams for a Discord bot to rebroadcast. Spotify is not treated as an audio source.
- YouTube's API provides video metadata, not a raw audio stream for this pipeline. This bot does not scrape YouTube or extract/download its audiovisual content.
- Other providers require an official API that permits the intended playback model.

Ensure you have permission to play each source and comply with provider terms, attribution requirements, copyright law, and Discord rules.

## Transition pipeline
The queue manager prepares the next track before the current one finishes. FFmpeg decodes two permitted audio sources, applies bounded tempo adjustment when analysis confidence is sufficient, and renders an equal-power crossfade into one 48 kHz stereo PCM stream for Discord. The next track resumes after the portion consumed by the previous crossfade, avoiding replaying the overlap.

The analyzer estimates tempo from decoded audio using onset-envelope autocorrelation and reports confidence. Weak analysis falls back to a plain crossfade. This initial implementation does not claim studio-grade key recognition, stem separation, or guaranteed beat-grid/downbeat accuracy.

## Notes
- This is an experimental foundation; real-world listening tests are still required.
- Crossfade duration is clamped to 2–12 seconds.
- Tempo correction is limited by `AUTOMIX_MAX_TEMPO_SHIFT`.
- Keep the bot in a voice channel while the queue is active.
