const { spawn } = require("node:child_process");
const { createAudioResource, StreamType } = require("@discordjs/voice");
const { probeDuration } = require("./audio-utils");
const { analyzeTempo } = require("./analyzer");
const { planTransition } = require("./mix-planner");

class AutomixManager {
  constructor(options) {
    this.player = options.player;
    this.settings = options.settings;
    this.queue = [];
    this.current = null;
    this.currentOffset = 0;
    this.child = null;
    this.enabled = true;
    this.busy = false;
    this.playing = false;
    this.generation = 0;
    this.onStatus = options.onStatus || (() => {});
    this.onIdle = options.onIdle || (() => {});
  }

  async prepare(track) {
    const [duration, analysis] = await Promise.all([
      probeDuration(track.source),
      analyzeTempo(track.source).catch(() => ({ bpm: null, confidence: 0 }))
    ]);
    return { ...track, duration, analysis };
  }

  async enqueue(track) {
    const prepared = await this.prepare(track);
    this.queue.push(prepared);
    if (!this.current && !this.playing && !this.busy) void this.playNext();
    return prepared;
  }

  async playNext() {
    if (this.busy || this.playing) return;
    this.busy = true;
    try {
      if (!this.current) {
        this.current = this.queue.shift() || null;
        this.currentOffset = 0;
      }
      if (!this.current) {
        this.busy = false;
        this.onIdle();
        return;
      }

      const active = this.current;
      const next = this.enabled ? this.queue[0] : null;
      if (next) {
        const plan = planTransition(active, next, this.settings);
        const fade = Math.min(
          plan.crossfadeSeconds,
          Math.max(1, active.duration - this.currentOffset - 0.25),
          Math.max(1, next.duration - 0.25)
        );
        plan.crossfadeSeconds = fade;
        this.startPair(active, next, plan);
        this.current = this.queue.shift();
        // atempo speeds/slows the incoming track; convert consumed output time
        // back to the incoming track's source timeline for the next transition.
        this.currentOffset = fade * (plan.tempoMatched ? plan.tempoRatio : 1);
        this.onStatus({ type: "mix", current: active, next, plan });
      } else {
        this.current = null;
        const offset = this.currentOffset;
        this.currentOffset = 0;
        this.startSingle(active, offset);
        this.onStatus({ type: "track", current: active });
      }
    } catch (error) {
      this.current = null;
      this.currentOffset = 0;
      this.onStatus({ type: "error", error });
      setImmediate(() => void this.playNext());
    } finally {
      this.busy = false;
    }
  }

  startSingle(track, offset) {
    const args = ["-hide_banner", "-loglevel", "error"];
    if (offset > 0) args.push("-ss", String(offset));
    args.push("-i", track.source, "-vn", "-ac", "2", "-ar", "48000", "-f", "s16le", "pipe:1");
    this.launch(args);
  }

  startPair(current, next, plan) {
    const args = ["-hide_banner", "-loglevel", "error"];
    if (this.currentOffset > 0) args.push("-ss", String(this.currentOffset));
    args.push("-i", current.source, "-i", next.source);

    const ratio = plan.tempoMatched ? plan.tempoRatio : 1;
    const incomingTempo = ratio === 1 ? "anull" : `atempo=${Math.max(0.5, Math.min(2, ratio))}`;
    const filter = [
      "[0:a]aresample=48000,aformat=sample_fmts=s16:channel_layouts=stereo[a]",
      `[1:a]aresample=48000,aformat=sample_fmts=s16:channel_layouts=stereo,${incomingTempo}[b]`,
      `[a][b]acrossfade=d=${plan.crossfadeSeconds}:c1=tri:c2=tri[out]`
    ].join(";");
    args.push("-filter_complex", filter, "-map", "[out]", "-ac", "2", "-ar", "48000", "-f", "s16le", "pipe:1");
    this.launch(args);
  }

  launch(args) {
    this.stopProcess();
    const generation = ++this.generation;
    const child = spawn("ffmpeg", args, { stdio: ["ignore", "pipe", "pipe"] });
    this.child = child;
    this.playing = true;
    child.stderr.on("data", data => this.onStatus({ type: "debug", message: data.toString().slice(-1000) }));
    child.once("error", error => this.onStatus({ type: "error", error }));
    const resource = createAudioResource(child.stdout, { inputType: StreamType.Raw });
    this.player.play(resource);
    child.once("close", code => {
      if (this.child === child) this.child = null;
      if (generation !== this.generation) return;
      this.playing = false;
      if (code !== 0 && code !== null) this.onStatus({ type: "error", error: new Error(`FFmpeg exited with code ${code}`) });
      setImmediate(() => void this.playNext());
    });
  }

  stopProcess() {
    this.generation++;
    if (this.child && !this.child.killed) this.child.kill("SIGKILL");
    this.child = null;
    this.playing = false;
  }

  skip() {
    this.stopProcess();
    this.current = null;
    this.currentOffset = 0;
    this.player.stop(true);
    setImmediate(() => void this.playNext());
  }

  pause() { return this.player.pause(); }
  resume() { return this.player.unpause(); }

  stop() {
    this.stopProcess();
    this.player.stop(true);
    this.queue = [];
    this.current = null;
    this.currentOffset = 0;
  }

  setAutomix(enabled) { this.enabled = Boolean(enabled); }
  setCrossfade(seconds) {
    const value = Number(seconds);
    if (!Number.isFinite(value)) throw new Error("Crossfade must be a number");
    this.settings.crossfadeSeconds = Math.max(2, Math.min(12, value));
  }
}

module.exports = { AutomixManager };
