/**
 * Build the 2–3 minute Quasar Judge Cut MP4 + SRT + chapters.txt at 1920x1080 30fps.
 * Deterministic frame-by-frame Playwright capture piped straight into FFmpeg,
 * then muxed with loudnormed neural voiceover clips.
 *
 *   npm run video:cut:build
 */
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { beats } from "./beats.ts";
import { buildHtml, type BeatTiming } from "./render.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..", "..");
const work = path.join(here, ".work");
const outDir = path.join(here, "out");
fs.mkdirSync(work, { recursive: true });
fs.mkdirSync(outDir, { recursive: true });

const FPS = 30;
const GAP = 0.45; // clean breath between beats

function findChromium(): string | undefined {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  const cacheDir = path.join(process.env.LOCALAPPDATA || "", "ms-playwright");
  if (!fs.existsSync(cacheDir)) return undefined;
  const dirs = fs.readdirSync(cacheDir).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse();
  for (const d of dirs) {
    const exe = path.join(cacheDir, d, "chrome-win64", "chrome.exe");
    if (fs.existsSync(exe)) return exe;
  }
  return undefined;
}

/** Short 4–7 word phrase-synced caption chunks like Totient demo. */
function shortChunks(text: string, startSec: number, durSec: number) {
  const words = text.split(/\s+/).filter(Boolean);
  const groups: string[] = [];
  let cur: string[] = [];
  for (const w of words) {
    cur.push(w);
    const endsClause = /[.,:;!?]$/.test(w);
    if (cur.length >= 6 || (endsClause && cur.length >= 3)) {
      groups.push(cur.join(" "));
      cur = [];
    }
  }
  if (cur.length) groups.push(cur.join(" "));
  const totalChars = groups.reduce((a, g) => a + g.length, 0);
  let t = startSec;
  return groups.map((g) => {
    const d = (g.length / totalChars) * durSec;
    const c = { text: g, start: t, end: t + d };
    t += d;
    return c;
  });
}

async function main() {
  const manifestPath = path.join(work, "audio", "manifest.json");
  if (!fs.existsSync(manifestPath)) {
    throw new Error("Missing voiceover manifest; run `npm run video:cut:tts` first.");
  }
  const manifest: Record<string, { file: string; duration: number }> = JSON.parse(
    fs.readFileSync(manifestPath, "utf8").replace(/^\uFEFF/, "")
  );

  // Build exact beat timeline
  const timings: BeatTiming[] = [];
  const audioInputs: { file: string; startMs: number }[] = [];
  let cursor = 0.25;
  for (const b of beats) {
    const m = manifest[b.id];
    if (!m) throw new Error(`Missing audio for beat ${b.id}`);
    const start = cursor;
    const speechStart = start + 0.12;
    const end = speechStart + m.duration + GAP;
    timings.push({
      id: b.id,
      theme: b.theme,
      badge: b.badge,
      start,
      end,
      chunks: shortChunks(b.narration, speechStart, m.duration),
    });
    audioInputs.push({ file: m.file, startMs: Math.round(speechStart * 1000) });
    cursor = end;
  }
  const totalSec = cursor + 1.0;
  timings[timings.length - 1].end = totalSec;

  const qLogo = `data:image/png;base64,${fs.readFileSync(path.join(root, "quasar-logo.png")).toString("base64")}`;
  const sLogo = `data:image/png;base64,${fs.readFileSync(path.join(root, "stellar-logo.png")).toString("base64")}`;
  const htmlPath = path.join(work, "deck.html");
  fs.writeFileSync(htmlPath, buildHtml(timings, totalSec, qLogo, sLogo));

  console.log(`Rendering ${Math.ceil(totalSec * FPS)} frames (${totalSec.toFixed(1)}s @ ${FPS}fps, 1920x1080)...`);

  const executablePath = findChromium();
  const browser = await chromium.launch({
    headless: true,
    executablePath,
    args: ["--disable-gpu", "--disable-gpu-compositing"],
  });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  await page.goto(`file:///${htmlPath.replace(/\\/g, "/")}`, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  const cdp = await page.context().newCDPSession(page);

  const silentVideo = path.join(work, "silent.mp4");
  const ff = spawn(
    "ffmpeg",
    [
      "-y", "-loglevel", "error",
      "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", String(FPS), "-i", "-",
      "-vf", "format=yuv420p",
      "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-profile:v", "high",
      "-movflags", "+faststart",
      silentVideo,
    ],
    { stdio: ["pipe", "inherit", "inherit"] }
  );

  const totalFrames = Math.ceil(totalSec * FPS);
  // Capture smartly: sample 15fps during short fades/reveals, reuse identical JPEG on holds
  let lastBuf: Buffer | null = null;
  let lastKey = "";
  const inTransition = (t: number) => {
    for (const b of timings) {
      if (t >= b.start && t < b.end) {
        const lt = t - b.start;
        const dur = Math.max(0.01, b.end - b.start);
        const p = lt / dur;
        if (lt < 0.30 || b.end - t < 0.24) return true;
        if (b.id === "06-muxed" && ((p > 0.16 && p < 0.30) || (p > 0.46 && p < 0.60))) return true;
        if (b.id === "07-attacks" && [0.12, 0.28, 0.44, 0.60, 0.76].some((r) => p > r - 0.02 && p < r + 0.12)) return true;
        if (b.id === "09-mpp" && [0.06, 0.24, 0.42, 0.60, 0.78].some((r) => p > r - 0.02 && p < r + 0.12)) return true;
        return false;
      }
    }
    return false;
  };

  let shots = 0;
  for (let i = 0; i < totalFrames; i++) {
    const t = i / FPS;
    let curBeat = "";
    let curCap = "";
    for (const b of timings) {
      if (t >= b.start && t < b.end) {
        curBeat = b.id;
        for (const c of b.chunks) {
          if (t >= c.start && t <= c.end + 0.25) { curCap = `${b.id}|${c.text}`; break; }
        }
        break;
      }
    }
    const dyn = inTransition(t);
    const shouldCapture = !lastBuf || (dyn ? i % 3 === 0 : `hold|${curCap}|${Math.floor((t / totalSec) * 100)}` !== lastKey);
    if (shouldCapture) {
      await page.evaluate((time) => (window as any).__setFrame(time), t);
      const { data } = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 92 });
      lastBuf = Buffer.from(data, "base64");
      lastKey = dyn ? `dyn|${i}` : `hold|${curCap}|${Math.floor((t / totalSec) * 100)}`;
      shots++;
    }
    if (!ff.stdin!.write(lastBuf)) {
      await new Promise<void>((res) => ff.stdin!.once("drain", res));
    }
    if (i % (FPS * 15) === 0) {
      console.log(`  frame ${i}/${totalFrames} (${((i / totalFrames) * 100).toFixed(0)}%) [${curBeat}, ${shots} shots]`);
    }
  }
  console.log(`  total screenshots taken: ${shots}`);
  ff.stdin!.end();
  await new Promise((r) => ff.on("close", r));
  await browser.close();

  // Mux loudnormed voiceover clips onto silent 1080p track
  const inputs = ["-i", silentVideo];
  const parts: string[] = [];
  audioInputs.forEach((a, i) => {
    inputs.push("-i", a.file);
    parts.push(`[${i + 1}:a]aresample=48000,adelay=${a.startMs}|${a.startMs}[a${i}]`);
  });
  parts.push(
    `${audioInputs.map((_, i) => `[a${i}]`).join("")}amix=inputs=${audioInputs.length}:normalize=0:dropout_transition=0,` +
      `apad,atrim=0:${totalSec.toFixed(3)},loudnorm=I=-16:TP=-1.5:LRA=11,afade=t=out:st=${(totalSec - 1.0).toFixed(2)}:d=1.0[aout]`
  );

  const finalMp4 = path.join(outDir, "quasar-judge-cut.mp4");
  execFileSync(
    "ffmpeg",
    [
      "-y", "-loglevel", "error",
      ...inputs,
      "-filter_complex", parts.join(";"),
      "-map", "0:v", "-map", "[aout]",
      "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
      "-movflags", "+faststart",
      finalMp4,
    ],
    { stdio: "inherit" }
  );

  // SRT + chapters.txt
  const fmt = (s: number) => {
    const ms = Math.max(0, Math.round(s * 1000));
    return `${String(Math.floor(ms / 3600000)).padStart(2, "0")}:${String(Math.floor((ms % 3600000) / 60000)).padStart(2, "0")}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")},${String(ms % 1000).padStart(3, "0")}`;
  };
  const allChunks = timings.flatMap((b) => b.chunks);
  fs.writeFileSync(
    path.join(outDir, "quasar-judge-cut.srt"),
    allChunks.map((c, i) => `${i + 1}\n${fmt(c.start)} --> ${fmt(c.end)}\n${c.text}\n`).join("\n")
  );
  const labels: Record<string, string> = {
    "01-hook": "The AI agent key problem",
    "02-reveal": "Introducing Quasar",
    "03-hero": "Firewall inside __check_auth",
    "04-tiers": "3-tier authority & quantum posture",
    "05-guardian": "CAP-0087 ML-DSA-65 Guardian",
    "06-muxed": "CAP-0084 W… invoice reconciliation",
    "07-attacks": "Adversarial checks & kill switch",
    "08-code-smuggle": "Anti-smuggling channel invariant",
    "09-mpp": "HTTP 402 MPP & RPC escrow",
    "10-proofs": "Read-only npm run verify:proofs",
    "11-recap": "Recap",
    "12-outro": "Live on Stellar Testnet",
  };
  fs.writeFileSync(
    path.join(outDir, "chapters.txt"),
    timings
      .map((b, i) => {
        const s = i === 0 ? 0 : Math.round(b.start);
        return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} ${labels[b.id] || b.id}`;
      })
      .join("\n") + "\n"
  );

  console.log(`\nWrote ${finalMp4}\n      ${path.join(outDir, "quasar-judge-cut.srt")}\n      ${path.join(outDir, "chapters.txt")}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
