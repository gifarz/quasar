/**
 * Compose the final video: fast-forward long ledger waits, lay each voiceover
 * clip at its scene start, add fades, and export MP4 + SRT captions.
 *
 *   npx tsx scripts/demo-video/compose.ts
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const work = path.join(here, ".work");
const outDir = path.join(here, "out");
fs.mkdirSync(outDir, { recursive: true });

const SPEED = Number(process.env.FF_SPEED || 8);
const tl = JSON.parse(fs.readFileSync(path.join(work, "timeline.json"), "utf8")) as {
  raw: string;
  duration: number;
  scenes: { id: string; chapter?: string; t0: number; narration: number; audio: string | null }[];
  ff: { start: number; end: number }[];
  captions: { text: string; start: number; end: number }[];
};

const rawDur = Number(
  execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", tl.raw])
    .toString()
    .trim()
);

// Piecewise segments over the raw clock.
type Seg = { a: number; b: number; k: number };
const segs: Seg[] = [];
let cur = 0;
for (const f of [...tl.ff].sort((x, y) => x.start - y.start)) {
  const a = Math.max(cur, f.start);
  const b = Math.min(rawDur, f.end);
  if (b - a < 1.5) continue;
  if (a > cur) segs.push({ a: cur, b: a, k: 1 });
  segs.push({ a, b, k: SPEED });
  cur = b;
}
if (cur < rawDur) segs.push({ a: cur, b: rawDur, k: 1 });

/** Map raw time -> output time. */
function map(t: number) {
  let out = 0;
  for (const s of segs) {
    if (t <= s.a) break;
    out += (Math.min(t, s.b) - s.a) / s.k;
  }
  return out;
}
const outDur = map(rawDur);
console.log(
  `Raw ${rawDur.toFixed(1)}s -> final ${outDur.toFixed(1)}s (${segs.filter((s) => s.k > 1).length} fast-forward segments at ${SPEED}x)`
);

// ---- filter graph
const inputs: string[] = ["-i", tl.raw];
const parts: string[] = [];
segs.forEach((s, i) => {
  parts.push(
    `[0:v]trim=start=${s.a.toFixed(3)}:end=${s.b.toFixed(3)},setpts=(PTS-STARTPTS)/${s.k}${s.k > 1 ? ",fps=30" : ""}[v${i}]`
  );
});
parts.push(`${segs.map((_, i) => `[v${i}]`).join("")}concat=n=${segs.length}:v=1:a=0[vc]`);
parts.push(
  `[vc]fade=t=in:st=0:d=0.8,fade=t=out:st=${(outDur - 1.2).toFixed(2)}:d=1.2,format=yuv420p[vout]`
);

const clips = tl.scenes.filter((s) => s.audio && fs.existsSync(s.audio));
clips.forEach((s, i) => {
  inputs.push("-i", s.audio!);
  const ms = Math.round(map(s.t0 + 0.25) * 1000);
  parts.push(`[${i + 1}:a]aresample=48000,adelay=${ms}|${ms}[a${i}]`);
});
if (clips.length) {
  parts.push(
    `${clips.map((_, i) => `[a${i}]`).join("")}amix=inputs=${clips.length}:normalize=0:dropout_transition=0,` +
      `apad,atrim=0:${outDur.toFixed(3)},loudnorm=I=-16:TP=-1.5:LRA=11,afade=t=out:st=${(outDur - 1.2).toFixed(2)}:d=1.2[aout]`
  );
}

const out = path.join(outDir, "quasar-demo.mp4");
const filterGraph = parts.join(";\n");
const graphFile = path.join(work, "filter.txt");
fs.writeFileSync(graphFile, filterGraph);
execFileSync(
  "ffmpeg",
  [
    "-y", "-loglevel", "error", "-stats",
    ...inputs,
    "-filter_complex", filterGraph,
    "-map", "[vout]",
    ...(clips.length ? ["-map", "[aout]", "-c:a", "aac", "-b:a", "192k", "-ar", "48000"] : []),
    "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-profile:v", "high", "-r", "30",
    "-movflags", "+faststart",
    out,
  ],
  { stdio: "inherit" }
);

// ---- SRT
const fmt = (t: number) => {
  const ms = Math.max(0, Math.round(t * 1000));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(ms % 1000).padStart(3, "0")}`;
};
const srt = tl.captions
  .map((c, i) => `${i + 1}\n${fmt(map(c.start + 0.25))} --> ${fmt(map(c.end + 0.25))}\n${c.text}\n`)
  .join("\n");
fs.writeFileSync(path.join(outDir, "quasar-demo.srt"), srt);

// ---- chapter list (for YouTube description)
const chapters = tl.scenes
  .filter((s, i, all) => i === 0 || all[i - 1].chapter !== s.chapter)
  .map((s, i) => {
    const t = i === 0 ? 0 : Math.round(map(s.t0));
    return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")} ${s.chapter ?? s.id}`;
  })
  .join("\n");
fs.writeFileSync(path.join(outDir, "chapters.txt"), chapters + "\n");

console.log(`\nWrote ${out}\n      ${path.join(outDir, "quasar-demo.srt")}\n      ${path.join(outDir, "chapters.txt")}`);
