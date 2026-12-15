import React, { useEffect, useRef } from "react";

interface Strand {
  idx: number;
  t: number; // 0..1 normalized index
  wing: number; // -1..1
  angle: number;
  spread: number;
  amp: number;
  freq: number;
  phase: number;
  speed: number;
  width: number;
  alpha: number;
  isHot: boolean;
  radialAngle: number;
}

interface Bokeh {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  alpha: number;
}

interface Bead {
  x: number;
  y: number;
  r: number;
  phase: number;
  speed: number;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Scroll-choreographed golden "Energy Fibres" WebGL/Canvas2D stage modeled on
 * the Ambrel Grid reference:
 *   Stage 0 (0.00 - 0.22): Hero Fan from right focal origin + left readability wall
 *   Stage 1 (0.22 - 0.45): Dolly zoom into particle wall -> sweeping drooping brush
 *   Stage 2 (0.45 - 0.66): Collimated beam pinching into a centered woven hourglass
 *   Stage 3 (0.66 - 0.84): Braided satin ribbon sweeping diagonally across stage
 *   Stage 4 (0.84 - 1.00): 360-degree radial golden iris blooming behind dashboard
 */
export const EnergyFibresCanvas: React.FC<{ intensity?: number }> = ({
  intensity = 1,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    let seed = 4219;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const STRAND_COUNT = 150;
    const strands: Strand[] = Array.from({ length: STRAND_COUNT }, (_, i) => {
      const t = i / (STRAND_COUNT - 1);
      const wing = (t - 0.5) * 2; // -1..1
      return {
        idx: i,
        t,
        wing,
        angle: wing * 0.96 + (rand() - 0.5) * 0.1,
        spread: 0.42 + Math.abs(wing) * 0.85,
        amp: 12 + rand() * 30,
        freq: 1.4 + rand() * 2.1,
        phase: rand() * Math.PI * 2,
        speed: 0.6 + rand() * 1.1,
        width: 0.65 + rand() * 1.45,
        alpha: (0.09 + (1 - Math.abs(wing)) * 0.17) * intensity,
        isHot: i % 5 === 0,
        radialAngle: t * Math.PI * 2 + (rand() - 0.5) * 0.04,
      };
    });

    const bokehs: Bokeh[] = Array.from({ length: 24 }, () => ({
      x: 0.35 + rand() * 0.65,
      y: rand(),
      r: 18 + rand() * 82,
      vx: (rand() - 0.5) * 0.0002,
      vy: (rand() - 0.5) * 0.00016,
      alpha: (0.04 + rand() * 0.09) * intensity,
    }));

    const beads: Bead[] = Array.from({ length: 110 }, () => ({
      x: 0.41 + rand() * 0.16,
      y: 0.06 + rand() * 0.88,
      r: 1 + rand() * 2.3,
      phase: rand() * Math.PI * 2,
      speed: 1.3 + rand() * 1.9,
    }));

    let smoothScroll = 0;
    let rafId = 0;

    const getScrollProgress = () => {
      const maxScroll = Math.max(
        1,
        document.documentElement.scrollHeight - window.innerHeight
      );
      return clamp01(window.scrollY / maxScroll);
    };

    const drawFrame = (timeMs: number) => {
      const t = reducedMotion ? 0 : timeMs * 0.001;
      const targetScroll = reducedMotion ? 0 : getScrollProgress();
      // Smooth exponential damping for silky scroll choreography
      smoothScroll += (targetScroll - smoothScroll) * 0.075;
      const p = smoothScroll;

      // Stage blend weights (0..1)
      const wBrush = smoothstep(0.14, 0.34, p) * (1 - smoothstep(0.42, 0.56, p));
      const wHourglass =
        smoothstep(0.38, 0.52, p) * (1 - smoothstep(0.66, 0.78, p));
      const wBraid =
        smoothstep(0.62, 0.75, p) * (1 - smoothstep(0.84, 0.94, p));
      const wIris = smoothstep(0.78, 0.94, p);
      const wHero = Math.max(0, 1 - wBrush - wHourglass - wBraid - wIris);

      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, width, height);

      // Compute dynamic focal bloom position across stages
      const focalX =
        width *
        (wHero * 1.02 +
          wBrush * 0.85 +
          wHourglass * 0.5 +
          wBraid * 0.55 +
          wIris * 0.5);
      const focalY =
        height *
        (wHero * 0.52 +
          wBrush * 0.25 +
          wHourglass * 0.5 +
          wBraid * 0.52 +
          wIris * 0.52);

      // Warm additive focal bloom
      ctx.globalCompositeOperation = "lighter";
      const bloomRadius =
        Math.max(width, height) * (0.46 + wIris * 0.22 + wHourglass * 0.08);
      const focalGrad = ctx.createRadialGradient(
        focalX,
        focalY,
        8,
        focalX,
        focalY,
        bloomRadius
      );
      focalGrad.addColorStop(0, `rgba(255, 255, 255, ${0.42 * intensity})`);
      focalGrad.addColorStop(0.22, `rgba(220, 224, 232, ${0.2 * intensity})`);
      focalGrad.addColorStop(0.55, `rgba(140, 145, 158, ${0.07 * intensity})`);
      focalGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = focalGrad;
      ctx.fillRect(0, 0, width, height);

      // Defocused gold bokeh discs
      for (const b of bokehs) {
        if (!reducedMotion) {
          b.x += b.vx;
          b.y += b.vy;
          if (b.x < 0.1 || b.x > 1.05) b.vx *= -1;
          if (b.y < 0.05 || b.y > 0.95) b.vy *= -1;
        }
        const bx = lerp(b.x * width, width * 0.5 + (b.x - 0.5) * width * 0.9, wIris);
        const by = b.y * height;
        const g = ctx.createRadialGradient(bx, by, 0, bx, by, b.r);
        g.addColorStop(0, `rgba(255, 255, 255, ${b.alpha})`);
        g.addColorStop(0.5, `rgba(212, 212, 216, ${b.alpha * 0.42})`);
        g.addColorStop(1, "rgba(113, 113, 122, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(bx, by, b.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Draw morphing golden fibre strands across all 5 scroll stages
      const SEGMENTS = 24;
      const irisRadius = Math.max(width, height) * 0.62;

      for (const s of strands) {
        ctx.beginPath();
        let startX = 0;
        let startY = 0;
        let endX = 0;
        let endY = 0;

        for (let k = 0; k <= SEGMENTS; k++) {
          const u = k / SEGMENTS; // 0 -> 1 along strand
          const wave =
            Math.sin(u * s.freq * Math.PI * 2 - t * s.speed + s.phase) * s.amp;

          // Stage 0: Hero Fan (right origin fanning left)
          const heroLen = width * (0.76 + s.spread * 0.28);
          const hx = width * 1.02 - u * heroLen;
          const hy =
            height * 0.52 +
            Math.pow(u, 1.38) * s.angle * height * 0.64 +
            wave * u;

          // Stage 1: Drooping Brush sweeping across from upper-right
          const bx = width * (1.06 - u * 1.18) + s.wing * 60 * u;
          const by =
            height * 0.12 +
            Math.pow(u, 1.65) * height * 0.78 +
            s.wing * height * 0.22 * (0.35 + u * 0.65) +
            wave * 0.8;

          // Stage 2: Woven Hourglass Pinch centered horizontally
          const gx = width * (0.04 + u * 0.92);
          const pinch = 0.08 + Math.pow(Math.abs(u - 0.5) * 2, 1.55) * 0.92;
          const twist = Math.sin((u - 0.5) * Math.PI * 1.5 + t * 0.7) * 0.55;
          const gy =
            height * 0.5 +
            (s.wing * height * 0.42 * pinch) +
            Math.sin(u * Math.PI * 3 + s.phase - t * s.speed) * 14 * pinch +
            s.wing * twist * 28;

          // Stage 3: Braided Satin Ribbon sweeping diagonally bottom-left to top-right
          const diagX = width * (-0.05 + u * 1.1);
          const diagY = height * (0.86 - u * 0.72);
          const braidOffset =
            Math.sin(u * Math.PI * 4 - t * 1.2 + s.wing * 2.2) *
            (38 + Math.abs(s.wing) * 65);
          const rx = diagX + s.wing * 24;
          const ry = diagY + braidOffset + wave * 0.35;

          // Stage 4: 360-degree Radial Golden Iris behind Dashboard
          const ang =
            s.radialAngle +
            Math.sin(t * 0.45 + s.phase) * 0.06 +
            u * 0.28 * (s.idx % 2 === 0 ? 1 : -1);
          const rDist = 42 + u * irisRadius;
          const ix = width * 0.5 + Math.cos(ang) * rDist;
          const iy = height * 0.52 + Math.sin(ang) * rDist;

          // Smooth weighted morph of all 5 stages
          const x =
            hx * wHero +
            bx * wBrush +
            gx * wHourglass +
            rx * wBraid +
            ix * wIris;
          const y =
            hy * wHero +
            by * wBrush +
            gy * wHourglass +
            ry * wBraid +
            iy * wIris;

          if (k === 0) {
            ctx.moveTo(x, y);
            startX = x;
            startY = y;
          } else {
            ctx.lineTo(x, y);
            if (k === SEGMENTS) {
              endX = x;
              endY = y;
            }
          }
        }

        const grad = ctx.createLinearGradient(startX, startY, endX, endY);
        if (wHourglass > 0.3 || wBraid > 0.3) {
          grad.addColorStop(0, `rgba(161, 161, 170, ${s.alpha * 0.45})`);
          grad.addColorStop(0.5, `rgba(255, 255, 255, ${s.alpha * 1.45})`);
          grad.addColorStop(1, `rgba(161, 161, 170, ${s.alpha * 0.45})`);
        } else {
          grad.addColorStop(0, `rgba(255, 255, 255, ${s.alpha * 1.5})`);
          grad.addColorStop(0.38, `rgba(212, 212, 216, ${s.alpha * 0.98})`);
          grad.addColorStop(0.75, `rgba(113, 113, 122, ${s.alpha * 0.42})`);
          grad.addColorStop(1, "rgba(0, 0, 0, 0)");
        }

        ctx.strokeStyle = grad;
        ctx.lineWidth = s.isHot ? s.width * 1.55 : s.width;
        ctx.stroke();
      }

      // Particle wall beads (strongest in Hero & Brush dolly, expanding outward in Iris)
      for (const pBead of beads) {
        const pulse = 0.4 + 0.6 * Math.sin(t * pBead.speed + pBead.phase);
        const expand = 1 + wBrush * 0.45 + wIris * 0.7;
        const px =
          width * 0.5 +
          (pBead.x - 0.5) * width * expand +
          Math.sin(t * 0.5 + pBead.phase) * 12;
        const py = pBead.y * height;
        ctx.fillStyle = `rgba(255, 255, 255, ${0.32 * pulse * intensity})`;
        ctx.beginPath();
        ctx.arc(px, py, pBead.r * (1 + wBrush * 0.4), 0, Math.PI * 2);
        ctx.fill();
      }

      // Dynamic readability mask: protects left Hero copy at top, softens on scroll
      ctx.globalCompositeOperation = "source-over";
      const heroMaskAlpha = 0.84 * wHero + 0.35 * (1 - wHero);
      const leftMask = ctx.createLinearGradient(0, 0, width * 0.6, 0);
      leftMask.addColorStop(0, `rgba(0, 0, 0, ${heroMaskAlpha})`);
      leftMask.addColorStop(0.55, `rgba(0, 0, 0, ${heroMaskAlpha * 0.58})`);
      leftMask.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = leftMask;
      ctx.fillRect(0, 0, width * 0.6, height);

      if (!reducedMotion) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    rafId = requestAnimationFrame(drawFrame);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
    };
  }, [intensity]);

  return <canvas ref={canvasRef} className="fibres-canvas" aria-hidden="true" />;
};
