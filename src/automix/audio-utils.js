const { spawn } = require("node:child_process");

function runCapture(command, args, maxBytes = 8 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    const stdout = [];
    let stderr = "";
    let size = 0;
    child.stdout.on("data", chunk => {
      size += chunk.length;
      if (size > maxBytes) {
        child.kill("SIGKILL");
        reject(new Error("Audio probe exceeded output limit"));
      } else stdout.push(chunk);
    });
    child.stderr.on("data", chunk => { stderr = (stderr + chunk.toString()).slice(-4000); });
    child.once("error", reject);
    child.once("close", code => {
      if (code === 0) resolve(Buffer.concat(stdout));
      else reject(new Error(`${command} exited with code ${code}: ${stderr}`));
    });
  });
}

async function probeDuration(source) {
  const output = await runCapture("ffprobe", [
    "-v", "error", "-show_entries", "format=duration",
    "-of", "default=noprint_wrappers=1:nokey=1", source
  ], 1024);
  const duration = Number(output.toString().trim());
  if (!Number.isFinite(duration) || duration <= 0) throw new Error("Unable to determine audio duration");
  return duration;
}

function validateSource(source, libraryRoot) {
  if (typeof source !== "string" || !source.trim()) throw new Error("Invalid audio source");
  if (/^https:\/\//i.test(source)) return source;
  if (/^http:\/\//i.test(source)) throw new Error("Only HTTPS audio URLs are accepted");
  const path = require("node:path");
  const fs = require("node:fs");
  const root = path.resolve(libraryRoot);
  const resolved = path.resolve(root, source);
  if (resolved !== root && !resolved.startsWith(root + path.sep)) throw new Error("Path is outside the music library");
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) throw new Error("Audio file was not found in the music library");
  return resolved;
}

module.exports = { runCapture, probeDuration, validateSource };
