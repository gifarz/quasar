import fs from "node:fs";
import path from "node:path";
import type { Locator, Page } from "playwright";

export interface FFSegment {
  start: number; // seconds on the raw recording clock
  end: number;
}

export interface CaptionChunk {
  text: string;
  start: number; // seconds on the raw recording clock
  end: number;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Split narration into readable caption chunks timed by character weight. */
export function chunkNarration(text: string, durationSec: number) {
  const sentences = text.match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g)?.map((s) => s.trim()) ?? [text];
  const pieces: string[] = [];
  for (const s of sentences) {
    if (s.length <= 120) {
      pieces.push(s);
      continue;
    }
    // split long sentences at commas / colons into ~<=120 char chunks
    const parts = s.split(/(?<=[,:;])\s+/);
    let cur = "";
    for (const p of parts) {
      if ((cur + " " + p).trim().length > 120 && cur) {
        pieces.push(cur.trim());
        cur = p;
      } else cur = (cur + " " + p).trim();
    }
    if (cur) pieces.push(cur.trim());
  }
  const total = pieces.reduce((a, p) => a + p.length, 0);
  let t = 0;
  return pieces.map((p) => {
    const d = (p.length / total) * durationSec;
    const c = { text: p, start: t, end: t + d };
    t += d;
    return c;
  });
}

export class Director {
  page: Page;
  recStart: number; // ms epoch
  sceneStart = 0; // ms epoch
  narrationSec = 0;
  ff: FFSegment[] = [];
  captions: CaptionChunk[] = [];
  errors: string[] = [];
  private chapterState: { num: string; title: string; tags: string; progress: number } | null = null;
  private activeChunks: { text: string; startMs: number; endMs: number }[] = [];
  private captureDir: string;

  constructor(page: Page, recStart: number, captureDir: string) {
    this.page = page;
    this.recStart = recStart;
    this.captureDir = captureDir;
    page.on("load", () => {
      // re-apply overlay state after full navigations (e.g. stellar.expert)
      if (this.chapterState) {
        const s = this.chapterState;
        const elapsed = Date.now() - this.sceneStart;
        const remaining = this.activeChunks
          .filter((c) => c.endMs > elapsed)
          .map((c) => ({ ...c, startMs: Math.max(0, c.startMs - elapsed), endMs: c.endMs - elapsed }));
        page
          .evaluate(
            ({ s, remaining }) => {
              const d = (window as any).__demo;
              if (!d) return;
              d.setChapter(s.num, s.title, s.tags, s.progress);
              if (remaining.length) d.setCaptions(remaining);
            },
            { s, remaining }
          )
          .catch(() => {});
      }
    });
  }

  now() {
    return (Date.now() - this.recStart) / 1000;
  }

  capture(file: string) {
    return fs.readFileSync(path.join(this.captureDir, file), "utf8").replace(/\r/g, "").trimEnd();
  }

  async beginScene(idx: number, total: number, chapter: string, tags: string, narration: string, narrationSec: number) {
    this.sceneStart = Date.now();
    this.narrationSec = narrationSec;
    const num = `${String(idx + 1).padStart(2, "0")} / ${String(total).padStart(2, "0")}`;
    this.chapterState = { num, title: chapter, tags, progress: (idx + 1) / total };
    const chunks = chunkNarration(narration, narrationSec);
    const base = this.now();
    this.activeChunks = chunks.map((c) => ({ text: c.text, startMs: c.start * 1000, endMs: c.end * 1000 }));
    for (const c of chunks) this.captions.push({ text: c.text, start: base + c.start, end: base + c.end });
    await this.page.evaluate(
      ({ s, chunks }) => {
        const d = (window as any).__demo;
        d.setChapter(s.num, s.title, s.tags, s.progress);
        d.setCaptions(chunks);
      },
      { s: this.chapterState, chunks: this.activeChunks }
    );
  }

  /** Wait until `sec` seconds after the scene (narration) started. */
  async at(sec: number) {
    const target = this.sceneStart + sec * 1000;
    const wait = target - Date.now();
    if (wait > 0) await sleep(wait);
  }

  async untilNarrationEnd(padSec = 0.5) {
    await this.at(this.narrationSec + padSec);
  }

  pause(ms: number) {
    return sleep(ms);
  }

  async titleCard(o: { kicker: string; title: string; subtitle: string; chips: string[] }) {
    await this.page.evaluate((o) => (window as any).__demo.showCard(o), o);
    await sleep(800);
  }

  async hideCard() {
    await this.page.evaluate(() => (window as any).__demo.hideCard());
    await sleep(700);
  }

  async terminal(cmd: string, text: string) {
    const reveal = Math.min(this.narrationSec * 0.75, 9) * 1000;
    await this.page.evaluate(({ cmd, text, reveal }) => (window as any).__demo.showTerminal(cmd, text, reveal), {
      cmd,
      text,
      reveal,
    });
  }

  private warn(msg: string) {
    this.errors.push(msg);
    console.warn(`  [warn @ ${this.now().toFixed(1)}s] ${msg}`);
  }

  async smoothScrollTo(top: number, ms = 1200) {
    await this.page.evaluate(
      ({ top, ms }) =>
        new Promise<void>((res) => {
          let done = false;
          const finish = () => {
            if (done) return;
            done = true;
            window.scrollTo(0, to);
            res();
          };
          const from = window.scrollY;
          const max = document.documentElement.scrollHeight - window.innerHeight;
          const to = Math.max(0, Math.min(max, top));
          const t0 = performance.now();
          const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
          const safety = window.setTimeout(finish, ms + 500);
          const step = (now: number) => {
            if (done) return;
            const p = Math.min(1, (now - t0) / ms);
            window.scrollTo(0, from + (to - from) * ease(p));
            if (p < 1) requestAnimationFrame(step);
            else {
              window.clearTimeout(safety);
              finish();
            }
          };
          requestAnimationFrame(step);
        }),
      { top, ms }
    );
  }

  async smoothScrollBy(dy: number, ms = 1200) {
    const y = await this.page.evaluate(() => window.scrollY);
    await this.smoothScrollTo(y + dy, ms);
  }

  async scrollTo(loc: Locator, block: "start" | "center" = "center", ms = 1100) {
    try {
      const el = loc.first();
      await el.waitFor({ state: "attached", timeout: 10_000 });
      const top = await el.evaluate((node, block) => {
        const r = (node as HTMLElement).getBoundingClientRect();
        const y = r.top + window.scrollY;
        return block === "start" ? y - 110 : y - (window.innerHeight - 140) / 2 + r.height / 2;
      }, block);
      await this.smoothScrollTo(top, ms);
    } catch (e) {
      this.warn(`scrollTo failed: ${String(e).slice(0, 160)}`);
    }
  }

  async moveTo(loc: Locator) {
    const el = loc.first();
    await el.scrollIntoViewIfNeeded({ timeout: 8_000 }).catch(() => {});
    const box = await el.boundingBox({ timeout: 8_000 }).catch(() => null);
    if (!box) return null;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await this.page.mouse.move(x, y, { steps: 20 });
    return box;
  }

  async hover(loc: Locator) {
    try {
      const box = await this.moveTo(loc);
      if (box) {
        await this.page.evaluate((r) => (window as any).__demo.highlight(r), {
          x: box.x,
          y: box.y,
          w: box.width,
          h: box.height,
        });
        await sleep(1400);
        await this.page.evaluate(() => (window as any).__demo.highlight(null));
      }
    } catch (e) {
      this.warn(`hover failed: ${String(e).slice(0, 160)}`);
    }
  }

  async click(loc: Locator) {
    const el = loc.first();
    await el.waitFor({ state: "visible", timeout: 20_000 });
    // wait until enabled
    for (let i = 0; i < 60 && !(await el.isEnabled().catch(() => false)); i++) await sleep(250);
    const label = (await el.innerText().catch(() => "")).replace(/\s+/g, " ").trim().slice(0, 50);
    console.log(`  [click @ ${this.now().toFixed(1)}s] ${label}`);
    const box = await this.moveTo(el);
    if (box) {
      await this.page.evaluate((r) => (window as any).__demo.highlight(r), {
        x: box.x,
        y: box.y,
        w: box.width,
        h: box.height,
      });
      await sleep(300);
    }
    await el.click({ timeout: 15_000 });
    await this.page.evaluate(() => (window as any).__demo.highlight(null)).catch(() => {});
  }

  async clickNav(label: string) {
    await this.click(this.page.locator(".nav-links").getByRole("button", { name: label, exact: true }));
    await this.page.waitForLoadState("networkidle").catch(() => {});
    await sleep(900);
  }

  private async isBusy() {
    return this.page
      .evaluate(() =>
        Array.from(document.querySelectorAll(".kv-label")).some((e) => e.textContent?.trim() === "Live Soroban RPC")
      )
      .catch(() => false);
  }

  private async hasError() {
    return this.page
      .locator(".badge.red", { hasText: "RPC Notice" })
      .isVisible()
      .catch(() => false);
  }

  /**
   * Wait for the app's live Soroban step to finish. If the ledger wait outlasts
   * the narration, the time is marked as a fast-forward segment.
   */
  async waitIdle(opts: { timeoutMs?: number; retryButton?: RegExp } = {}): Promise<boolean> {
    const timeout = opts.timeoutMs ?? 120_000;
    const deadline = Date.now() + timeout;
    // let busy state appear
    for (let i = 0; i < 15 && !(await this.isBusy()); i++) await sleep(200);

    let ffStart: number | null = null;
    const narrEnd = this.sceneStart + (this.narrationSec + 0.8) * 1000;
    while ((await this.isBusy()) && Date.now() < deadline) {
      if (ffStart === null && Date.now() > narrEnd) {
        ffStart = this.now();
        console.log(`  [ff start @ ${ffStart.toFixed(1)}s]`);
        await this.page.evaluate(() => (window as any).__demo.setFF(true)).catch(() => {});
      }
      await sleep(200);
    }
    if (ffStart !== null) {
      await this.page.evaluate(() => (window as any).__demo.setFF(false)).catch(() => {});
      const end = this.now();
      console.log(`  [ff end @ ${end.toFixed(1)}s] (${(end - ffStart).toFixed(1)}s)`);
      if (end - ffStart > 1.5) this.ff.push({ start: ffStart, end });
    }
    await sleep(700);
    if (await this.hasError()) {
      const msg = await this.page
        .locator(".kv", { has: this.page.locator(".badge.red", { hasText: "RPC Notice" }) })
        .innerText()
        .catch(() => "");
      this.warn(`RPC error: ${msg.slice(0, 300)}`);
      if (opts.retryButton) {
        const btn = this.page.getByRole("button", { name: opts.retryButton });
        if (await btn.isVisible().catch(() => false)) {
          await this.click(btn);
          return this.waitIdle({ timeoutMs: timeout });
        }
      }
      return false;
    }
    return true;
  }

  async clickAndWait(loc: Locator, opts: { timeoutMs?: number; tolerateError?: boolean } = {}) {
    try {
      await this.click(loc);
    } catch (e) {
      this.errors.push(`click failed: ${String(e).slice(0, 200)}`);
      return false;
    }
    const ok = await this.waitIdle({ timeoutMs: opts.timeoutMs });
    if (!ok && !opts.tolerateError) {
      // one retry for transient Testnet RPC errors
      await sleep(2500);
      try {
        await this.click(loc);
        return await this.waitIdle({ timeoutMs: opts.timeoutMs });
      } catch (e) {
        this.errors.push(`retry failed: ${String(e).slice(0, 200)}`);
        return false;
      }
    }
    return ok;
  }

  async openExplorerForVault() {
    const vault = await this.page
      .locator("#vault-inspector-input")
      .inputValue()
      .catch(() => "");
    if (!/^C[A-Z2-7]{55}$/.test(vault)) {
      this.errors.push(`explorer: no vault id (${vault})`);
      await this.untilNarrationEnd(0.5);
      return;
    }
    const appUrl = this.page.url();
    try {
      await this.page.goto(`https://stellar.expert/explorer/testnet/contract/${vault}`, {
        waitUntil: "domcontentloaded",
        timeout: 30_000,
      });
      await sleep(3500);
      const title = await this.page.title();
      if (/just a moment|attention required|verify/i.test(title)) {
        // Do not interact with bot checks: fall back to the app.
        this.errors.push("explorer: challenge page detected, skipped");
        await this.page.goto(appUrl, { waitUntil: "domcontentloaded" });
        await this.untilNarrationEnd(0.5);
        return;
      }
      await this.page.mouse.move(800, 400, { steps: 20 });
      await this.at(6);
      await this.smoothScrollBy(450, 1800);
      await this.untilNarrationEnd(1);
    } catch (e) {
      this.errors.push(`explorer failed: ${String(e).slice(0, 200)}`);
      await this.page.goto(appUrl, { waitUntil: "domcontentloaded" }).catch(() => {});
      await this.untilNarrationEnd(0.5);
    }
  }
}
