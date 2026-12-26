import React, { useMemo } from "react";
import { encode } from "uqr";

interface QrCodeSvgProps {
  value: string;
  size?: number;
  label?: string;
}

/**
 * Deterministic, zero-network ISO/IEC 18004 SVG QR code rendered locally
 * with high contrast for mobile wallets (Varial, Freighter, Lobstr).
 */
export const QrCodeSvg: React.FC<QrCodeSvgProps> = ({
  value,
  size = 180,
  label = "Scan to pay Stellar CAP-0084 W... invoice",
}) => {
  const { modules, dim } = useMemo(() => {
    const res = encode(value, { ecc: "M", border: 2 });
    return { modules: res.data, dim: res.size };
  }, [value]);

  const rects: React.ReactNode[] = [];
  for (let y = 0; y < dim; y++) {
    const row = modules[y];
    for (let x = 0; x < dim; x++) {
      if (row[x]) {
        rects.push(<rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} />);
      }
    }
  }

  return (
    <div
      style={{
        display: "inline-flex",
        padding: 12,
        borderRadius: 16,
        background: "#ffffff",
        border: "1px solid rgba(255,255,255,0.22)",
        boxShadow: "0 12px 32px rgba(0,0,0,0.45)",
      }}
    >
      <svg
        role="img"
        aria-label={label}
        width={size}
        height={size}
        viewBox={`0 0 ${dim} ${dim}`}
        shapeRendering="crispEdges"
      >
        <rect width={dim} height={dim} fill="#ffffff" />
        <g fill="#050507">{rects}</g>
      </svg>
    </div>
  );
};
