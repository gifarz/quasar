/**
 * Record the live end-to-end demo with Playwright.
 *
 *  1. Starts the Vite dev server (web app + /api/mpp + /api/sponsor edge services)
 *  2. Drives Chromium through every scene in scenes.ts against Stellar Testnet
 *  3. Captures crisp frames via the Chrome DevTools screencast, piped into ffmpeg
 *     at a constant 30 fps (raw.mp4), and writes timeline.json for compose.ts
 *
 *   npx tsx scripts/demo-video/record.ts            (headless)
 *   HEADED=1 npx tsx scripts/demo-video/record.ts   (watch it run)
 */
import { spawn, execSync, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type CDPSession } from "playwright";
import { Director } from "./director.ts";
import { overlayInit } from "./overlay.ts";
import { scenes } from "./scenes.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..", "..");
const work = path.join(here, ".work");
fs.mkdirSync(work, { recursive: true });

const PORT = Number(process.env.PORT || 5199);
const BASE = `http://localhost:${PORT}`;
const FPS = 30;
const VIEW = { width: 1600, height: 900 };
const SCALE = 1.2; // => 1920x1080 frames
const ONLY = process.env.ONLY?.split(",");

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function startVite(): ChildProcess {
  const viteBin = [
    path.join(root, "node_modules", "vite", "bin", "vite.js"),
    path.join(root, "packages", "web", "node_modules", "vite", "bin", "vite.js"),
  ].find((p) => fs.existsSync(p));
  if (!viteBin) throw new Error("vite not found; run npm install");
  const p = spawn(process.execPath, [viteBin, "--port", String(PORT), "--strictPort"], {
    cwd: path.join(root, "packages", "web"),
    stdio: ["ignore", "pipe", "pipe"],
  });
  p.stdout?.on("data", (d) => process.stdout.write(`[vite] ${d}`));
  p.stderr?.on("data", (d) => process.stderr.write(`[vite] ${d}`));
  return p;
}

async function waitForServer(url: string, timeoutMs = 60_000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {}
    await sleep(500);
  }
  throw new Error(`server not up: ${url}`);
}

/** CDP screencast -> constant-frame-rate MJPEG pipe -> ffmpeg H.264. */
class ScreencastRecorder {
  private ff!: ChildProcess;
  private last: Buffer | null = null;
  private written = 0;
  private startWall = 0;
  frames = 0;
  constructor(private cdp: CDPSession, private out: string) {}

  private writeUntil(tSec: number) {
    if (!this.last) return;
    const target = Math.floor(Math.min(tSec, Date.now() / 1000 - this.startWall + 1) * FPS);
    const maxBatch = Math.min(target, this.written + FPS * 5);
    while (this.written < maxBatch) {
      this.ff.stdin!.write(this.last);
      this.written++;
    }
  }

  async start(): Promise<number> {
    this.ff = spawn(
      "ffmpeg",
      [
        "-y", "-loglevel", "error",
        "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", String(FPS), "-i", "-",
        "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p",
        "-c:v", "libx264", "-preset", "ultrafast", "-crf", "16",
        this.out,
      ],
      { stdio: ["pipe", "inherit", "inherit"] }
    );
    this.cdp.on("Page.screencastFrame", (ev: any) => {
      this.cdp.send("Page.screencastFrameAck", { sessionId: ev.sessionId }).catch(() => {});
      const ts = typeof ev.metadata?.timestamp === "number" ? ev.metadata.timestamp : Date.now() / 1000;
      const t = ts - this.startWall;
      const buf = Buffer.from(ev.data, "base64");
      if (!this.last) {
        this.last = buf;
        this.writeUntil(Math.max(t, 1 / FPS));
      } else {
        this.writeUntil(t);
      }
      this.last = buf;
      this.frames++;
    });
    this.startWall = Date.now() / 1000;
    await this.cdp.send("Page.startScreencast", {
      format: "jpeg",
      quality: 86,
      maxWidth: 1920,
      maxHeight: 1080,
      everyNthFrame: 2,
    });
    return this.startWall * 1000;
  }

  async stop(): Promise<number> {
    await this.cdp.send("Page.stopScreencast").catch(() => {});
    const dur = Date.now() / 1000 - this.startWall;
    const target = Math.floor(dur * FPS);
    while (this.last && this.written < target) {
      this.ff.stdin!.write(this.last);
      this.written++;
    }
    this.ff.stdin!.end();
    await new Promise((r) => this.ff.on("close", r));
    return dur;
  }
}

function findChromium(): string | undefined {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  const cacheDir = path.join(process.env.LOCALAPPDATA || "", "ms-playwright");
  if (!fs.existsSync(cacheDir)) return undefined;
  const dirs = fs
    .readdirSync(cacheDir)
    .filter((d) => /^chromium-\d+$/.test(d))
    .sort()
    .reverse();
  for (const d of dirs) {
    const exe = path.join(cacheDir, d, "chrome-win64", "chrome.exe");
    if (fs.existsSync(exe)) return exe;
  }
  return undefined;
}

async function main() {
  const manifestPath = path.join(work, "audio", "manifest.json");
  const audio: Record<string, { file: string; duration: number }> = fs.existsSync(manifestPath)
    ? JSON.parse(fs.readFileSync(manifestPath, "utf8").replace(/^\uFEFF/, ""))
    : {};
  if (!fs.existsSync(manifestPath)) console.warn("No voiceover manifest; run tts.ts first. Estimating durations.");

  const logo = fs.readFileSync(path.join(root, "quasar-logo.png")).toString("base64");
  const logoUrl = `data:image/png;base64,${logo}`;

  const vite = startVite();
  try {
    await waitForServer(BASE);
    const executablePath = findChromium();
    if (executablePath) console.log(`Using Chromium: ${executablePath}`);
    const browser = await chromium.launch({
      headless: !process.env.HEADED,
      executablePath,
      args: ["--autoplay-policy=no-user-gesture-required", "--hide-scrollbars"],
    });
    const context = await browser.newContext({
      viewport: VIEW,
      deviceScaleFactor: SCALE,
      bypassCSP: true,
      colorScheme: "dark",
    });
    await context.addInitScript({ content: "window.__name = window.__name || ((f) => f);" });
    await context.addInitScript(overlayInit, logoUrl);
    const page = await context.newPage();
    page.on("pageerror", (e) => console.warn("[page error]", e.message));

    // Warm up: let Vite pre-bundle deps & lazy route chunks before recording.
    console.log("Warming up app...");
    await page.goto(BASE, { waitUntil: "networkidle", timeout: 120_000 });
    for (const r of ["/guardian", "/routing", "/agents", "/proofs", "/"]) {
      await page.goto(BASE + r, { waitUntil: "networkidle", timeout: 120_000 });
    }
    await page.evaluate(() => localStorage.clear());
    await page.goto(BASE, { waitUntil: "networkidle" });
    await page.evaluate(() => (window as any).__demo.showCard({ kicker: "", title: "", subtitle: "", chips: [] }));
    await sleep(1500);

    // Virtual WebAuthn authenticator so the passkey ceremony runs unattended.
    const cdp = await context.newCDPSession(page);
    await cdp.send("WebAuthn.enable").catch(() => {});
    await cdp
      .send("WebAuthn.addVirtualAuthenticator", {
        options: {
          protocol: "ctap2",
          transport: "internal",
          hasResidentKey: true,
          hasUserVerification: true,
          isUserVerified: true,
          automaticPresenceSimulation: true,
        },
      })
      .catch((e) => console.warn("virtual authenticator unavailable", e));

    const rawOut = path.join(work, "raw.mp4");
    const rec = new ScreencastRecorder(cdp, rawOut);
    const recStart = await rec.start();
    const d = new Director(page, recStart, path.join(here, "captures"));

    const list = ONLY ? scenes.filter((s) => ONLY.some((o) => s.id.startsWith(o))) : scenes;
    const timeline: any[] = [];
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      const dur = audio[s.id]?.duration ?? Math.max(4, s.narration.length / 15);
      console.log(`\n▶ ${s.id} (${dur.toFixed(1)}s narration) @ ${d.now().toFixed(1)}s`);
      await d.beginScene(i, list.length, s.chapter, s.tags ?? "", s.narration, dur);
      const t0 = (d.sceneStart - recStart) / 1000;
      try {
        await s.run(d);
      } catch (e) {
        const msg = `scene ${s.id} failed: ${String(e).slice(0, 300)}`;
        console.warn(msg);
        d.errors.push(msg);
      }
      await d.untilNarrationEnd(0.6);
      timeline.push({ id: s.id, chapter: s.chapter, t0, narration: dur, end: d.now(), audio: audio[s.id]?.file ?? null });
      console.log(`  done in ${(d.now() - t0).toFixed(1)}s`);
    }
    await sleep(800);
    const duration = await rec.stop();
    console.log(`Captured ${rec.frames} screencast frames, ${duration.toFixed(1)}s raw.`);

    fs.writeFileSync(
      path.join(work, "timeline.json"),
      JSON.stringify({ raw: rawOut, fps: FPS, duration, scenes: timeline, ff: d.ff, captions: d.captions, errors: d.errors }, null, 2)
    );
    if (d.errors.length) console.warn("\nNon-fatal issues:\n - " + d.errors.join("\n - "));
    await browser.close();
  } finally {
    if (vite.pid) {
      try {
        execSync(`taskkill /pid ${vite.pid} /T /F`, { stdio: "ignore" });
      } catch {
        vite.kill();
      }
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
