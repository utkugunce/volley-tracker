import React from "react";

/** Defne çelengi içinde voleybol topu taşıyan kupa; yalnızca süsleme, tema renklerini kullanır. */
export function ChampionsEmblem({ className }: { className?: string }) {
  const leaves = Array.from({ length: 9 }, (_, i) => {
    const angle = 118 + i * 15.5;
    const rad = (angle * Math.PI) / 180;
    return {
      x: Math.round((120 + 92 * Math.cos(rad)) * 10) / 10,
      y: Math.round((104 + 92 * Math.sin(rad)) * 10) / 10,
      rotate: angle + 90,
    };
  });

  return (
    <svg viewBox="0 0 240 208" className={className} aria-hidden="true" focusable="false">
      <g fill="currentColor">
        {[false, true].map((mirrored) => (
          <g key={String(mirrored)} transform={mirrored ? "matrix(-1 0 0 1 240 0)" : undefined}>
            {leaves.map((leaf, i) => (
              <g key={i} transform={`translate(${leaf.x} ${leaf.y}) rotate(${leaf.rotate})`} opacity={0.3 + i * 0.05}>
                <ellipse cx="-7" cy="-6" rx="10" ry="4" transform="rotate(34 -7 -6)" />
                <ellipse cx="-7" cy="6" rx="10" ry="4" transform="rotate(-34 -7 6)" />
              </g>
            ))}
          </g>
        ))}

        {/* Kupa */}
        <path d="M82 82h76c0 34-15 56-31 62v18h16v10H97v-10h16v-18c-16-6-31-28-31-62z" />
        <rect x="86" y="175" width="68" height="14" rx="3" />
      </g>
      <g fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round">
        <path d="M84 90H66c0 20 11 31 27 32M156 90h18c0 20-11 31-27 32" />
      </g>

      {/* Top */}
      <g fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round">
        <circle cx="120" cy="46" r="27" />
        <path d="M120 46c-2-13 4-22 13-25M120 46c12 4 18 13 17 24M120 46c-9 9-19 11-27 6" />
        <path d="M107 24c-2 12 3 19 13 22M146 41c-9-5-18-3-26 5M108 70c2-12 6-19 12-24" opacity="0.6" />
      </g>
    </svg>
  );
}
