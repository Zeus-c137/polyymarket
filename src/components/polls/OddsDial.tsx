/**
 * Split odds dial. The ring is YES (blue) against NO (red); the centre shows
 * the higher share and its side. Free polls use vote share; staked polls use
 * pool share. A void poll is deliberately neutral.
 */
import React from "react";

export default function OddsDial({
  yesPct,
  noPct,
  size = 96,
  status,
  compact = false
}: {
  yesPct: number;
  noPct: number;
  size?: number;
  status?: string;
  compact?: boolean;
}) {
  const total = Math.max(1, yesPct + noPct);
  const yes = Math.max(0, Math.min(100, (yesPct / total) * 100));
  const no = 100 - yes;
  const yesSide = yes >= no;
  const leading = Math.max(yes, no);
  const isVoid = status === "void";
  const isSettled = status === "settled";
  const yesColor = isVoid ? "var(--theme-text-muted)" : "var(--theme-yes-fill)";
  const noColor = isVoid ? "var(--theme-text-muted)" : "var(--theme-no-fill)";
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const yesLength = circumference * (yes / 100);
  const noLength = circumference * (no / 100);

  return (
    <div
      className="relative grid shrink-0 place-items-center"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`Yes ${Math.round(yes)}%, No ${Math.round(no)}%`}
    >
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r={radius} fill="none" stroke="var(--theme-card-border)" strokeWidth="11" />
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          stroke={yesColor}
          strokeWidth="11"
          strokeDasharray={`${yesLength} ${circumference}`}
        />
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          stroke={noColor}
          strokeWidth="11"
          strokeDasharray={`${noLength} ${circumference}`}
          strokeDashoffset={-yesLength}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          <div
            className="font-grotesk font-black leading-none tabular-nums"
            style={{
              fontSize: compact ? 11 : size * 0.21,
              color: isVoid ? "var(--theme-text-muted)" : yesSide ? "var(--theme-yes)" : "var(--theme-no)"
            }}
          >
            {Math.round(leading)}%
          </div>
          <div
            className="mt-0.5 font-black uppercase tracking-wider text-[var(--theme-text-muted)]"
            style={{ fontSize: compact ? 6.5 : size * 0.105 }}
          >
            {isVoid ? "Voided" : isSettled ? "Final" : yesSide ? "Yes" : "No"}
          </div>
        </div>
      </div>
    </div>
  );
}
