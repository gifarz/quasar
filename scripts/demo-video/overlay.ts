/**
 * In-page overlay injected into every document via page.addInitScript().
 * Renders: lower-third chapter + captions bar, top progress bar, fast-forward
 * badge, full-screen title cards, a terminal window, and a visible cursor.
 *
 * Exposed as window.__demo. Kept framework-free so it works on any origin.
 */
export function overlayInit(logoDataUrl: string) {
  const w = window as any;
  if (w.__demo) return;

  const css = `
  #__demo-root{position:fixed;inset:0;pointer-events:none;z-index:2147483646;font-family:"Segoe UI",Inter,system-ui,sans-serif;color:#fff}
  #__demo-root *{box-sizing:border-box}
  .dm-progress{position:absolute;top:0;left:0;height:4px;background:linear-gradient(90deg,#a78bfa,#60a5fa,#34d399);transition:width .6s ease;box-shadow:0 0 12px rgba(167,139,250,.8)}
  .dm-bar{position:absolute;left:24px;right:24px;bottom:22px;display:flex;gap:22px;align-items:center;padding:16px 26px;border-radius:20px;background:rgba(6,8,20,.82);backdrop-filter:blur(14px);border:1px solid rgba(255,255,255,.12);box-shadow:0 18px 50px rgba(0,0,0,.55);transition:opacity .4s ease,transform .4s ease}
  .dm-bar.hidden{opacity:0;transform:translateY(20px)}
  .dm-chapter{flex:0 0 330px;border-right:1px solid rgba(255,255,255,.14);padding-right:20px}
  .dm-num{font:600 12px/1 ui-monospace,Consolas,monospace;letter-spacing:.14em;color:#a78bfa;text-transform:uppercase}
  .dm-title{font-weight:700;font-size:20px;line-height:1.2;margin-top:6px}
  .dm-tags{font-size:12.5px;color:rgba(255,255,255,.62);margin-top:5px;line-height:1.35}
  .dm-caption{flex:1;font-size:21px;line-height:1.42;font-weight:500;min-height:60px;display:flex;align-items:center;transition:opacity .25s ease}
  .dm-ff{position:absolute;top:96px;left:50%;transform:translateX(-50%);padding:9px 18px;border-radius:999px;background:rgba(124,58,237,.9);font-weight:700;font-size:15px;letter-spacing:.02em;box-shadow:0 8px 30px rgba(124,58,237,.6);opacity:0;transition:opacity .3s}
  .dm-ff.on{opacity:1}
  .dm-card{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;background:radial-gradient(1200px 700px at 50% 40%,rgba(76,29,149,.55),rgba(3,4,12,.97) 70%),#03040c;opacity:0;transition:opacity .7s ease}
  .dm-card.on{opacity:1}
  .dm-card.blank>*{display:none}
  .dm-card img{width:120px;height:120px;border-radius:28px;box-shadow:0 0 80px rgba(167,139,250,.55);margin-bottom:26px}
  .dm-kicker{font:600 15px/1 ui-monospace,Consolas,monospace;letter-spacing:.18em;text-transform:uppercase;color:#c4b5fd}
  .dm-big{font-size:96px;font-weight:800;letter-spacing:-.03em;margin:16px 0 8px;background:linear-gradient(180deg,#fff,#c4b5fd);-webkit-background-clip:text;background-clip:text;color:transparent}
  .dm-sub{font-size:26px;color:rgba(255,255,255,.82);max-width:1100px}
  .dm-chips{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;margin-top:34px;max-width:1150px}
  .dm-chip{padding:8px 16px;border-radius:999px;border:1px solid rgba(196,181,253,.4);background:rgba(124,58,237,.16);font-size:15px;font-weight:600}
  .dm-term{position:absolute;left:50%;top:46%;transform:translate(-50%,-50%);width:1380px;max-width:94vw;height:640px;border-radius:16px;background:#0b0e17;border:1px solid rgba(255,255,255,.14);box-shadow:0 30px 90px rgba(0,0,0,.7);overflow:hidden;opacity:0;transition:opacity .5s}
  .dm-term.on{opacity:1}
  .dm-term-h{height:40px;display:flex;align-items:center;gap:8px;padding:0 16px;background:#151a26;border-bottom:1px solid rgba(255,255,255,.08);font:13px ui-monospace,Consolas,monospace;color:rgba(255,255,255,.6)}
  .dm-dot{width:12px;height:12px;border-radius:50%}
  .dm-term-b{padding:18px 22px;font:14.5px/1.5 "Cascadia Code",Consolas,ui-monospace,monospace;white-space:pre-wrap;word-break:break-all;color:#d1d5db;height:600px;overflow:hidden}
  .dm-term-b .ok{color:#4ade80}.dm-term-b .cmd{color:#c4b5fd;font-weight:700}.dm-term-b .dim{color:#6b7280}.dm-term-b .hl{color:#fbbf24}
  .dm-cursor{position:absolute;left:0;top:0;width:26px;height:26px;transform:translate(-200px,-200px);transition:transform .03s linear;filter:drop-shadow(0 2px 4px rgba(0,0,0,.6))}
  .dm-ripple{position:absolute;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;border:3px solid #a78bfa;animation:dmr .55s ease-out forwards}
  @keyframes dmr{from{transform:scale(.3);opacity:1}to{transform:scale(1.6);opacity:0}}
  .dm-hl{position:absolute;border-radius:14px;border:2px solid rgba(167,139,250,.95);box-shadow:0 0 0 6px rgba(167,139,250,.18),0 0 40px rgba(167,139,250,.45);transition:all .35s ease;opacity:0}
  .dm-hl.on{opacity:1}
  `;

  function build() {
    if (document.getElementById("__demo-root")) return;
    const style = document.createElement("style");
    style.textContent = css;
    document.documentElement.appendChild(style);
    const root = document.createElement("div");
    root.id = "__demo-root";
    root.innerHTML = `
      <div class="dm-hl"></div>
      <div class="dm-progress" style="width:0"></div>
      <div class="dm-ff">⏩ Fast-forward · waiting for Stellar Testnet ledger close</div>
      <div class="dm-card"><img alt=""/><div class="dm-kicker"></div><div class="dm-big"></div><div class="dm-sub"></div><div class="dm-chips"></div></div>
      <div class="dm-term"><div class="dm-term-h"><span class="dm-dot" style="background:#ff5f57"></span><span class="dm-dot" style="background:#febc2e"></span><span class="dm-dot" style="background:#28c840"></span><span class="dm-term-t" style="margin-left:12px"></span></div><div class="dm-term-b"></div></div>
      <div class="dm-bar hidden"><div class="dm-chapter"><div class="dm-num"></div><div class="dm-title"></div><div class="dm-tags"></div></div><div class="dm-caption"></div></div>
      <svg class="dm-cursor" viewBox="0 0 24 24"><path d="M3 2l7.5 19 2.6-7.9L21 10.5z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg>
    `;
    document.documentElement.appendChild(root);
    (root.querySelector(".dm-card img") as HTMLImageElement).src = logoDataUrl;

    const cursor = root.querySelector(".dm-cursor") as SVGElement;
    window.addEventListener(
      "mousemove",
      (e) => {
        cursor.style.transform = `translate(${e.clientX - 3}px,${e.clientY - 2}px)`;
      },
      true
    );
    window.addEventListener(
      "mousedown",
      (e) => {
        const r = document.createElement("div");
        r.className = "dm-ripple";
        r.style.left = e.clientX + "px";
        r.style.top = e.clientY + "px";
        root.appendChild(r);
        setTimeout(() => r.remove(), 700);
      },
      true
    );
  }

  const q = (s: string) => document.querySelector(`#__demo-root ${s}`) as HTMLElement;
  let capTimers: number[] = [];
  let termTimers: number[] = [];

  function esc(s: string) {
    return s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]!));
  }

  w.__demo = {
    ensure: build,
    setChapter(num: string, title: string, tags: string, progress: number) {
      build();
      q(".dm-num").textContent = num;
      q(".dm-title").textContent = title;
      q(".dm-tags").textContent = tags || "";
      q(".dm-progress").style.width = `${Math.round(progress * 1000) / 10}%`;
      q(".dm-bar").classList.remove("hidden");
    },
    setCaptions(chunks: { text: string; startMs: number; endMs: number }[]) {
      build();
      capTimers.forEach(clearTimeout);
      capTimers = [];
      const el = q(".dm-caption");
      el.textContent = "";
      for (const c of chunks) {
        capTimers.push(
          window.setTimeout(() => {
            el.style.opacity = "0";
            window.setTimeout(() => {
              el.textContent = c.text;
              el.style.opacity = "1";
            }, 120);
          }, Math.max(0, c.startMs))
        );
      }
    },
    setFF(on: boolean) {
      build();
      q(".dm-ff").classList.toggle("on", on);
    },
    showCard(o: { kicker: string; title: string; subtitle: string; chips: string[] }) {
      build();
      q(".dm-kicker").textContent = o.kicker;
      q(".dm-big").textContent = o.title;
      q(".dm-sub").textContent = o.subtitle;
      q(".dm-chips").innerHTML = o.chips.map((c) => `<span class="dm-chip">${esc(c)}</span>`).join("");
      q(".dm-term").classList.remove("on");
      q(".dm-card").classList.remove("blank");
      q(".dm-card").classList.add("on");
      (q(".dm-card img") as HTMLElement).style.display = o.title ? "" : "none";
    },
    hideCard() {
      build();
      q(".dm-card").classList.remove("on");
      q(".dm-term").classList.remove("on");
    },
    showTerminal(cmd: string, text: string, revealMs: number) {
      build();
      termTimers.forEach(clearTimeout);
      termTimers = [];
      q(".dm-term-t").textContent = `quasar — ${cmd}`;
      const body = q(".dm-term-b");
      body.innerHTML = `<span class="cmd">$ ${esc(cmd)}</span>\n`;
      q(".dm-card").classList.add("blank", "on");
      q(".dm-term").classList.add("on");
      const lines = text.replace(/\r/g, "").split("\n");
      const step = revealMs / Math.max(1, lines.length);
      lines.forEach((ln, i) => {
        termTimers.push(
          window.setTimeout(() => {
            let h = esc(ln);
            if (/\.\.\. ok$|test result: ok|passed!|Verified: true|✅/.test(ln)) h = `<span class="ok">${h}</span>`;
            else if (/^>|^\s*Running|Finished/.test(ln)) h = `<span class="dim">${h}</span>`;
            else if (/^\[\d\/\d\]|^===/.test(ln)) h = `<span class="hl">${h}</span>`;
            body.insertAdjacentHTML("beforeend", h + "\n");
            body.scrollTop = body.scrollHeight;
          }, 300 + i * step)
        );
      });
    },
    highlight(rect: { x: number; y: number; w: number; h: number } | null) {
      build();
      const el = q(".dm-hl");
      if (!rect) {
        el.classList.remove("on");
        return;
      }
      const pad = 8;
      el.style.left = rect.x - pad + "px";
      el.style.top = rect.y - pad + "px";
      el.style.width = rect.w + pad * 2 + "px";
      el.style.height = rect.h + pad * 2 + "px";
      el.classList.add("on");
    },
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", build);
  } else {
    build();
  }
}
