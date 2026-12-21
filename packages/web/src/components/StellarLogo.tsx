import React from "react";

interface StellarLogoProps {
  size?: number;
  className?: string;
}

/**
 * Official Stellar monochrome mark rendered alongside Quasar branding.
 */
export const StellarLogo: React.FC<StellarLogoProps> = ({
  size = 16,
  className,
}) => (
  <img
    src="/stellar-logo.png"
    alt="Stellar"
    width={size}
    height={size}
    className={className}
    style={{
      display: "inline-block",
      flexShrink: 0,
      objectFit: "contain",
      verticalAlign: "middle",
    }}
  />
);
