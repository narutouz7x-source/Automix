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
    if (!this.current && !this.busy) this.playNext();
    return prepared;
  }

  async playNext() {
    if (this.busy) return;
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
      const next = this.enabled ? this.queue[0] : null;
      if (next) {
        const plan = planTransition(this.current, next, this.settings);
        this.startPair(this.current, next, plan);
        this.current = this.queue.shift();
        this.currentOffset = plan.crossfadeSeconds;
        this.onStatus({ type: "mix", current: this.current, next: this.queue[0] || null, plan });
      } else {
        this.startSingle(this.current, this.currentOffset);
        this.currentOffset = 0;
        this.onStatus({ type: "track", current: this.current });
      }
      this.busy = false;
    } catch (error) {
      this.busy = false;
      this.onStatus({ type: "error", error });
      this.current = null;
      setImmediate(() => this.playNext());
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
    const tempoFilter = ratio === 1 ? "anull" : `atempo=${Math.max(0.5, Math.min(2, ratio))}`;
    const fade = Math.min(plan.crossfadeSeconds, Math.max(2, current.duration - this.currentOffset - 1), Math.max(2, next.duration - 1));
    const filter = `[0:a]aresample=48000,aformat=sample_fmts=s16:channel_layouts=stereo,${tempoFilter}[a];[1:a]aresample=48000,aformat=sample_fmts=s16:channel_layouts=stereo[b];[a][b]acrossfade=d=${fade}:c1=tri:c2=tri[out]`;
    args.push("-filter_complex", filter, "-map", "[out]", "-ac", "2", "-ar", "48000", "-f", "s16le", "pipe:1");
    this.launch(args);
  }

  launch(args) {
    this.stopProcess();
    const child = spawn("ffmpeg", args, { stdio: ["ignore", "pipe", "pipe"] });
    this.child = child;
    child.stderr.on("data", data => this.onStatus({ type: "debug", message: data.toString().slice(-1000) }));
    child.once("error", error => this.onStatus({ type: "error", error }));
    const resource = createAudioResource(child.stdout, { inputType: StreamType.Raw });
    this.player.play(resource);
    child.once("close", () => {
      if (this.child === child) this.child = null;
      if (this.current) setImmediate(() => this.playNext());
    });
  }

  stopProcess() {
    if (this.child && !this.child.killed) this.child.kill("SIGKILL");
    this.child = null;
  }

  skip() {
    this.stopProcess();
    this.player.stop(true);
    setImmediate(() => this.playNext());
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
