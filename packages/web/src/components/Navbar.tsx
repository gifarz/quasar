import React, { useState } from "react";
import { Menu, X } from "lucide-react";
import { QuasarLogo } from "./QuasarLogo";
import { StellarLogo } from "./StellarLogo";

export type RoutePath =
  | "/"
  | "/guardian"
  | "/routing"
  | "/agents"
  | "/proofs"
  | "/pay";

interface NavbarProps {
  currentRoute: RoutePath;
  onNavigate: (route: RoutePath) => void;
  ledger: number | null;
}

const NAV_ITEMS: { route: RoutePath; label: string }[] = [
  { route: "/", label: "Overview" },
  { route: "/guardian", label: "Treasury" },
  { route: "/agents", label: "Agents & 402" },
  { route: "/routing", label: "Invoices" },
  { route: "/proofs", label: "Proofs" },
];

export const Navbar: React.FC<NavbarProps> = ({
  currentRoute,
  onNavigate,
  ledger,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);

  const go = (route: RoutePath) => {
    setMobileOpen(false);
    onNavigate(route);
  };

  return (
    <>
      <div className="nav-wrap">
        <nav className="nav-bar" aria-label="Main navigation">
          <button className="brand-btn" onClick={() => go("/")}>
            <QuasarLogo size={28} />
            <span className="brand-wordmark">Quasar</span>
          </button>

          <div className="nav-links">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.route}
                className={`nav-link ${currentRoute === item.route ? "active" : ""}`}
                onClick={() => go(item.route)}
                aria-current={currentRoute === item.route ? "page" : undefined}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="nav-right">
            <span className="ledger-pill">
              <StellarLogo size={14} />
              <span className="live-dot" />
              {ledger ? `Ledger #${ledger.toLocaleString()}` : "Testnet P30"}
            </span>
            <button className="nav-cta" onClick={() => go("/guardian")}>
              Launch Treasury
            </button>
            <button
              className="mobile-menu-btn"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
            >
              <Menu size={18} />
            </button>
          </div>
        </nav>
      </div>

      {mobileOpen && (
        <div className="mobile-drawer" role="dialog" aria-label="Navigation menu">
          <div className="mobile-drawer-top">
            <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
              <QuasarLogo size={26} />
              <span className="brand-wordmark">Quasar</span>
            </span>
            <button
              className="mobile-menu-btn"
              style={{ display: "inline-flex" }}
              onClick={() => setMobileOpen(false)}
              aria-label="Close menu"
            >
              <X size={18} />
            </button>
          </div>
          {NAV_ITEMS.map((item) => (
            <button
              key={item.route}
              className={`mobile-drawer-link ${currentRoute === item.route ? "active" : ""}`}
              onClick={() => go(item.route)}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </>
  );
};
