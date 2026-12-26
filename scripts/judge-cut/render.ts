/**
 * Self-contained HTML/CSS motion-graphics deck rendered deterministically at 1920x1080
 * via Playwright. Exposes window.__setFrame(tSec) for exact 30 fps frame capture.
 *
 * Style: alternating light-gradient (#D8DCE0 -> #ECEFF1) & pure-black (#030305)
 * canvases, subtle flowing ribbon waves, single mint-emerald accent (#4ADE80),
 * bold phrase-synced captions in a persistent bottom bar with 3px progress line.
 */
export interface BeatTiming {
  id: string;
  theme: "light" | "dark";
  badge: string;
  start: number;
  end: number;
  chunks: { text: string; start: number; end: number }[];
}

export function buildHtml(
  timings: BeatTiming[],
  totalSec: number,
  quasarLogoUrl: string,
  stellarLogoUrl: string
): string {
  const dataJson = JSON.stringify({ timings, totalSec });
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<style>
  :root {
    --mint: #4ade80;
    --mint-dim: rgba(74, 222, 128, 0.16);
    --mint-glow: 0 0 0 2px rgba(74, 222, 128, 0.9), 0 0 28px rgba(74, 222, 128, 0.35);
    --dark-bg: #050507;
    --light-bg: linear-gradient(135deg, #d7dce1 0%, #eef1f4 55%, #dfe4e9 100%);
    --card-light: #e2e6ea;
    --card-dark: #111317;
    --border-dark: rgba(255, 255, 255, 0.12);
    --font: "Segoe UI", "Inter", system-ui, -apple-system, sans-serif;
    --mono: "Cascadia Code", "JetBrains Mono", Consolas, ui-monospace, monospace;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 1920px; height: 1080px; overflow: hidden; background: #000; font-family: var(--font); -webkit-font-smoothing: antialiased; }
  .stage { position: relative; width: 1920px; height: 984px; overflow: hidden; }
  .slide {
    position: absolute; inset: 0; display: flex; flex-direction: column;
    align-items: center; justify-content: center; padding: 72px 110px;
    opacity: 0; pointer-events: none;
  }
  .slide.dark { background: var(--dark-bg); color: #fff; }
  .slide.light { background: var(--light-bg); color: #0a0a0c; }
  .ribbons {
    position: absolute; inset: 0; opacity: 0.36; pointer-events: none;
    background:
      radial-gradient(900px 420px at 85% 22%, rgba(255,255,255,0.14), transparent 70%),
      radial-gradient(760px 360px at 14% 78%, rgba(74,222,128,0.10), transparent 72%);
  }
  .ribbons svg { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0.35; }
  .kicker {
    font: 700 18px/1 var(--mono); letter-spacing: 0.18em; text-transform: uppercase;
    color: var(--mint); margin-bottom: 24px;
  }
  .light .kicker { color: #15803d; }
  .h1 { font-size: 92px; font-weight: 800; letter-spacing: -0.04em; line-height: 1.02; text-align: center; }
  .h2 { font-size: 62px; font-weight: 800; letter-spacing: -0.035em; line-height: 1.08; }
  .sub { font-size: 30px; line-height: 1.4; opacity: 0.78; margin-top: 22px; text-align: center; max-width: 1200px; }
  .pill-row { display: flex; flex-wrap: wrap; gap: 14px; justify-content: center; margin-top: 36px; }
  .pill {
    padding: 13px 24px; border-radius: 999px; font-size: 20px; font-weight: 600;
    border: 1px solid rgba(255,255,255,0.22); background: rgba(255,255,255,0.06); color: #fff;
  }
  .pill.mint { background: var(--mint); color: #050507; border-color: var(--mint); font-weight: 700; }
  .pill.dark-solid { background: #0a0a0c; color: #fff; border-color: #0a0a0c; }
  .pill.light-outline { background: rgba(10,10,12,0.05); color: #0a0a0c; border-color: rgba(10,10,12,0.22); }

  /* Persistent Bottom Bar */
  .bar-wrap { position: fixed; left: 0; right: 0; bottom: 0; height: 96px; background: #000; z-index: 100; display: flex; flex-direction: column; }
  .prog-track { width: 100%; height: 4px; background: rgba(255,255,255,0.14); }
  .prog-fill { height: 100%; width: 0%; background: var(--mint); box-shadow: 0 0 12px rgba(74,222,128,0.85); }
  .bar { flex: 1; display: grid; grid-template-columns: 360px 1fr 340px; align-items: center; padding: 0 38px; gap: 24px; }
  .brand { display: flex; align-items: center; gap: 12px; color: #fff; font-size: 18px; font-weight: 700; }
  .brand img { width: 28px; height: 28px; border-radius: 7px; object-fit: contain; }
  .brand .sep { opacity: 0.4; font-weight: 400; }
  .brand .tag { font-weight: 500; opacity: 0.62; font-size: 16px; margin-left: 6px; padding-left: 12px; border-left: 1px solid rgba(255,255,255,0.2); }
  .caption { text-align: center; font-size: 29px; font-weight: 700; color: #fff; letter-spacing: -0.015em; line-height: 1.25; }
  .status-badge { justify-self: end; font: 700 15px/1 var(--mono); letter-spacing: 0.08em; padding: 10px 16px; border-radius: 999px; background: rgba(74,222,128,0.14); color: var(--mint); border: 1px solid rgba(74,222,128,0.45); white-space: nowrap; }

  /* Slide-specific components */
  .alert-phone {
    width: 660px; border-radius: 34px; background: #0c0d10; color: #fff; padding: 36px 40px;
    box-shadow: 0 36px 90px rgba(0,0,0,0.28); border: 1px solid rgba(255,255,255,0.08);
  }
  .alert-time { font-size: 64px; font-weight: 700; letter-spacing: -0.03em; text-align: center; }
  .alert-date { font-size: 20px; opacity: 0.55; text-align: center; margin-bottom: 28px; }
  .notif {
    background: rgba(255,255,255,0.1); border-radius: 20px; padding: 24px 26px;
    border: 1px solid rgba(248,113,113,0.45);
  }
  .notif-top { display: flex; justify-content: space-between; font-size: 16px; opacity: 0.72; margin-bottom: 10px; font-family: var(--mono); }
  .notif-title { font-size: 26px; font-weight: 700; color: #fca5a5; margin-bottom: 6px; }
  .notif-body { font-size: 21px; line-height: 1.4; opacity: 0.92; }

  .logo-lockup { display: flex; align-items: center; gap: 28px; margin-bottom: 34px; }
  .logo-lockup img { width: 118px; height: 118px; border-radius: 28px; box-shadow: 0 0 70px rgba(74,222,128,0.22); border: 1px solid rgba(255,255,255,0.14); }
  .logo-lockup .x { font-size: 44px; opacity: 0.4; font-weight: 300; }

  .stats-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 20px; width: 100%; max-width: 1520px; margin-top: 52px; }
  .stat-card {
    background: var(--card-dark); border: 1px solid var(--border-dark); border-radius: 20px;
    padding: 32px 28px; text-align: left;
  }
  .stat-num { font-size: 46px; font-weight: 800; letter-spacing: -0.03em; color: #fff; }
  .stat-num.mint { color: var(--mint); }
  .stat-lbl { font: 600 16px/1.3 var(--mono); opacity: 0.62; margin-top: 10px; text-transform: uppercase; letter-spacing: 0.08em; }

  .tiers-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 28px; width: 100%; max-width: 1620px; margin-top: 44px; }
  .tier-card {
    background: #fff; border-radius: 24px; padding: 38px 36px; border: 1px solid rgba(10,10,12,0.1);
    box-shadow: 0 18px 46px rgba(0,0,0,0.08);
  }
  .tier-tag { display: inline-block; padding: 7px 14px; border-radius: 999px; font: 700 14px/1 var(--mono); letter-spacing: 0.08em; margin-bottom: 18px; }
  .tier-tag.pq { background: #0a0a0c; color: var(--mint); }
  .tier-tag.cl { background: #e5e7eb; color: #111827; }
  .tier-title { font-size: 36px; font-weight: 800; letter-spacing: -0.025em; margin-bottom: 14px; }
  .tier-body { font-size: 22px; line-height: 1.48; color: #374151; }
  .tier-meta { margin-top: 22px; padding-top: 18px; border-top: 1px solid #e5e7eb; font: 600 16px/1.4 var(--mono); color: #111827; }

  .split { display: grid; grid-template-columns: 1.25fr 0.85fr; gap: 60px; align-items: center; width: 100%; max-width: 1660px; }
  .code-win {
    background: #0d1015; border: 1px solid rgba(255,255,255,0.14); border-radius: 20px; overflow: hidden;
    box-shadow: 0 32px 80px rgba(0,0,0,0.65);
  }
  .code-head {
    height: 48px; padding: 0 22px; display: flex; align-items: center; gap: 10px;
    background: #161b24; border-bottom: 1px solid rgba(255,255,255,0.08); font: 600 16px var(--mono); color: rgba(255,255,255,0.66);
  }
  .dot { width: 13px; height: 13px; border-radius: 50%; }
  .code-body { padding: 28px 30px; font: 500 20px/1.68 var(--mono); color: #d1d5db; white-space: pre; }
  .code-line { display: block; padding: 2px 12px; margin: 0 -12px; border-radius: 8px; }
  .code-line.hl { background: var(--mint-dim); color: #ecfdf5; box-shadow: var(--mint-glow); }
  .kw { color: #93c5fd; } .fn { color: #c4b5fd; } .cm { color: #6b7280; }

  .mux-card {
    width: 100%; max-width: 1460px; background: var(--card-light); color: #0a0a0c; border-radius: 26px;
    padding: 40px 48px; box-shadow: 0 30px 90px rgba(0,0,0,0.5);
  }
  .mux-row { display: grid; grid-template-columns: 180px 1fr 220px; align-items: center; gap: 24px; padding: 22px 26px; border-radius: 16px; background: #fff; margin-bottom: 14px; font-size: 22px; }
  .mux-row .mono { font: 600 18px var(--mono); color: #374151; }
  .mux-status { text-align: right; font: 800 17px var(--mono); color: #15803d; }
  .mux-status.pending { color: #6b7280; }

  .stepper { display: flex; align-items: center; gap: 18px; margin-top: 38px; font: 700 18px var(--mono); }
  .step-dot { padding: 10px 20px; border-radius: 999px; background: rgba(255,255,255,0.08); color: rgba(255,255,255,0.5); border: 1px solid rgba(255,255,255,0.12); }
  .step-dot.done { background: var(--mint); color: #050507; border-color: var(--mint); }
  .step-line { width: 42px; height: 2px; background: rgba(255,255,255,0.2); }
  .step-line.done { background: var(--mint); }

  .attack-list { width: 100%; max-width: 1440px; margin-top: 38px; display: flex; flex-direction: column; gap: 16px; }
  .attack-row {
    display: flex; justify-content: space-between; align-items: center; padding: 24px 34px;
    border-radius: 18px; background: #111318; border: 1px solid rgba(255,255,255,0.11); font-size: 26px; font-weight: 600;
  }
  .attack-badge { font: 800 18px var(--mono); padding: 10px 20px; border-radius: 999px; background: rgba(248,113,113,0.15); color: #fca5a5; border: 1px solid rgba(248,113,113,0.45); }
  .attack-badge.revoked { background: rgba(74,222,128,0.14); color: var(--mint); border-color: rgba(74,222,128,0.5); }

  .mpp-flow { display: grid; grid-template-columns: repeat(5, 1fr); gap: 18px; width: 100%; max-width: 1660px; margin-top: 46px; align-items: stretch; }
  .flow-card {
    background: var(--card-dark); border: 1px solid var(--border-dark); border-radius: 20px;
    padding: 28px 24px; display: flex; flex-direction: column; justify-content: space-between;
  }
  .flow-card.active { border-color: var(--mint); box-shadow: 0 0 36px rgba(74,222,128,0.2); }
  .flow-n { font: 700 15px var(--mono); color: var(--mint); margin-bottom: 14px; }
  .flow-t { font-size: 26px; font-weight: 800; margin-bottom: 10px; line-height: 1.18; }
  .flow-d { font-size: 18px; line-height: 1.45; opacity: 0.72; }
  .flow-val { margin-top: 18px; font: 700 18px var(--mono); color: var(--mint); }

  .proof-table { width: 100%; max-width: 1520px; background: #fff; border-radius: 24px; padding: 34px 42px; margin-top: 34px; box-shadow: 0 24px 60px rgba(0,0,0,0.09); }
  .proof-row { display: grid; grid-template-columns: 320px 1fr 180px; padding: 15px 0; border-bottom: 1px solid #e5e7eb; align-items: center; font-size: 21px; }
  .proof-row:last-child { border-bottom: none; }
  .proof-row .mono { font: 600 17px var(--mono); color: #374151; }
  .proof-pass { justify-self: end; font: 800 16px var(--mono); color: #15803d; background: #dcfce7; padding: 7px 14px; border-radius: 999px; }

  .recap-grid { display: flex; flex-wrap: wrap; gap: 22px; justify-content: center; max-width: 1480px; margin-top: 36px; }
  .recap-pill { padding: 24px 38px; border-radius: 999px; font-size: 32px; font-weight: 800; letter-spacing: -0.02em; background: #0a0a0c; color: #fff; box-shadow: 0 18px 40px rgba(0,0,0,0.14); }
  .recap-pill.mint { background: var(--mint); color: #050507; }
</style>
</head>
<body>
<div class="stage">

  <!-- 01 HOOK (LIGHT) -->
  <section class="slide light" data-id="01-hook">
    <div class="kicker">The AI Agent Treasury Problem</div>
    <div class="alert-phone">
      <div class="alert-time">09:50</div>
      <div class="alert-date">Treasury Agent · Live Key Alert</div>
      <div class="notif">
        <div class="notif-top"><span>QUASAR MONITOR</span><span>now</span></div>
        <div class="notif-title">Prompt injection detected</div>
        <div class="notif-body">An agent holding a raw Stellar Ed25519 key just attempted to drain 100% of the company treasury.</div>
      </div>
    </div>
    <div class="sub" style="color:#1f2937;opacity:0.9;margin-top:34px;font-weight:600;">One raw key is all-or-nothing — and quantum-vulnerable.</div>
  </section>

  <!-- 02 REVEAL (DARK) -->
  <section class="slide dark" data-id="02-reveal">
    <div class="ribbons"><svg viewBox="0 0 1920 984" fill="none"><path d="M-100 680 C 400 420, 1200 840, 2020 340" stroke="white" stroke-width="2"/><path d="M-100 740 C 500 460, 1300 880, 2020 400" stroke="white" stroke-width="1.2"/></svg></div>
    <div class="logo-lockup">
      <img src="${quasarLogoUrl}" alt="Quasar" />
      <span class="x">×</span>
      <img src="${stellarLogoUrl}" alt="Stellar" />
    </div>
    <div class="h1">Quasar</div>
    <div class="sub" style="font-size:38px;color:#fff;opacity:0.92;font-weight:600;">Give AI agents a budget, not your treasury.</div>
    <div class="pill-row">
      <span class="pill mint">On-Chain Spend Firewall</span>
      <span class="pill">CAP-0087 ML-DSA-65</span>
      <span class="pill">CAP-0084 W… Invoices</span>
      <span class="pill">HTTP 402 MPP</span>
    </div>
  </section>

  <!-- 03 HERO STATS (DARK) -->
  <section class="slide dark" data-id="03-hero">
    <div class="ribbons"><svg viewBox="0 0 1920 984" fill="none"><path d="M-60 220 C 560 460, 1180 60, 1980 280" stroke="white" stroke-width="1.8"/><path d="M-60 760 C 600 560, 1220 920, 1980 620" stroke="#4ade80" stroke-width="1.4"/></svg></div>
    <div class="kicker">Stellar Protocol 30 “Bell” + Protocol 27 “Zipper”</div>
    <div class="h1" style="font-size:78px;">Spending firewall,<br/>enforced inside <span style="color:var(--mint);">__check_auth</span></div>
    <div class="sub">Not a prompt. Not a wrapper vault. Every transfer and channel open is checked natively by the Stellar smart account.</div>
    <div class="stats-grid">
      <div class="stat-card"><div class="stat-num mint">1,952 B</div><div class="stat-lbl">ML-DSA-65 Guardian Key</div></div>
      <div class="stat-card"><div class="stat-num">65 / 65</div><div class="stat-lbl">Rust Security &amp; Fuzz</div></div>
      <div class="stat-card"><div class="stat-num">17 Txs</div><div class="stat-lbl">Verified on Testnet</div></div>
      <div class="stat-card"><div class="stat-num mint">SEP-40</div><div class="stat-lbl">Reflector USD Guard</div></div>
    </div>
  </section>

  <!-- 04 THREE TIERS (LIGHT) -->
  <section class="slide light" data-id="04-tiers">
    <div class="kicker">Clear Authority & Honest Quantum Posture</div>
    <div class="h2" style="color:#0a0a0c;">Three tiers. Zero ambiguity.</div>
    <div class="tiers-grid">
      <div class="tier-card">
        <span class="tier-tag pq">POST-QUANTUM · FIPS 204</span>
        <div class="tier-title">1. Guardian Root</div>
        <div class="tier-body">Controls policy updates, SEP-40 oracle binding, unfreeze(), key rotation, and upgrades using native ML-DSA-65.</div>
        <div class="tier-meta">1,952B pubkey · 3,309B sig · CAP-0087</div>
      </div>
      <div class="tier-card">
        <span class="tier-tag cl">CLASSICAL · BOUNDED</span>
        <div class="tier-title">2. Operator Tier</div>
        <div class="tier-body">RP-ID + origin-bound WebAuthn Passkeys or P27 delegated wallets with XLM + USD caps, kill switch &amp; freeze().</div>
        <div class="tier-meta">rpIdHash + origin · freeze() · revoke_agent</div>
      </div>
      <div class="tier-card">
        <span class="tier-tag cl">CLASSICAL · FIREWALLED</span>
        <div class="tier-title">3. AI Agent Key</div>
        <div class="tier-body">Single-token session key locked to allowlists, expiry, live Reflector USD caps &amp; exact channel-deposit matching.</div>
        <div class="tier-meta">Repo-local MCP · Zero master key</div>
      </div>
    </div>
  </section>

  <!-- 05 GUARDIAN CODE SPLIT (DARK) -->
  <section class="slide dark" data-id="05-guardian">
    <div class="split">
      <div class="code-win">
        <div class="code-head"><span class="dot" style="background:#ff5f57"></span><span class="dot" style="background:#febc2e"></span><span class="dot" style="background:#28c840"></span><span style="margin-left:8px">contracts/quasar-account/src/policy.rs</span></div>
        <div class="code-body"><span class="code-line"><span class="cm">// CAP-0087 native ML-DSA-65 verification</span></span>
<span class="code-line"><span class="kw">let</span> message = payload.to_bytes();</span>
<span class="code-line"><span class="kw">let</span> ctx = Bytes::from_slice(env, GUARDIAN_CONTEXT);</span>
<span class="code-line hl">env.crypto().<span class="fn">ml_dsa_65_verify</span>(&amp;pk, &amp;message, &amp;sig, &amp;ctx);</span>
<span class="code-line">roles.guardian = <span class="kw">true</span>;</span></div>
      </div>
      <div>
        <div class="kicker">Root Of Trust + Live USD Guard</div>
        <div class="h2">Native ML-DSA-65.<br/>Fail-closed USD caps.</div>
        <div class="sub" style="text-align:left;font-size:25px;">Verified natively inside Stellar Core via Protocol 30 host functions, paired with live Reflector SEP-40 USD caps and RP-bound Passkeys.</div>
      </div>
    </div>
  </section>

  <!-- 06 MUXED INVOICE (DARK) -->
  <section class="slide dark" data-id="06-muxed">
    <div class="kicker">CAP-0084 Muxed Contract Addresses</div>
    <div class="h2" style="margin-bottom:34px;">One vendor contract. Unlimited invoices.</div>
    <div class="mux-card">
      <div class="mux-row">
        <strong>INVOICE #42</strong>
        <span class="mono">WAZG2LQ5XFMA6DFL…AAAAFLQ4Y → base CAZG2L…7PJXD</span>
        <span class="mux-status" data-rev="0.18">PAID · id=42</span>
      </div>
      <div class="mux-row">
        <strong>INVOICE #108</strong>
        <span class="mono">WAZG2LQ5XFMA6DFL…AAAANRQI4 → base CAZG2L…7PJXD</span>
        <span class="mux-status" data-rev="0.48">PAID · id=108</span>
      </div>
      <div class="mux-row">
        <strong>INVOICE #9001</strong>
        <span class="mono">WAZG2LQ5XFMA6DFL…AABDFG2MK → base CAZG2L…7PJXD</span>
        <span class="mux-status pending">CSV / JSON EXPORT</span>
      </div>
    </div>
    <div class="stepper">
      <span class="step-dot done">Deploy Vault</span><span class="step-line done"></span>
      <span class="step-dot done">Pay W… Invoice</span><span class="step-line done"></span>
      <span class="step-dot">Firewall Check</span><span class="step-line"></span>
      <span class="step-dot">HTTP 402 Settle</span>
    </div>
  </section>

  <!-- 07 ATTACKS (DARK) -->
  <section class="slide dark" data-id="07-attacks">
    <div class="kicker">Adversarial Security Checks</div>
    <div class="h2">What if the agent goes rogue?</div>
    <div class="attack-list">
      <div class="attack-row" data-rev="0.12"><span>Unallowlisted W… phishing address (#666)</span><span class="attack-badge">REJECTED · RecipientNotAllowed</span></div>
      <div class="attack-row" data-rev="0.28"><span>Over-cap drain (25 XLM) or SAC approve() escape</span><span class="attack-badge">REJECTED · Limit / Context Guard</span></div>
      <div class="attack-row" data-rev="0.44"><span>Spoofed WebAuthn origin (.evil.com) or stale oracle</span><span class="attack-badge">REJECTED · Fail-Closed</span></div>
      <div class="attack-row" data-rev="0.60"><span>HTTP 402 mode downgrade or fake channel contract</span><span class="attack-badge">REJECTED · HTTP 402 / 403</span></div>
      <div class="attack-row" data-rev="0.76"><span>Operator freeze() halts vault → ML-DSA-65 unfreeze()</span><span class="attack-badge revoked">CIRCUIT BREAKER</span></div>
    </div>
  </section>

  <!-- 08 ANTI-SMUGGLE CODE (DARK) -->
  <section class="slide dark" data-id="08-code-smuggle">
    <div class="split">
      <div class="code-win">
        <div class="code-head"><span class="dot" style="background:#ff5f57"></span><span class="dot" style="background:#febc2e"></span><span class="dot" style="background:#28c840"></span><span style="margin-left:8px">contracts/quasar-account/src/policy.rs</span></div>
        <div class="code-body"><span class="code-line"><span class="kw">let</span> to = MuxedAddress::<span class="fn">try_from_val</span>(env, &amp;arg1)?.address();</span>
<span class="code-line"><span class="cm">// ...accumulate channel transfers &amp; declared deposits...</span></span>
<span class="code-line"> </span>
<span class="code-line hl"><span class="kw">if</span> actual_channel_transfer != expected_channel_deposit {</span>
<span class="code-line hl">    <span class="kw">return</span> Err(QuasarError::RecipientNotAllowed);</span>
<span class="code-line hl">}</span></div>
      </div>
      <div>
        <div class="kicker">Anti-Smuggling Invariant</div>
        <div class="h2">Every stroop<br/>accounted for.</div>
        <div class="sub" style="text-align:left;font-size:25px;">Even if an agent mixes a legitimate channel open with a hidden raw transfer, <code style="color:var(--mint);">__check_auth</code> rejects the entire transaction atomically.</div>
      </div>
    </div>
  </section>

  <!-- 09 HTTP 402 MPP (DARK) -->
  <section class="slide dark" data-id="09-mpp">
    <div class="kicker">HTTP 402 Machine Payments Protocol</div>
    <div class="h2">Sub-second billing. Real on-chain escrow.</div>
    <div class="mpp-flow">
      <div class="flow-card" data-rev="0.06"><div class="flow-n">01 · OPEN</div><div class="flow-t">Escrow Channel</div><div class="flow-d">Agent opens a 5 XLM channel inside QuasarChannel v2.</div><div class="flow-val">5.00 XLM</div></div>
      <div class="flow-card" data-rev="0.24"><div class="flow-n">02 · CHALLENGE</div><div class="flow-t">HTTP 402</div><div class="flow-d">/api/mpp returns WWW-Authenticate challenge.</div><div class="flow-val">status 402</div></div>
      <div class="flow-card active" data-rev="0.42"><div class="flow-n">03 · VERIFY</div><div class="flow-t">RPC + KV Replay</div><div class="flow-d">Live getLedgerEntries + Cloudflare KV high-water mark.</div><div class="flow-val">MPP_KV + onchain</div></div>
      <div class="flow-card" data-rev="0.60"><div class="flow-n">04 · STREAM</div><div class="flow-t">Signed Vouchers</div><div class="flow-d">Network-bound Ed25519 vouchers verified in ms.</div><div class="flow-val">&lt;15 ms / call</div></div>
      <div class="flow-card" data-rev="0.78"><div class="flow-n">05 · CLOSE</div><div class="flow-t">1-Tx Settle</div><div class="flow-d">Provider paid exact total, remainder refunded.</div><div class="flow-val">0.50 / 4.50 XLM</div></div>
    </div>
  </section>

  <!-- 10 PROOFS TABLE (LIGHT) -->
  <section class="slide light" data-id="10-proofs">
    <div class="kicker">Read-Only Verification · Zero Secrets · Zero New Txs</div>
    <div class="h2" style="color:#0a0a0c;">$ npm run verify:proofs</div>
    <div class="proof-table">
      <div class="proof-row"><strong>QuasarAccount v3</strong><span class="mono">CDND5M3G…6BDCXRD · wasm e0db7eb2…7d3f9e</span><span class="proof-pass">PASS</span></div>
      <div class="proof-row"><strong>QuasarChannel v2</strong><span class="mono">CB7FAKHH…TSASFM · wasm 0b15c9f4…a4fc69</span><span class="proof-pass">PASS</span></div>
      <div class="proof-row"><strong>Reflector SEP-40 + W… #42</strong><span class="mono">CCYOZJCO…MJRN63 · WAZG2L…FLQ4Y (ledger #6447695)</span><span class="proof-pass">PASS</span></div>
      <div class="proof-row"><strong>17 Testnet Transactions</strong><span class="mono">Guardian · SEP-40 · RP Passkey · P27 · Muxed · Freeze · Kill</span><span class="proof-pass">17 / 17 PASS</span></div>
      <div class="proof-row"><strong>Tests &amp; GitHub Actions</strong><span class="mono">65/65 Rust security &amp; fuzz · CI + Testnet Verify green</span><span class="proof-pass">GREEN</span></div>
    </div>
  </section>

  <!-- 11 RECAP (LIGHT) -->
  <section class="slide light" data-id="11-recap">
    <div class="kicker">Everything Working Together</div>
    <div class="h2" style="color:#0a0a0c;font-size:66px;">Built for Stellar Protocol 30</div>
    <div class="recap-grid">
      <span class="recap-pill mint">On-chain firewall</span>
      <span class="recap-pill">Post-quantum Guardian</span>
      <span class="recap-pill">Reflector SEP-40 USD</span>
      <span class="recap-pill mint">RP Passkeys &amp; Freeze</span>
      <span class="recap-pill">Cloudflare KV 402</span>
    </div>
  </section>

  <!-- 12 OUTRO (DARK) -->
  <section class="slide dark" data-id="12-outro">
    <div class="ribbons"><svg viewBox="0 0 1920 984" fill="none"><path d="M-100 320 C 480 620, 1280 120, 2020 480" stroke="white" stroke-width="1.8"/><path d="M-100 660 C 560 400, 1340 840, 2020 560" stroke="#4ade80" stroke-width="1.4"/></svg></div>
    <div class="logo-lockup">
      <img src="${quasarLogoUrl}" alt="Quasar" />
      <span class="x">×</span>
      <img src="${stellarLogoUrl}" alt="Stellar" />
    </div>
    <div class="h1" style="font-size:84px;">Quasar</div>
    <div class="sub" style="font-size:32px;color:#fff;opacity:0.9;">Live on Stellar Testnet · Protocol 30 “Bell”</div>
    <div class="pill-row">
      <span class="pill mint">usequasar.pages.dev</span>
      <span class="pill">github.com/gifarz/quasar</span>
      <span class="pill">npm run verify:proofs</span>
    </div>
    <div class="sub" style="font-size:20px;margin-top:34px;opacity:0.55;font-family:var(--mono);">Stellar Hacks: Full Orbit · Build #54845 · Unaudited Testnet Beta · Apache-2.0</div>
  </section>

</div>

<!-- PERSISTENT LOWER-THIRD BAR -->
<div class="bar-wrap">
  <div class="prog-track"><div class="prog-fill" id="prog"></div></div>
  <div class="bar">
    <div class="brand">
      <img src="${quasarLogoUrl}" alt="Quasar" />
      <span class="sep">×</span>
      <img src="${stellarLogoUrl}" alt="Stellar" />
      <span>Quasar</span>
      <span class="tag">Stellar Protocol 30</span>
    </div>
    <div class="caption" id="cap"></div>
    <div class="status-badge" id="badge"></div>
  </div>
</div>

<script>
const DATA = ${dataJson};
const slides = {};
for (const el of document.querySelectorAll('.slide')) slides[el.dataset.id] = el;
const prog = document.getElementById('prog');
const cap = document.getElementById('cap');
const badge = document.getElementById('badge');

window.__setFrame = function(t) {
  prog.style.width = Math.min(100, Math.max(0, (t / DATA.totalSec) * 100)).toFixed(3) + '%';
  let active = DATA.timings[DATA.timings.length - 1];
  for (const b of DATA.timings) {
    if (t >= b.start && t < b.end) { active = b; break; }
  }
  const localT = t - active.start;
  const dur = Math.max(0.01, active.end - active.start);
  const p = Math.min(1, Math.max(0, localT / dur));

  for (const [id, el] of Object.entries(slides)) {
    if (id === active.id) {
      const fadeIn = Math.min(1, localT / 0.24);
      const fadeOut = Math.min(1, (active.end - t) / 0.18);
      const op = Math.max(0, Math.min(fadeIn, active === DATA.timings[DATA.timings.length - 1] ? 1 : fadeOut));
      const ty = (1 - fadeIn) * 16;
      el.style.opacity = op.toFixed(3);
      el.style.transform = 'translateY(' + ty.toFixed(1) + 'px)';
      // progressive reveals inside slide
      for (const node of el.querySelectorAll('[data-rev]')) {
        const thresh = Number(node.getAttribute('data-rev'));
        const rp = Math.max(0, Math.min(1, (p - thresh) / 0.10));
        node.style.opacity = (0.18 + 0.82 * rp).toFixed(3);
        node.style.transform = 'translateY(' + ((1 - rp) * 10).toFixed(1) + 'px)';
      }
    } else {
      el.style.opacity = '0';
    }
  }

  let text = '';
  for (const c of active.chunks) {
    if (t >= c.start && t <= c.end + 0.25) { text = c.text; break; }
  }
  cap.textContent = text;

  if (active.badge) {
    badge.style.display = '';
    badge.textContent = active.badge;
  } else {
    badge.style.display = 'none';
  }
};
window.__setFrame(0);
</script>
</body>
</html>`;
}
