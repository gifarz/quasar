/**
 * Generate the voiceover: one MP3 per scene using Microsoft Edge neural TTS
 * (edge-tts CLI), falling back to the offline Windows SAPI voice.
 *
 *   npx tsx scripts/demo-video/tts.ts
 *   VOICE=en-US-GuyNeural RATE=+0% npx tsx scripts/demo-video/tts.ts
 */
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { scenes } from "./scenes.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, ".work", "audio");
fs.mkdirSync(outDir, { recursive: true });

const VOICE = process.env.VOICE || "en-US-AndrewMultilingualNeural";
const RATE = process.env.RATE || "+3%";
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

/** Spoken form: make acronyms and spec ids sound natural. */
export function speakable(text: string) {
  return text
    .replace(/CAP-0087/g, "CAP eighty-seven")
    .replace(/CAP-0084/g, "CAP eighty-four")
    .replace(/ML-DSA-65/g, "M L D S A 65")
    .replace(/\bWASM\b/g, "wasm")
    .replace(/\bXLM\b/g, "X L M")
    .replace(/\bMCP\b/g, "M C P")
    .replace(/\bRPC\b/g, "R P C")
    .replace(/1,952/g, "nineteen fifty-two")
    .replace(/3,309/g, "thirty-three oh nine");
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
  ? JSON.parse(fs.readFileSync(manifestPath, "utf8"))
  : {};

for (const s of scenes) {
  const spoken = speakable(s.narration);
  const hash = crypto.createHash("sha1").update(`${VOICE}|${RATE}|${spoken}`).digest("hex").slice(0, 12);
  const file = path.join(outDir, `${s.id}.mp3`);
  if (manifest[s.id]?.hash === hash && fs.existsSync(file)) {
    console.log(`= ${s.id} (cached ${manifest[s.id].duration.toFixed(1)}s)`);
    continue;
  }
  let done = false;
  if (EDGE_TTS) {
    for (let attempt = 1; attempt <= 4 && !done; attempt++) {
      try {
        execFileSync(EDGE_TTS, [`--voice=${VOICE}`, `--rate=${RATE}`, "--text", spoken, "--write-media", file], {
          stdio: "inherit",
          timeout: 45_000,
        });
        done = fs.existsSync(file) && fs.statSync(file).size > 1000;
      } catch (e) {
        console.warn(`edge-tts attempt ${attempt} failed for ${s.id}: ${String(e).slice(0, 120)}`);
      }
    }
    if (!done) console.warn(`edge-tts failed for ${s.id}, falling back to SAPI`);
  }
  if (!done) {
    const wav = file.replace(/\.mp3$/, ".wav");
    const ps = `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.Rate = 1; $s.SetOutputToWaveFile('${wav}'); $s.Speak([Console]::In.ReadToEnd()); $s.Dispose()`;
    execFileSync("powershell", ["-NoProfile", "-Command", ps], { input: spoken });
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", wav, "-b:a", "192k", file]);
    fs.rmSync(wav);
  }
  manifest[s.id] = { file, duration: duration(file), hash };
  console.log(`+ ${s.id} ${manifest[s.id].duration.toFixed(1)}s`);
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
}

fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
const total = scenes.reduce((a, s) => a + (manifest[s.id]?.duration ?? 0), 0);
console.log(`Voiceover ready: ${scenes.length} clips, ${total.toFixed(1)}s total narration (${VOICE}).`);
