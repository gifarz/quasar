/**
 * Generate neural voiceover MP3s for the 2–3 min Judge Cut (cached by SHA-1 hash).
 *
 *   npm run video:cut:tts
 */
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { beats } from "./beats.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, ".work", "audio");
fs.mkdirSync(outDir, { recursive: true });

const VOICE = process.env.VOICE || "en-US-AndrewMultilingualNeural";
const RATE = process.env.RATE || "+6%"; // crisp energetic pacing like reference template

const EDGE_TTS =
  process.env.EDGE_TTS ||
  [
    "edge-tts",
    path.join(process.env.LOCALAPPDATA || "", "hermes", "hermes-agent", "venv", "Scripts", "edge-tts.exe"),
  ].find((p) => {
    try {
      execFileSync(p, ["--help"], { stdio: "ignore" });
      return true;
    } catch {
      return false;
    }
  });

function speakable(text: string) {
  return text
    .replace(/CAP-0087/g, "CAP eighty-seven")
    .replace(/CAP-0084/g, "CAP eighty-four")
    .replace(/ML-DSA-65/g, "M L D S A 65")
    .replace(/WASM/g, "wasm")
    .replace(/\bXLM\b/g, "X L M")
    .replace(/\bCI\b/g, "C I")
    .replace(/policy dot rs/g, "policy dot R S")
    .replace(/check auth/g, "check auth")
    .replace(/1,952/g, "nineteen fifty-two");
}

function duration(file: string) {
  return Number(
    execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file])
      .toString()
      .trim()
  );
}

const manifestPath = path.join(outDir, "manifest.json");
const manifest: Record<string, { file: string; duration: number; hash: string }> = fs.existsSync(manifestPath)
  ? JSON.parse(fs.readFileSync(manifestPath, "utf8").replace(/^\uFEFF/, ""))
  : {};

for (const b of beats) {
  const spoken = speakable(b.narration);
  const hash = crypto.createHash("sha1").update(`${VOICE}|${RATE}|${spoken}`).digest("hex").slice(0, 12);
  const file = path.join(outDir, `${b.id}.mp3`);
  if (manifest[b.id]?.hash === hash && fs.existsSync(file) && fs.statSync(file).size > 5000) {
    console.log(`= ${b.id} (cached ${manifest[b.id].duration.toFixed(1)}s)`);
    continue;
  }
  let ok = false;
  if (EDGE_TTS) {
    for (let attempt = 1; attempt <= 8 && !ok; attempt++) {
      try {
        execFileSync(EDGE_TTS, [`--voice=${VOICE}`, `--rate=${RATE}`, "--text", spoken, "--write-media", file], {
          stdio: "pipe",
          timeout: 45_000,
        });
        ok = fs.existsSync(file) && fs.statSync(file).size > 5000;
      } catch {
        execFileSync("powershell", ["-NoProfile", "-Command", "Start-Sleep -Seconds 2"], { stdio: "ignore" });
      }
    }
  }
  if (!ok) {
    throw new Error(`edge-tts failed for ${b.id} after 5 attempts (no SAPI fallback so voice stays 100% consistent).`);
  }
  manifest[b.id] = { file, duration: duration(file), hash };
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  console.log(`+ ${b.id} ${manifest[b.id].duration.toFixed(1)}s`);
}

const total = beats.reduce((a, b) => a + (manifest[b.id]?.duration ?? 0), 0);
console.log(`Judge Cut voiceover ready: ${beats.length} clips, ${total.toFixed(1)}s total narration (${VOICE} @ ${RATE}).`);
