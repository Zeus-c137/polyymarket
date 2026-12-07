/**
 * Poll artwork as a small avatar. The backend image is the source of truth;
 * a monogram keeps the row intact when an older poll has no image.
 */
import React, { useState } from "react";

function monogram(question: string): string {
  const words = String(question || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

export default function PollAvatar({
  image,
  question,
  size = "2.75rem"
}: {
  image?: string;
  question: string;
  size?: string;
}) {
  const [failed, setFailed] = useState(false);
  const showImage = Boolean(image) && !failed;

  return (
    <div
      aria-hidden
      className="grid shrink-0 place-items-center overflow-hidden rounded-[14px] border border-[var(--theme-card-border)] bg-[var(--theme-primary)]/10 font-display text-[11px] font-black text-[var(--theme-primary)]"
      style={{ width: size, height: size, fontSize: `calc(${size} * 0.3)` }}
    >
      {showImage ? (
        <img src={image} alt="" className="h-full w-full object-cover" onError={() => setFailed(true)} />
      ) : (
        monogram(question)
      )}
    </div>
  );
}
