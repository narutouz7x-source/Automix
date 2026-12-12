const test = require("node:test");
const assert = require("node:assert/strict");
const { autocorrelationBpm } = require("../src/automix/analyzer");
const { planTransition } = require("../src/automix/mix-planner");

test("tempo detector estimates a synthetic 120 BPM pulse", () => {
  const sampleRate = 11025;
  const seconds = 18;
  const samples = new Float32Array(sampleRate * seconds);
  const beatSamples = Math.round(sampleRate * 0.5);
  for (let beat = 0; beat < seconds * 2; beat++) {
    const start = beat * beatSamples;
    for (let i = 0; i < 180 && start + i < samples.length; i++) {
      samples[start + i] = Math.exp(-i / 24) * 0.9;
    }
  }
  const result = autocorrelationBpm(samples, sampleRate);
  assert.ok(result.bpm !== null);
  assert.ok(Math.abs(result.bpm - 120) <= 5, `expected ~120 BPM, received ${result.bpm}`);
});

test("mix planner falls back when tempo analysis confidence is weak", () => {
  const plan = planTransition(
    { analysis: { bpm: 120, confidence: 0.1 } },
    { analysis: { bpm: 124, confidence: 0.9 } },
    { crossfadeSeconds: 8, maxTempoShift: 6 }
  );
  assert.equal(plan.tempoMatched, false);
  assert.equal(plan.strategy, "equal-power-crossfade");
});

test("mix planner accepts a small confident tempo correction", () => {
  const plan = planTransition(
    { analysis: { bpm: 120, confidence: 0.8 } },
    { analysis: { bpm: 124, confidence: 0.8 } },
    { crossfadeSeconds: 8, maxTempoShift: 6 }
  );
  assert.equal(plan.tempoMatched, true);
  assert.ok(Math.abs(plan.tempoRatio - (120 / 124)) < 0.001);
});
