class LavalinkAutomixManager {
  constructor({ lavalink, guildId, voiceChannelId, textChannelId, onStatus = () => {}, onIdle = () => {} }) {
    this.lavalink = lavalink;
    this.guildId = guildId;
    this.voiceChannelId = voiceChannelId;
    this.textChannelId = textChannelId;
    this.onStatus = onStatus;
    this.onIdle = onIdle;
    this.player = null;
    this.queue = [];
    this.current = null;
    this.enabled = true;
    this.busy = false;
    this.destroyed = false;
    this.manualHold = false;
    this.skipPending = false;
  }

  async connect() {
    if (this.player) return this.player;
    this.player = this.lavalink.createPlayer({
      guildId: this.guildId,
      voiceChannelId: this.voiceChannelId,
      textChannelId: this.textChannelId,
      selfDeaf: true
    });
    await this.player.connect();
    return this.player;
  }

  async enqueue(track) {
    if (this.destroyed) throw new Error("This music session has ended.");
    this.queue.push(track);
    if (!this.current && !this.busy && !this.manualHold) await this.playNext();
    return track;
  }

  async playNext(force = false) {
    if (this.busy || this.destroyed || (this.current && !force)) return;
    this.busy = true;
    try {
      const next = this.queue.shift();
      if (!next) {
        this.current = null;
        this.onIdle();
        return;
      }
      await this.connect();
      this.current = next;
      await this.player.play(next.lavalinkTrack);
      this.onStatus({ type: "track", current: next });
    } catch (error) {
      this.current = null;
      this.onStatus({ type: "error", error });
      setImmediate(() => void this.playNext(true));
    } finally {
      this.busy = false;
    }
  }

  async handleTrackEnd(reason, endedTrack) {
    if (this.destroyed || !this.current) return;
    const activeEncoded = this.current.lavalinkTrack?.encoded;
    if (endedTrack?.encoded && activeEncoded && endedTrack.encoded !== activeEncoded) return;
    const wasManualSkip = this.skipPending;
    this.skipPending = false;
    this.current = null;
    if (reason === "finished" && !this.enabled && !wasManualSkip) {
      this.manualHold = true;
      this.onStatus({ type: "paused-queue" });
      return;
    }
    await this.playNext(true);
  }

  async skip() {
    this.manualHold = false;
    if (!this.player || !this.current) return this.playNext(true);
    this.skipPending = true;
    await this.player.stop();
    // Lavalink emits TrackEndEvent for a stopped track. The event handler
    // advances the queue; this fallback covers clients/nodes that omit it.
    setTimeout(() => {
      if (!this.current && !this.busy && !this.destroyed) {
        this.skipPending = false;
        void this.playNext(true);
      }
    }, 500);
  }

  async pause() {
    if (this.player) await this.player.pause();
  }

  async resume() {
    if (this.player) await this.player.resume();
  }

  setAutomix(enabled) {
    this.enabled = Boolean(enabled);
    if (this.enabled && this.manualHold) {
      this.manualHold = false;
      void this.playNext(true);
    }
  }

  async stop() {
    this.destroyed = true;
    this.queue = [];
    this.current = null;
    if (this.player) {
      await this.lavalink.destroyPlayer(this.guildId);
      this.player = null;
    }
  }

  get upcoming() {
    return this.queue;
  }
}

module.exports = { LavalinkAutomixManager };
