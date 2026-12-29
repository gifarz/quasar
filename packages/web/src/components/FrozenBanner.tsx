import React from "react";
import { Loader2, Snowflake, Unlock } from "lucide-react";
import { useSandbox } from "../context/SandboxContext";

/**
 * High-contrast global circuit-breaker banner pinned across all console routes
 * whenever the live QuasarAccount is frozen on-chain (`is_frozen() == true`).
 */
export const FrozenBanner: React.FC = () => {
  const {
    session,
    vaultOnChainState,
    usdcVaultOnChainState,
    busyStep,
    busyAction,
    unfreezeVaultOnChain,
  } = useSandbox();

  const isFrozen = Boolean(
    vaultOnChainState?.isFrozen || usdcVaultOnChainState?.isFrozen
  );
  if (!session || !isFrozen) return null;

  return (
    <div className="frozen-banner" role="alert">
      <div className="frozen-banner-inner">
        <div className="frozen-banner-copy">
          <Snowflake size={18} color="#fca5a5" style={{ flexShrink: 0 }} />
          <span>
            <strong>VAULT FROZEN ON-CHAIN:</strong>{" "}
            <code>QuasarAccount::__check_auth</code> is actively blocking all
            Operator, Passkey, Protocol 27 Delegate, and AI Agent transfers
            (<code>QuasarError::VaultFrozen #19</code>). Only the post-quantum
            ML-DSA-65 Guardian can restore access.
          </span>
        </div>

        <button
          type="button"
          className="btn-primary-pill"
          disabled={Boolean(busyStep)}
          onClick={() => unfreezeVaultOnChain().catch(() => {})}
        >
          {busyAction === "vault-unfreeze"
            ? "Unfreezing (ML-DSA-65)…"
            : "Unfreeze via ML-DSA-65 Guardian"}
          <span className="btn-plus-disc" aria-hidden="true">
            {busyAction === "vault-unfreeze" ? (
              <Loader2 size={14} className="spin" />
            ) : (
              <Unlock size={13} strokeWidth={2.5} />
            )}
          </span>
        </button>
      </div>
    </div>
  );
};
