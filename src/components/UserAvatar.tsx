/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * The account's avatar. It shows the saved profile picture (DiceBear by
 * default) and falls back to the operator's initials when there is none or the
 * image fails to load. One component so the dock, the profile header and
 * account settings can never disagree.
 */
import React, { useEffect, useState } from "react";

/** Two-letter mark from the username, falling back to the last phone digits. */
function initialsFor(username?: string | null, phone?: string | null): string {
  const parts = String(username || "")
    .trim()
    .split(/[\s._-]+/)
    .filter(Boolean);
  if (parts.length > 0) {
    const letters = parts
      .slice(0, 2)
      .map((part) => Array.from(part)[0] || "")
      .join("")
      .toUpperCase()
      .slice(0, 2);
    if (letters) return letters;
  }
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length >= 2) return digits.slice(-2);
  return "?";
}

interface UserAvatarProps {
  username?: string | null;
  phone?: string | null;
  /** Saved profile picture. Empty or broken falls back to initials. */
  imageUrl?: string | null;
  className?: string;
  onClick?: () => void;
  title?: string;
}

export default function UserAvatar({
  username,
  phone,
  imageUrl,
  className = "w-9 h-9 text-[12px]",
  onClick,
  title
}: UserAvatarProps) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [imageUrl]);

  const initials = initialsFor(username, phone);
  const showImage = Boolean(imageUrl) && !broken;
  // No card, no border: the avatar sits directly on the app background, and
  // initials keep the primary color when there is no image.
  const shell = `${className} rounded-full shrink-0 flex items-center justify-center overflow-hidden font-display font-black uppercase leading-none tracking-tight text-[var(--theme-primary)] bg-transparent`;
  const body = showImage ? (
    <img
      src={String(imageUrl)}
      alt=""
      loading="lazy"
      decoding="async"
      className="h-full w-full object-cover"
      onError={() => setBroken(true)}
    />
  ) : (
    initials
  );

  if (!onClick) {
    return (
      <span className={shell} title={title || username || "Profile"}>
        {body}
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      title={title || username || "Profile"}
      aria-label={`Open profile${username ? ` — ${username}` : ""}`}
      className={`${shell} cursor-pointer active:scale-95 transition-transform duration-100`}
    >
      {body}
    </button>
  );
}
