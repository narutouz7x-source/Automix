const { spawn } = require("node:child_process");

function autocorrelationBpm(samples, sampleRate) {
  const frameSize = 1024;
  const hop = 512;
  const envelope = [];
  for (let i = 0; i + frameSize < samples.length; i += hop) {
    let energy = 0;
    for (let j = 0; j < frameSize; j++) {
      const value = samples[i + j];
      energy += value * value;
    }
    envelope.push(Math.sqrt(energy / frameSize));
  }
  const onset = [];
  for (let i = 1; i < envelope.length; i++) onset.push(Math.max(0, envelope[i] - envelope[i - 1]));
  if (onset.length < 20) return { bpm: null, confidence: 0 };
  const mean = onset.reduce((a, b) => a + b, 0) / onset.length;
  const centered = onset.map(v => v - mean);
  const rate = sampleRate / hop;
  const minLag = Math.floor(rate * 60 / 180);
  const maxLag = Math.ceil(rate * 60 / 65);
  let bestLag = 0, best = -Infinity, second = -Infinity;
  for (let lag = minLag; lag <= maxLag && lag < centered.length / 2; lag++) {
    let score = 0, normA = 0, normB = 0;
    for (let i = lag; i < centered.length; i++) {
      score += centered[i] * centered[i - lag];
      normA += centered[i] * centered[i];
      normB += centered[i - lag] * centered[i - lag];
    }
    const normalized = score / Math.sqrt((normA * normB) || 1);
    if (normalized > best) { second = best; best = normalized; bestLag = lag; }
    else if (normalized > second) second = normalized;
  }
  if (!bestLag || best <= 0) return { bpm: null, confidence: 0 };
  let bpm = 60 * rate / bestLag;
  while (bpm < 70) bpm *= 2;
  while (bpm > 180) bpm /= 2;
  return { bpm: Math.round(bpm * 10) / 10, confidence: Math.max(0, Math.min(1, (best - Math.max(0, second)) * 2 + best * 0.45)) };
}

async function analyzeTempo(source) {
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", [
      "-v", "error", "-i", source, "-t", "90", "-ac", "1",
      "-ar", "11025", "-f", "f32le", "pipe:1"
    ], { stdio: ["ignore", "pipe", "pipe"] });
    const chunks = [];
    let bytes = 0, stderr = "";
    child.stdout.on("data", chunk => {
      bytes += chunk.length;
      if (bytes > 12 * 1024 * 1024) child.kill("SIGKILL");
      else chunks.push(chunk);
    });
    child.stderr.on("data", chunk => { stderr = (stderr + chunk.toString()).slice(-2000); });
    child.once("error", reject);
    child.once("close", code => {
      if (code !== 0) return reject(new Error(`Tempo analysis failed: ${stderr}`));
      const buffer = Buffer.concat(chunks);
      const usable = buffer.length - (buffer.length % 4);
      const samples = new Float32Array(usable / 4);
      for (let i = 0; i < samples.length; i++) samples[i] = buffer.readFloatLE(i * 4);
      resolve(autocorrelationBpm(samples, 11025));
    });
  });
}

module.exports = { analyzeTempo, autocorrelationBpm };
