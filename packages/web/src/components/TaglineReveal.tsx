import React, { useEffect, useRef, useState } from "react";

interface TaglineRevealProps {
  text: string;
}

/**
 * Word-by-word scroll reveal section: words illuminate sequentially as the
 * section enters the viewport, honoring prefers-reduced-motion.
 */
export const TaglineReveal: React.FC<TaglineRevealProps> = ({ text }) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const [revealedCount, setRevealedCount] = useState(0);
  const words = text.split(" ");

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setRevealedCount(words.length);
      return;
    }

    let timer: number | null = null;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          let i = 0;
          timer = window.setInterval(() => {
            i += 1;
            setRevealedCount(i);
            if (i >= words.length && timer !== null) {
              clearInterval(timer);
            }
          }, 55);
          observer.disconnect();
        }
      },
      { threshold: 0.35 }
    );

    observer.observe(el);
    return () => {
      observer.disconnect();
      if (timer !== null) clearInterval(timer);
    };
  }, [words.length]);

  return (
    <section className="tagline-section" ref={ref}>
      <div className="container">
        <div className="eyebrow">
          <span className="eyebrow-ring" />
          Why Quasar Exists
        </div>
        <p className="tagline-text">
          {words.map((word, idx) => (
            <span
              key={`${word}-${idx}`}
              className={`tagline-word ${idx < revealedCount ? "visible" : ""}`}
            >
              {word}
            </span>
          ))}
        </p>
      </div>
    </section>
  );
};
