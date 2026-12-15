import React from "react";

interface QuasarLogoProps {
  size?: number;
}

/**
 * Geometric Quasar singularity & tilted orbital ring emblem in crisp monochrome.
 */
export const QuasarLogo: React.FC<QuasarLogoProps> = ({ size = 28 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 36 36"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    className="quasar-emblem"
  >
    {/* Outer quantum halo */}
    <circle
      cx="18"
      cy="18"
      r="13.5"
      stroke="white"
      strokeOpacity="0.22"
      strokeWidth="1"
      strokeDasharray="2.5 3.5"
    />
    {/* Tilted relativistic accretion ring */}
    <ellipse
      cx="18"
      cy="18"
      rx="15"
      ry="5.5"
      transform="rotate(-32 18 18)"
      stroke="url(#q-ring)"
      strokeWidth="1.5"
    />
    {/* Inner core ring */}
    <circle cx="18" cy="18" r="4.2" fill="white" fillOpacity="0.16" />
    {/* 4-point quasar star / polar jets */}
    <path
      d="M18 5.5L19.6 16.4L30.5 18L19.6 19.6L18 30.5L16.4 19.6L5.5 18L16.4 16.4L18 5.5Z"
      fill="white"
    />
    <defs>
      <linearGradient id="q-ring" x1="3" y1="18" x2="33" y2="18" gradientUnits="userSpaceOnUse">
        <stop stopColor="white" stopOpacity="0.18" />
        <stop offset="0.5" stopColor="white" stopOpacity="0.95" />
        <stop offset="1" stopColor="white" stopOpacity="0.22" />
      </linearGradient>
    </defs>
  </svg>
);
