import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowUp,
  CheckCircle2,
  ExternalLink,
  Loader2,
  X,
} from "lucide-react";
import { useSandbox } from "../context/SandboxContext";

const EXPLORER = "https://stellar.expert/explorer/testnet";

/**
 * Persistent floating status dock visible from any scroll position.
 * Surfaces live RPC progress + elapsed time, immediate errors with dismiss/jump
 * actions, and brief transaction confirmations so users never have to scroll up.
 */
export const ActivityBanner: React.FC = () => {
  const { busyStep, busySince, lastError, clearError, lastNotice, clearNotice } =
    useSandbox();
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (!busyStep || !busySince) {
      setElapsedSec(0);
      return;
    }
    const tick = () => setElapsedSec((Date.now() - busySince) / 1000);
    tick();
    const id = window.setInterval(tick, 200);
    return () => window.clearInterval(id);
  }, [busyStep, busySince]);

  // Auto-dismiss success notices after 7 seconds while keeping errors sticky
  useEffect(() => {
    if (!lastNotice || lastNotice.tone !== "success") return;
    const id = window.setTimeout(() => clearNotice(), 7000);
    return () => window.clearTimeout(id);
  }, [lastNotice, clearNotice]);

  if (!busyStep && !lastError && !lastNotice) return null;

  const jumpToVault = () => {
    const el = document.getElementById("tour-deploy");
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.classList.remove("tour-spotlight");
      void el.offsetWidth;
      el.classList.add("tour-spotlight");
      window.setTimeout(() => el.classList.remove("tour-spotlight"), 2600);
    } else {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  return (
    <div className="activity-dock" role="status" aria-live="polite">
      {busyStep && (
        <div className="activity-card busy">
          <div className="activity-row">
            <Loader2 size={16} className="spin" />
            <div className="activity-body">
              <div className="activity-title">
                Processing on Stellar Testnet
                <span className="activity-timer">{elapsedSec.toFixed(1)}s</span>
              </div>
              <div className="activity-msg">{busyStep}</div>
            </div>
          </div>
          <div className="busy-bar-track" aria-hidden="true">
            <div className="busy-bar-fill" />
          </div>
        </div>
      )}

      {!busyStep && lastError && (
        <div className="activity-card error" role="alert">
          <div className="activity-row">
            <AlertTriangle size={16} color="#fca5a5" style={{ flexShrink: 0, marginTop: 2 }} />
            <div className="activity-body">
              <div className="activity-title" style={{ color: "#fca5a5" }}>
                Action Failed / RPC Notice
              </div>
              <div className="activity-msg">{lastError}</div>
              <div className="activity-actions">
                <button className="preset-chip" onClick={jumpToVault}>
                  <ArrowUp size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
                  Scroll to Vault
                </button>
                <button className="preset-chip" onClick={clearError}>
                  Dismiss
                </button>
              </div>
            </div>
            <button
              className="activity-close"
              onClick={clearError}
              aria-label="Dismiss error"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {!busyStep && !lastError && lastNotice && (
        <div className="activity-card success">
          <div className="activity-row">
            <CheckCircle2 size={16} color="#86efac" style={{ flexShrink: 0, marginTop: 2 }} />
            <div className="activity-body">
              <div className="activity-title" style={{ color: "#86efac" }}>
                {lastNotice.title}
                {lastNotice.sponsored && (
                  <span className="badge green" style={{ padding: "1px 7px", fontSize: "0.62rem" }}>
                    GASLESS
                  </span>
                )}
              </div>
              {lastNotice.detail && (
                <div className="activity-msg">{lastNotice.detail}</div>
              )}
              {lastNotice.txHash && (
                <a
                  className="explorer-link"
                  style={{ fontSize: "0.75rem", marginTop: 4 }}
                  href={`${EXPLORER}/tx/${lastNotice.txHash}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  View Tx {lastNotice.txHash.slice(0, 10)}…{lastNotice.txHash.slice(-6)}{" "}
                  <ExternalLink size={12} />
                </a>
              )}
            </div>
            <button
              className="activity-close"
              onClick={clearNotice}
              aria-label="Dismiss notification"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
