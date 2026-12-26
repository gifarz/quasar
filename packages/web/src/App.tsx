import React, { Suspense, lazy, useEffect, useState } from "react";
import { rpc } from "@stellar/stellar-sdk";
import { ActivityBanner } from "./components/ActivityBanner";
import { EnergyFibresCanvas } from "./components/EnergyFibresCanvas";
import { JudgeChecklist } from "./components/JudgeChecklist";
import { Navbar, RoutePath } from "./components/Navbar";
import { QuasarLogo } from "./components/QuasarLogo";
import { StellarLogo } from "./components/StellarLogo";
import { SandboxProvider } from "./context/SandboxContext";
import { LandingPage } from "./pages/LandingPage";
import type { DeploymentManifest } from "./pages/ProofsPage";

const GuardianPage = lazy(() =>
  import("./pages/GuardianPage").then((m) => ({ default: m.GuardianPage }))
);
const RoutingPage = lazy(() =>
  import("./pages/RoutingPage").then((m) => ({ default: m.RoutingPage }))
);
const AgentsPage = lazy(() =>
  import("./pages/AgentsPage").then((m) => ({ default: m.AgentsPage }))
);
const ProofsPage = lazy(() =>
  import("./pages/ProofsPage").then((m) => ({ default: m.ProofsPage }))
);
const PayInvoicePage = lazy(() =>
  import("./pages/PayInvoicePage").then((m) => ({ default: m.PayInvoicePage }))
);

const VALID_ROUTES: RoutePath[] = [
  "/",
  "/guardian",
  "/routing",
  "/agents",
  "/proofs",
  "/pay",
];

function parseRoute(pathname: string, search = ""): RoutePath {
  if (pathname === "/pay") {
    return "/pay";
  }
  if (new URLSearchParams(search).has("vault")) {
    return "/proofs";
  }
  return VALID_ROUTES.includes(pathname as RoutePath)
    ? (pathname as RoutePath)
    : "/";
}

export default function App() {
  const [route, setRoute] = useState<RoutePath>(() =>
    parseRoute(window.location.pathname, window.location.search)
  );
  const [pendingAnchor, setPendingAnchor] = useState<{
    id: string;
    nonce: number;
  } | null>(null);
  const [ledger, setLedger] = useState<number | null>(null);
  const [deployment, setDeployment] = useState<DeploymentManifest | null>(null);

  useEffect(() => {
    const onPop = () =>
      setRoute(parseRoute(window.location.pathname, window.location.search));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    const server = new rpc.Server("https://soroban-testnet.stellar.org");
    server
      .getLatestLedger()
      .then((l) => setLedger(l.sequence))
      .catch(() => setLedger(null));

    fetch("/testnet.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: DeploymentManifest | null) => {
        if (data) setDeployment(data);
      })
      .catch(() => {});
  }, []);

  const navigate = (next: RoutePath, anchorId?: string) => {
    const keepQuery =
      (next === "/pay" && window.location.pathname === "/pay") ||
      (next === "/proofs" && new URLSearchParams(window.location.search).has("vault"));
    if (next !== route || (window.location.search && !keepQuery)) {
      window.history.pushState(
        {},
        "",
        keepQuery ? `${next}${window.location.search}` : next
      );
      setRoute(next);
    }
    if (anchorId) {
      setPendingAnchor({ id: anchorId, nonce: Date.now() });
    } else {
      setPendingAnchor(null);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  useEffect(() => {
    if (!pendingAnchor) return;
    let attempts = 0;
    let cancelled = false;
    let clearSpotTimer: number | undefined;
    let retryTimer: number | undefined;

    const focusTarget = () => {
      if (cancelled) return;
      const el = document.getElementById(pendingAnchor.id);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
        el.classList.remove("tour-spotlight");
        void el.offsetWidth;
        el.classList.add("tour-spotlight");
        clearSpotTimer = window.setTimeout(() => {
          el.classList.remove("tour-spotlight");
        }, 2800);
        setPendingAnchor(null);
        return;
      }
      if (attempts < 25) {
        attempts++;
        retryTimer = window.setTimeout(focusTarget, 80);
      } else {
        setPendingAnchor(null);
      }
    };

    retryTimer = window.setTimeout(focusTarget, 60);
    return () => {
      cancelled = true;
      if (retryTimer) window.clearTimeout(retryTimer);
      if (clearSpotTimer) window.clearTimeout(clearSpotTimer);
    };
  }, [pendingAnchor, route]);

  return (
    <SandboxProvider>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <EnergyFibresCanvas intensity={route === "/" ? 1 : 0.55} />
      <div className="app-shell">
        <Navbar currentRoute={route} onNavigate={navigate} ledger={ledger} />

        {route === "/" ? (
          <LandingPage onNavigate={navigate} ledger={ledger} />
        ) : (
          <Suspense
            fallback={
              <main id="main-content" className="page-wrap">
                <div className="container">
                  <div className="panel page-skeleton">
                    <div className="skeleton-bar" style={{ width: "34%" }} />
                    <div
                      className="skeleton-bar"
                      style={{ width: "68%", height: 32 }}
                    />
                    <div className="skeleton-bar" style={{ width: "52%" }} />
                  </div>
                </div>
              </main>
            }
          >
            {route === "/guardian" && (
              <GuardianPage onNavigate={navigate} deployment={deployment} />
            )}
            {route === "/routing" && (
              <RoutingPage onNavigate={navigate} deployment={deployment} />
            )}
            {route === "/agents" && (
              <AgentsPage onNavigate={navigate} deployment={deployment} />
            )}
            {route === "/proofs" && (
              <ProofsPage
                onNavigate={navigate}
                deployment={deployment}
                ledger={ledger}
              />
            )}
            {route === "/pay" && (
              <PayInvoicePage onNavigate={navigate} deployment={deployment} />
            )}
          </Suspense>
        )}

        <ActivityBanner />
        <JudgeChecklist onNavigate={navigate} />

        <footer className="footer">
          <div className="container footer-inner">
            <span
              style={{ display: "inline-flex", alignItems: "center", gap: 10 }}
            >
              <QuasarLogo size={20} />
              <span style={{ opacity: 0.45 }}>×</span>
              <StellarLogo size={17} />
              Quasar · Post Quantum Smart Treasury on Stellar Protocol 30
            </span>
            <div className="footer-links">
              <button onClick={() => navigate("/")}>Overview</button>
              <button onClick={() => navigate("/guardian")}>Guardian</button>
              <button onClick={() => navigate("/routing")}>Routing</button>
              <button onClick={() => navigate("/agents")}>Agents</button>
              <button onClick={() => navigate("/proofs")}>Testnet Proofs</button>
            </div>
          </div>
        </footer>
      </div>
    </SandboxProvider>
  );
}
