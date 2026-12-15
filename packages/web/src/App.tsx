import React, { useEffect, useState } from "react";
import { rpc } from "@stellar/stellar-sdk";
import { EnergyFibresCanvas } from "./components/EnergyFibresCanvas";
import { Navbar, RoutePath } from "./components/Navbar";
import { QuasarLogo } from "./components/QuasarLogo";
import { LandingPage } from "./pages/LandingPage";
import { GuardianPage } from "./pages/GuardianPage";
import { RoutingPage } from "./pages/RoutingPage";
import { AgentsPage } from "./pages/AgentsPage";
import { DeploymentManifest, ProofsPage } from "./pages/ProofsPage";

const VALID_ROUTES: RoutePath[] = [
  "/",
  "/guardian",
  "/routing",
  "/agents",
  "/proofs",
];

function parseRoute(pathname: string): RoutePath {
  return VALID_ROUTES.includes(pathname as RoutePath)
    ? (pathname as RoutePath)
    : "/";
}

export default function App() {
  const [route, setRoute] = useState<RoutePath>(() =>
    parseRoute(window.location.pathname)
  );
  const [ledger, setLedger] = useState<number | null>(null);
  const [deployment, setDeployment] = useState<DeploymentManifest | null>(null);

  useEffect(() => {
    const onPop = () => setRoute(parseRoute(window.location.pathname));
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

  const navigate = (next: RoutePath) => {
    if (next !== route) {
      window.history.pushState({}, "", next);
      setRoute(next);
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <EnergyFibresCanvas intensity={route === "/" ? 1 : 0.55} />
      <div className="app-shell">
        <Navbar currentRoute={route} onNavigate={navigate} ledger={ledger} />

        {route === "/" && <LandingPage onNavigate={navigate} ledger={ledger} />}
        {route === "/guardian" && (
          <GuardianPage
            onNavigate={navigate}
            grantTxHash={deployment?.transactions.grantAgentMlDsa65}
          />
        )}
        {route === "/routing" && (
          <RoutingPage
            onNavigate={navigate}
            defaultContract={deployment?.contracts.vendorContract ?? ""}
            muxedTxHash={deployment?.transactions.agentMuxedPayment}
          />
        )}
        {route === "/agents" && (
          <AgentsPage
            onNavigate={navigate}
            channelCloseTxHash={deployment?.transactions.channelClose}
            killSwitchTxHash={deployment?.transactions.operatorKillSwitch}
          />
        )}
        {route === "/proofs" && (
          <ProofsPage
            onNavigate={navigate}
            deployment={deployment}
            ledger={ledger}
          />
        )}

        <footer className="footer">
          <div className="container footer-inner">
            <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
              <QuasarLogo size={20} />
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
    </>
  );
}
