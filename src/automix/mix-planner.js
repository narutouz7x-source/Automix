function planTransition(current, next, settings) {
  const a = current.analysis || {};
  const b = next.analysis || {};
  const maxShift = settings.maxTempoShift / 100;
  let tempoRatio = 1;
  let tempoMatched = false;

  if (a.bpm && b.bpm && a.confidence >= 0.25 && b.confidence >= 0.25) {
    const candidates = [b.bpm, b.bpm * 2, b.bpm / 2].filter(v => v >= 60 && v <= 190);
    const target = candidates.sort((x, y) => Math.abs(x - a.bpm) - Math.abs(y - a.bpm))[0];
    const ratio = a.bpm / target;
    if (target && Math.abs(ratio - 1) <= maxShift) {
      tempoRatio = ratio;
      tempoMatched = true;
    }
  }

  return {
    crossfadeSeconds: settings.crossfadeSeconds,
    tempoRatio,
    tempoMatched,
    strategy: tempoMatched ? "tempo-assisted-crossfade" : "equal-power-crossfade",
    confidence: Math.min(a.confidence || 0, b.confidence || 0)
  };
}

module.exports = { planTransition };
