# Automix Discord

A standalone Node.js Discord music bot with an automatic, FFmpeg-powered transition pipeline. It is designed as an independent experimental bot and does not modify or depend on another bot.

## Requirements

- Node.js 20.11+
- FFmpeg and ffprobe installed and available on PATH
- A Discord application/bot with the **bot** and **applications.commands** scopes
- Voice permissions: Connect, Speak, Use Voice Activity

## Setup

1. Install FFmpeg for your operating system and verify `ffmpeg -version` and `ffprobe -version`.
2. Copy `.env.example` to `.env`.
3. Set `DISCORD_TOKEN`, `CLIENT_ID`, and optionally `GUILD_ID`.
4. Run `npm install`.
5. Put audio files you own or are licensed to play in the directory configured by `MUSIC_LIBRARY`.
6. Run `npm run register` (guild commands update faster when GUILD_ID is supplied).
7. Run `npm start`.

Never commit your `.env` file or bot token.

## Commands

- `/play query` — play a local library file by filename, or a direct audio URL you are authorized to use.
- `/queue` — show the queue.
- `/skip` — skip the current mix segment.
- `/pause` and `/resume` — control playback.
- `/stop` — stop playback and leave voice.
- `/automix enabled` — enable/disable automatic transitions.
- `/automix crossfade_seconds` — set the overlap length.

## How the transition pipeline works

The queue manager prepares the next track before the current one finishes. FFmpeg decodes two permitted audio sources, applies a bounded tempo adjustment when analysis confidence is sufficient, and renders an equal-power crossfade into one 48 kHz stereo PCM stream for Discord. The next pair resumes after the portion of its opening already consumed by the previous crossfade, avoiding replaying the overlap.

The current analyzer estimates tempo from decoded audio using onset-envelope autocorrelation. It deliberately reports confidence and falls back to a plain crossfade when analysis is weak. Musical-key and phrase-boundary detection are represented as conservative planning inputs; this initial implementation does **not** claim studio-grade key recognition, stem separation, or guaranteed beat-grid/downbeat accuracy. Those require validated MIR models and a real-music test corpus.

## Source policy

This bot accepts files inside the configured local music library and direct audio URLs only. It does not scrape streaming platforms, bypass access controls, or download protected content. Ensure you have permission to play each source and comply with the source provider's terms and Discord's rules.

## Notes

- This is an initial working foundation, not a substitute for listening tests across diverse music.
- Crossfade duration is clamped to 2–12 seconds.
- Tempo correction is limited by `AUTOMIX_MAX_TEMPO_SHIFT` and only applied when a plausible tempo estimate exists.
- Keep the bot in a voice channel while the queue is active.
