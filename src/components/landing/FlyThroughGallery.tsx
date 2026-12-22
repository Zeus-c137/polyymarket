/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Fly-through gallery: portrait poll artwork drifting toward the camera in a
 * CSS-3D world. Everything that moves is written straight to the DOM inside one
 * requestAnimationFrame loop - React only renders the fixed structure once.
 */

import { useEffect, useRef, type CSSProperties } from "react";
import { optimizedImageUrl } from "../../utils/imageUtils";

export interface FlyThroughGalleryItem {
  image: string;
  category: string;
  /** Poll question, shown on the frame when it is opened. */
  question?: string;
  /** Poll status; open polls get a countdown. */
  status?: string;
  /** ISO close time for open polls. */
  closesAt?: string | null;
  /** Share of the poll backing YES, 0-100. Defaults to 50. */
  yesPct?: number;
  /** Share backing NO, 0-100. Derived from yesPct when omitted. */
  noPct?: number;
  /** Side names as configured on the poll (fall back to Yes / No). */
  yesLabel?: string;
  noLabel?: string;
  /** Side colors as configured on the poll. */
  yesColor?: string;
  noColor?: string;
  /** Total money (staked) or votes (free) behind the poll. */
  volume?: number;
  /** Unit for volume, e.g. "UGX" or "votes". */
  volumeUnit?: string;
}

export interface FlyThroughGalleryProps {
  /** Poll artwork + category. Frames cycle through this list. */
  items: FlyThroughGalleryItem[];
  className?: string;
  /** How many portrait frames exist in the world at once. */
  frameCount?: number;
  /** Camera field of view, in px. Smaller is more dramatic. */
  perspective?: number;
  /** How far ahead the world starts, in px. */
  worldDepth?: number;
  /** Travel speed at gear 1, in px per second. */
  baseSpeed?: number;
  /** Highest wheel gear (the meter has this many bars). */
  maxGear?: number;
  /** Signed gear on mount: positive flies forward, negative reverses. */
  initialGear?: number;
  /** How far the world tilts toward the pointer, in degrees. */
  pointerTilt?: number;
  /** Top-left label. Pass null to leave that corner to the host page. */
  kicker?: string | null;
  /** Show the speed-gear bar meter in the top-right corner. */
  showMeter?: boolean;
  /** Width requested from the image CDN. */
  imageWidth?: number;
  ariaLabel?: string;
  /** Take the wheel from the page. Off by default so scrolling still works. */
  captureWheel?: boolean;
}

const FTG_CSS = `
.ftg-root {
  --ftg-mono: "Geist Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  container-type: size;
  color: var(--theme-text);
  background:
    radial-gradient(120% 80% at 50% 0%, color-mix(in srgb, var(--theme-primary) 12%, transparent), transparent 60%),
    linear-gradient(180deg,
      color-mix(in srgb, var(--theme-card-bg) 55%, var(--theme-bg)) 0%,
      var(--theme-bg) 52%,
      color-mix(in srgb, var(--theme-primary) 16%, var(--theme-bg)) 100%);
  -webkit-tap-highlight-color: transparent;
  user-select: none;
  touch-action: pan-y;
  overscroll-behavior: contain;
}
/* Dark theme: near-black blue, almost AMOLED, so the artwork carries the color. */
.dark .ftg-root {
  background:
    radial-gradient(120% 80% at 50% 0%, color-mix(in srgb, var(--theme-primary) 7%, transparent), transparent 55%),
    linear-gradient(180deg, #02040a 0%, #04070f 55%, #030510 100%);
}
.ftg-stage {
  position: absolute;
  inset: 0;
  overflow: hidden;
  perspective: var(--ftg-perspective, 700px);
  perspective-origin: 50% 48%;
}
.ftg-world {
  position: absolute;
  inset: 0;
  transform-style: preserve-3d;
  will-change: transform;
}
.ftg-frame {
  /* Container units resolve here: .ftg-root is the size container, and this
     element is its child. A custom property declared on the container itself
     would resolve against the viewport instead. */
  --ftg-fw: clamp(64px, 30cqw, 260px);
  position: absolute;
  left: 50%;
  top: 50%;
  display: flex;
  flex-direction: column;
  width: var(--ftg-fw);
  height: calc(var(--ftg-fw) * 4 / 3);
  margin-left: calc(var(--ftg-fw) / -2);
  margin-top: calc(var(--ftg-fw) * -2 / 3);
  border-radius: clamp(6px, 1.4cqw, 14px);
  overflow: hidden;
  background: transparent;
  border: 1px solid color-mix(in srgb, var(--theme-card-border) 80%, transparent);
  box-shadow: 0 clamp(6px, 1.6cqw, 18px) clamp(14px, 3cqw, 40px) rgba(2, 6, 23, 0.28);
  will-change: transform, opacity;
  backface-visibility: hidden;
}
.ftg-frame img {
  display: block;
  flex: 1 1 auto;
  min-height: 0;
  width: 100%;
  object-fit: cover;
  pointer-events: none;
  transition: filter 160ms ease;
}
/* The poll's Yes/No split, welded to the bottom edge of the artwork. */
.ftg-bar {
  position: relative;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: clamp(13px, 3.1cqw, 20px);
  padding: 0 clamp(3px, 0.8cqw, 6px);
  overflow: hidden;
  font-family: var(--ftg-mono);
  font-size: clamp(7px, 1.7cqw, 10px);
  font-weight: 700;
  line-height: 1;
  letter-spacing: 0.02em;
  color: #fff;
}
.ftg-bar-fill {
  position: absolute;
  top: 0;
  bottom: 0;
}
.ftg-bar-yes {
  left: 0;
  width: var(--ftg-yes, 50%);
  background: var(--theme-yes-fill);
}
.ftg-bar-no {
  left: var(--ftg-yes, 50%);
  right: 0;
  background: var(--theme-no-fill);
}
/* Percentages sit under the strip, on the frame's own theme-aware surface. */
.ftg-split {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: clamp(11px, 2.6cqw, 16px);
  padding: 0 clamp(3px, 0.8cqw, 6px);
  background: transparent;
  font-family: var(--ftg-mono);
  font-size: clamp(7px, 1.7cqw, 10px);
  font-weight: 700;
  line-height: 1;
  letter-spacing: 0.02em;
}
.ftg-bar-pct-yes { color: var(--theme-yes); }
.ftg-bar-pct-no { color: var(--theme-no); }
.ftg-frame {
  cursor: pointer;
}
/* ftg-hover is set from the pointer position in screen space: a frame inside a
   preserve-3d world is not reachable by the browser's hit test, so :hover alone
   never matches there. */
.ftg-frame:hover,
.ftg-frame.ftg-hover {
  box-shadow:
    0 0 clamp(10px, 3cqw, 28px) color-mix(in srgb, var(--theme-primary) 45%, transparent),
    0 clamp(6px, 1.6cqw, 18px) clamp(14px, 3cqw, 40px) rgba(2, 6, 23, 0.28);
}
.ftg-frame:hover img,
.ftg-frame.ftg-hover img {
  filter: brightness(1.12);
}
/* Smart select: an inner keyline plus viewfinder corners, so a hovered frame
   reads as something you can open. */
.ftg-frame::before,
.ftg-frame::after {
  content: "";
  position: absolute;
  z-index: 2;
  pointer-events: none;
  border-radius: inherit;
  opacity: 0;
  transition: opacity 180ms ease;
}
.ftg-frame::before {
  inset: 0;
  border: 1.5px solid var(--theme-primary);
  box-shadow:
    inset 0 0 clamp(8px, 2cqw, 20px) color-mix(in srgb, var(--theme-primary) 20%, transparent),
    0 0 clamp(6px, 1.6cqw, 16px) color-mix(in srgb, var(--theme-primary) 35%, transparent);
}
.ftg-frame::after {
  --ftg-corner: clamp(8px, 2.2cqw, 16px);
  --ftg-corner-line: 2px;
  inset: clamp(3px, 0.8cqw, 6px);
  background:
    linear-gradient(var(--theme-primary), var(--theme-primary)) left top / var(--ftg-corner) var(--ftg-corner-line),
    linear-gradient(var(--theme-primary), var(--theme-primary)) left top / var(--ftg-corner-line) var(--ftg-corner),
    linear-gradient(var(--theme-primary), var(--theme-primary)) right top / var(--ftg-corner) var(--ftg-corner-line),
    linear-gradient(var(--theme-primary), var(--theme-primary)) right top / var(--ftg-corner-line) var(--ftg-corner),
    linear-gradient(var(--theme-primary), var(--theme-primary)) left bottom / var(--ftg-corner) var(--ftg-corner-line),
    linear-gradient(var(--theme-primary), var(--theme-primary)) left bottom / var(--ftg-corner-line) var(--ftg-corner),
    linear-gradient(var(--theme-primary), var(--theme-primary)) right bottom / var(--ftg-corner) var(--ftg-corner-line),
    linear-gradient(var(--theme-primary), var(--theme-primary)) right bottom / var(--ftg-corner-line) var(--ftg-corner);
  background-repeat: no-repeat;
}
.ftg-frame:hover::before,
.ftg-frame.ftg-hover::before,
.ftg-frame:hover::after,
.ftg-frame.ftg-hover::after {
  opacity: 1;
}
.ftg-frame:focus-visible {
  outline: 2px solid var(--theme-primary);
  outline-offset: 2px;
}
.ftg-focused .ftg-frame {
  cursor: default;
}
.ftg-frame.ftg-active,
.ftg-frame.ftg-active:hover {
  box-shadow:
    0 0 0 2px var(--theme-primary),
    0 clamp(6px, 1.6cqw, 18px) clamp(14px, 3cqw, 40px) rgba(2, 6, 23, 0.28);
}
/* The opened frame drops its own split strip: the info panel speaks for it. */
.ftg-bar,
.ftg-split {
  transition: opacity 160ms ease;
}
.ftg-frame.ftg-active .ftg-bar,
.ftg-frame.ftg-active .ftg-split {
  opacity: 0;
}
.ftg-focused .ftg-caption {
  opacity: 0;
}
/* Poll details for the opened frame. Desktop: a rail beside the artwork,
   tied to it by a leader line. Narrow containers: a bottom sheet. */
.ftg-info {
  --ftg-gap: clamp(16px, 3cqw, 30px);
  position: absolute;
  z-index: 2;
  top: 50%;
  /* The opened frame is centred at z=0, so its right edge is half a frame
     (clamp(32px, 15cqw, 130px)) right of centre; the panel starts after the
     connector gap. */
  left: calc(50% + clamp(32px, 15cqw, 130px) + var(--ftg-gap));
  right: auto;
  width: clamp(180px, 26cqw, 280px);
  padding: 0 0 0 clamp(10px, 2.2cqw, 16px);
  border-left: 1px solid color-mix(in srgb, var(--theme-primary) 38%, transparent);
  color: var(--theme-text);
  opacity: 0;
  pointer-events: none;
  transform: translateY(-50%) translateX(14px);
  transition:
    opacity 220ms ease,
    transform 320ms cubic-bezier(0.23, 1, 0.32, 1);
}
/* Leader line + dot: the panel is annotation on the artwork, not a card. */
.ftg-info::before {
  content: "";
  position: absolute;
  top: clamp(6px, 1.3cqw, 9px);
  right: 100%;
  width: var(--ftg-gap);
  height: 1px;
  background: linear-gradient(90deg, transparent, var(--theme-primary));
}
.ftg-info::after {
  content: "";
  position: absolute;
  top: clamp(3.5px, 1.05cqw, 6.5px);
  right: calc(100% + var(--ftg-gap) - 3px);
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: var(--theme-primary);
  box-shadow: 0 0 10px color-mix(in srgb, var(--theme-primary) 70%, transparent);
}
.ftg-stacked .ftg-info {
  opacity: 1;
  pointer-events: auto;
  transform: translateY(-50%) translateX(0);
}
.ftg-info-close {
  position: absolute;
  top: calc(clamp(28px, 6cqw, 36px) * -1);
  right: 0;
  display: grid;
  place-items: center;
  width: clamp(26px, 5.4cqw, 32px);
  height: clamp(26px, 5.4cqw, 32px);
  padding: 0;
  border: 1px solid var(--theme-card-border);
  border-radius: 999px;
  background: color-mix(in srgb, var(--theme-bg) 72%, transparent);
  color: var(--theme-text);
  backdrop-filter: blur(8px);
  cursor: pointer;
}
.ftg-info-close svg {
  width: 58%;
  height: 58%;
}
.ftg-info-cat {
  display: block;
  padding-right: clamp(26px, 6cqw, 34px);
  font-family: var(--ftg-mono);
  font-size: clamp(8px, 1.8cqw, 10px);
  font-weight: 600;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--theme-primary);
}
.ftg-info-q {
  display: -webkit-box;
  margin: clamp(6px, 1.4cqw, 10px) 0 0;
  overflow: hidden;
  font-size: clamp(13px, 2.6cqw, 17px);
  font-weight: 600;
  line-height: 1.3;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
}
.ftg-info-split {
  display: flex;
  flex-wrap: wrap;
  gap: clamp(5px, 1.2cqw, 8px);
  margin-top: clamp(8px, 1.8cqw, 14px);
}
.ftg-info-yes,
.ftg-info-no {
  display: inline-flex;
  align-items: center;
  padding: clamp(3px, 0.8cqw, 5px) clamp(7px, 1.6cqw, 10px);
  border-radius: 999px;
  font-family: var(--ftg-mono);
  font-size: clamp(9px, 2cqw, 12px);
  font-weight: 700;
  letter-spacing: 0.02em;
}
.ftg-info-vol {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  margin-top: clamp(6px, 1.4cqw, 10px);
  padding-top: clamp(6px, 1.4cqw, 10px);
  border-top: 1px solid var(--theme-card-border);
  font-family: var(--ftg-mono);
  font-size: clamp(9px, 1.9cqw, 11px);
}
.ftg-info-vol-label {
  letter-spacing: 0.14em;
  text-transform: uppercase;
  opacity: 0.55;
}
.ftg-info-vol-value { font-weight: 700; }
@container (max-width: 600px) {
  /* Narrow screens: a bigger frame so the artwork is the hero, not a thumbnail. */
  .ftg-frame {
    --ftg-fw: clamp(96px, 52cqw, 230px);
  }
  .ftg-info {
    top: auto;
    right: 0;
    bottom: 0;
    left: 0;
    width: auto;
    padding: 0 clamp(16px, 5cqw, 24px) calc(16px + env(safe-area-inset-bottom));
    border-left: 0;
    transform: translateY(16px);
  }
  .ftg-info::before,
  .ftg-info::after {
    display: none;
  }
  .ftg-info-close {
    right: clamp(16px, 5cqw, 24px);
    top: calc(clamp(26px, 5.4cqw, 32px) * -1 - 8px);
  }
  .ftg-stacked .ftg-info {
    transform: translateY(0);
  }
}

.ftg-vignette {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: radial-gradient(125% 95% at 50% 45%, transparent 42%, color-mix(in srgb, var(--theme-bg) 85%, transparent) 100%);
}
.ftg-hud {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: clamp(10px, 3cqw, 22px);
  pointer-events: none;
}
.ftg-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: clamp(6px, 2cqw, 14px);
}
.ftg-kicker {
  font-family: var(--ftg-mono);
  font-size: clamp(8px, 1.8cqw, 11px);
  letter-spacing: 0.18em;
  text-transform: uppercase;
  opacity: 0.5;
  white-space: nowrap;
}
.ftg-meter {
  display: flex;
  align-items: flex-end;
  gap: clamp(2px, 0.6cqw, 4px);
  height: clamp(10px, 2.8cqw, 16px);
  padding: clamp(4px, 1cqw, 7px) clamp(5px, 1.2cqw, 9px);
  border-radius: 999px;
  background: color-mix(in srgb, var(--theme-card-bg) 80%, transparent);
  border: 1px solid color-mix(in srgb, var(--theme-card-border) 70%, transparent);
  backdrop-filter: blur(6px);
}
.ftg-meter i {
  display: block;
  width: clamp(3px, 0.8cqw, 5px);
  height: 38%;
  border-radius: 2px;
  background: color-mix(in srgb, var(--theme-text) 20%, transparent);
  transition: height 160ms ease, background-color 160ms ease;
}
.ftg-meter i:nth-child(2) { height: 52%; }
.ftg-meter i:nth-child(3) { height: 66%; }
.ftg-meter i:nth-child(4) { height: 82%; }
.ftg-meter i:nth-child(5) { height: 100%; }
.ftg-meter i.ftg-on {
  height: 100%;
  background: var(--theme-primary);
}
.ftg-caption {
  position: absolute;
  top: 20%;
  left: 50%;
  max-width: 88%;
  transform: translateX(-50%);
  pointer-events: none;
  text-align: center;
  transition: opacity 200ms ease;
}
.ftg-caption-text {
  font-family: var(--ftg-mono);
  font-size: clamp(11px, 2.8cqw, 17px);
  font-weight: 600;
  letter-spacing: 0.22em;
  text-transform: uppercase;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  text-shadow: 0 1px 14px color-mix(in srgb, var(--theme-bg) 80%, transparent);
}
@media (prefers-reduced-motion: reduce) {
  .ftg-meter i { transition: none; }
}
`;

const GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&/<>+";

function clamp01(v: number) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function scramble(text: string, progress: number) {
  let out = "";
  const reveal = progress * text.length;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    out += ch === " " || i < reveal ? ch : GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
  }
  return out;
}

/** Short "2d 4h" / "3h 12m" / "9m" form for an open poll's close time. */
function countdownText(closesAt: string | null): string {
  if (!closesAt) return "";
  const ms = Date.parse(closesAt) - Date.now();
  if (!Number.isFinite(ms)) return "";
  if (ms <= 0) return "Closed";
  const minutes = Math.floor(ms / 60000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  return days > 0 ? `${days}d ${hours}h` : hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;
}

interface Frame {
  el: HTMLDivElement;
  img: HTMLImageElement;
  yesLabel: HTMLSpanElement | null;
  noLabel: HTMLSpanElement | null;
  x: number;
  y: number;
  z: number;
  roll: number;
  opacity: number;
  imageIndex: number;
  saved: { x: number; y: number; z: number; roll: number; opacity: number } | null;
  /** Last values written to the DOM, so unchanged frames cost nothing. */
  lastOpacity: string;
  lastTransform: string;
}

export default function FlyThroughGallery({
  items,
  className,
  frameCount = 22,
  perspective = 700,
  worldDepth = 4200,
  // Gear 1 is a calm drift; each gear step multiplies the speed (see
  // speedForGear), so the low gears stay gentle and the top gears really move.
  baseSpeed = 18,
  maxGear = 6,
  initialGear = 2,
  pointerTilt = 6,
  kicker = "Live market",
  showMeter = true,
  imageWidth = 400,
  ariaLabel = "Poll images drifting past the camera",
  captureWheel = false
}: FlyThroughGalleryProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<HTMLDivElement | null>(null);
  const captionRef = useRef<HTMLSpanElement | null>(null);
  const frameEls = useRef<Array<HTMLDivElement | null>>([]);
  const imgEls = useRef<Array<HTMLImageElement | null>>([]);
  const meterEls = useRef<Array<HTMLElement | null>>([]);
  const infoCloseRef = useRef<HTMLButtonElement | null>(null);
  const infoCategoryRef = useRef<HTMLSpanElement | null>(null);
  const infoQuestionRef = useRef<HTMLParagraphElement | null>(null);
  const infoYesRef = useRef<HTMLSpanElement | null>(null);
  const infoNoRef = useRef<HTMLSpanElement | null>(null);
  const infoVolumeRef = useRef<HTMLSpanElement | null>(null);
  const infoCountdownRowRef = useRef<HTMLDivElement | null>(null);
  const infoCountdownRef = useRef<HTMLSpanElement | null>(null);

  // The loop reads the latest content without restarting when it changes.
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const imageWidthRef = useRef(imageWidth);
  imageWidthRef.current = imageWidth;

  // Warm the browser cache once per content set; frames then swap src without
  // a network wait. Only the head of the list is warmed: the rest loads as the
  // frames cycle, which keeps a 100-image gallery from fetching everything.
  useEffect(() => {
    for (const item of items.slice(0, 40)) {
      const src = optimizedImageUrl(item.image, imageWidth);
      if (!src) continue;
      const img = new Image();
      img.decoding = "async";
      img.src = src;
    }
  }, [items, imageWidth]);

  useEffect(() => {
    const root = rootRef.current;
    const world = worldRef.current;
    const caption = captionRef.current;
    if (!root || !world) return;
    // The details panel is only interactive while a frame is open; inert keeps
    // its close button out of the tab order the rest of the time.
    const infoEl = infoCloseRef.current?.closest<HTMLElement>(".ftg-info") ?? null;

    const reducedQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reduced = reducedQuery.matches;
    let gear = Math.min(Math.max(initialGear, -maxGear), maxGear);
    if (reduced) gear = 0;

    let width = root.clientWidth || 600;
    let height = root.clientHeight || 420;

    // Even placement: golden-ratio sequences spread successive frames over the
    // screen instead of letting uniform randomness clump them. Depth is
    // stratified below, so frames are evenly spaced in z from the start and
    // keep that spacing forever (they all move at one speed and recycle from
    // the near plane to the far one).
    const GOLDEN_X = 0.618033988749895;
    const GOLDEN_Y = 0.7548776662466927;
    const GOLDEN_ROLL = 0.3183098861837907;
    const fract = (v: number) => v - Math.floor(v);
    let placementSlot = 0;
    const placeFrame = (frame: Frame) => {
      const k = placementSlot++;
      frame.x = (fract(k * GOLDEN_X) * 1.9 - 0.95) * width;
      frame.y = (fract(k * GOLDEN_Y) * 1.3 - 0.65) * height;
      frame.roll = (fract(k * GOLDEN_ROLL) - 0.5) * 12;
    };

    let nextImage = 0;
    const frames: Frame[] = [];
    for (let i = 0; i < frameCount; i++) {
      const el = frameEls.current[i];
      const img = imgEls.current[i];
      if (!el || !img) continue;
      const frame: Frame = {
        el,
        img,
        yesLabel: el.querySelector<HTMLSpanElement>(".ftg-bar-pct-yes"),
        noLabel: el.querySelector<HTMLSpanElement>(".ftg-bar-pct-no"),
        x: 0,
        y: 0,
        // One strat slot per frame with a small jitter: the gaps stay between
        // 0.7 and 1.3 slots, so the field never reads as a clump plus a void.
        z: -(((i + 0.35 + Math.random() * 0.3) / frameCount) * worldDepth),
        roll: 0,
        opacity: 0,
        imageIndex: -1,
        saved: null,
        lastOpacity: "",
        lastTransform: ""
      };
      placeFrame(frame);
      frames.push(frame);
    }

    const itemFor = (index: number) => {
      const list = itemsRef.current;
      if (!list.length) return null;
      return list[((index % list.length) + list.length) % list.length];
    };

    const srcFor = (index: number) => {
      const item = itemFor(index);
      return item ? optimizedImageUrl(item.image, imageWidthRef.current) : "";
    };

    // Paint the frame's Yes/No strip from the item it now shows.
    const paintSplit = (frame: Frame) => {
      const item = itemFor(frame.imageIndex);
      if (!item) return;
      const raw = Number(item.yesPct);
      const yes = Number.isFinite(raw) ? Math.max(0, Math.min(100, Math.round(raw))) : 50;
      frame.el.style.setProperty("--ftg-yes", `${yes}%`);
      if (frame.yesLabel) frame.yesLabel.textContent = `${yes}%`;
      if (frame.noLabel) frame.noLabel.textContent = `${100 - yes}%`;
      frame.el.setAttribute("aria-label", `Open ${item.category} poll`);
    };

    // Dead artwork URLs (hotlink blocks, expired CDN assets) are remembered
    // and skipped, so a broken poll image never holds a frame hostage.
    const badSources = new Set<string>();
    const assignImage = (frame: Frame) => {
      const list = itemsRef.current;
      if (!list.length) return;
      const current = frame.img.getAttribute("src");
      for (let attempt = 0; attempt < list.length; attempt++) {
        const index = nextImage++;
        const src = srcFor(index);
        if (!src) return;
        if (badSources.has(src)) continue;
        // Never show the same artwork twice in a row on one frame: with a
        // short list the modulo would otherwise repeat it at every recycle.
        if (src === current && list.length > 1) continue;
        // imageIndex is committed together with the src it names, so the info
        // panel can never describe a different image than the frame shows.
        frame.imageIndex = index;
        if (src !== current) frame.img.src = src;
        frame.img.style.visibility = "";
        paintSplit(frame);
        return;
      }
      // Nothing better than what is already on screen: keep it, don't blank.
      if (current && !badSources.has(current)) {
        frame.img.style.visibility = "";
        return;
      }
      frame.img.removeAttribute("src");
      frame.img.style.visibility = "hidden";
    };

    const imageErrorHandlers = frames.map((frame) => {
      const handler = () => {
        const src = frame.img.getAttribute("src");
        if (src) badSources.add(src);
        assignImage(frame);
      };
      frame.img.addEventListener("error", handler);
      return { img: frame.img, handler };
    });

    for (const frame of frames) assignImage(frame);

    const gearBars = meterEls.current;
    const paintMeter = () => {
      for (let i = 0; i < gearBars.length; i++) {
        gearBars[i]?.classList.toggle("ftg-on", i < Math.abs(gear));
      }
    };
    paintMeter();

    // Pointer look-around target, smoothed inside the loop. Moving the mouse
    // also parks the world so a frame is easy to aim at; it resumes on rest.
    let targetRotX = 0;
    let targetRotY = 0;
    let rotX = 0;
    let rotY = 0;
    let lastPointerMove = -Infinity;
    const POINTER_REST_MS = 450;

    // Speed is a signed gear: gear 1 is a calm drift and every step multiplies
    // it, so the low gears stay gentle while the high gears cover ground fast.
    const speedForGear = (g: number) => {
      const abs = Math.abs(g);
      if (abs < 0.01) return 0;
      return Math.sign(g) * baseSpeed * Math.pow(1.8, abs - 1);
    };
    const clampGear = (g: number) => Math.min(Math.max(g, -maxGear), maxGear);

    type Phase = "idle" | "stacking" | "stacked" | "unstacking";
    let phase: Phase = "idle";
    let focused: Frame | null = null;
    let focusedItem: FlyThroughGalleryItem | null = null;
    let hovered: Frame | null = null;

    // Frames live inside a preserve-3d world, and the browser's hit test does
    // not reach 3D-transformed elements there (elementFromPoint returns the
    // world div), so real mouse/touch input would never land on a frame and
    // :hover would never match. Pick the frame from its projected screen rect
    // instead: the nearest (largest z) frame containing the point wins.
    const pickFrame = (clientX: number, clientY: number): Frame | null => {
      const rect = root.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      let best: Frame | null = null;
      for (const frame of frames) {
        if (frame.opacity < 0.15) continue;
        const r = frame.el.getBoundingClientRect();
        const left = r.left - rect.left;
        const top = r.top - rect.top;
        if (x < left || x > left + r.width || y < top || y > top + r.height) continue;
        if (!best || frame.z > best.z) best = frame;
      }
      return best;
    };

    const setHover = (frame: Frame | null) => {
      if (frame === hovered) return;
      hovered?.el.classList.remove("ftg-hover");
      hovered = frame;
      frame?.el.classList.add("ftg-hover");
      root.style.cursor = frame ? "pointer" : "";
    };

    let lastPointerX = Number.NaN;
    let lastPointerY = Number.NaN;
    let touchY: number | null = null;
    const onPointerMove = (event: PointerEvent) => {
      const rect = root.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      if (event.pointerType === "touch") {
        // Touch has no hover and no wheel: a vertical drag is the throttle.
        if (touchY !== null) {
          const dy = touchY - event.clientY;
          touchY = event.clientY;
          if (Math.abs(dy) > 0.5) {
            gear = clampGear(gear + dy * 0.12);
            paintMeter();
          }
        }
        setHover(null);
        return;
      }
      // Scrolling can re-dispatch pointermove at unchanged coordinates; that is
      // not the pointer moving, so it must not steer the world or park the flow.
      if (event.clientX === lastPointerX && event.clientY === lastPointerY) return;
      lastPointerX = event.clientX;
      lastPointerY = event.clientY;
      const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((event.clientY - rect.top) / rect.height) * 2 - 1;
      targetRotY = nx * pointerTilt;
      targetRotX = -ny * pointerTilt;
      lastPointerMove = performance.now();
      // An open frame owns the view.
      if (phase !== "idle") setHover(null);
      else setHover(pickFrame(event.clientX, event.clientY));
    };
    const onPointerLeave = () => {
      targetRotX = 0;
      targetRotY = 0;
      lastPointerMove = -Infinity;
      lastPointerX = Number.NaN;
      lastPointerY = Number.NaN;
      setHover(null);
    };

    let wheelAccum = 0;
    // One mouse notch (deltaY ~100-120) is two gears; a trackpad accumulates
    // to the same steps. Small deltas carry over instead of being discarded.
    const WHEEL_STEP = 50;
    const onWheel = (event: WheelEvent) => {
      if (captureWheel) event.preventDefault();
      wheelAccum += event.deltaY;
      // A wheel turn is an explicit speed request: end the "parked while
      // aiming" pause so the new gear takes effect immediately.
      lastPointerMove = -Infinity;
      if (Math.abs(wheelAccum) < WHEEL_STEP) return;
      // Signed gear: scrolling down accelerates forward, scrolling up brakes
      // and then reverses. A fast flick can cross several gears at once.
      const steps = Math.trunc(Math.abs(wheelAccum) / WHEEL_STEP);
      gear = clampGear(gear + Math.sign(wheelAccum) * steps);
      wheelAccum -= Math.sign(wheelAccum) * steps * WHEEL_STEP;
      paintMeter();
    };

    root.addEventListener("pointermove", onPointerMove);
    root.addEventListener("pointerleave", onPointerLeave);
    root.addEventListener("wheel", onWheel, { passive: !captureWheel });

    const onReducedChange = (event: MediaQueryListEvent) => {
      reduced = event.matches;
      if (reduced) {
        gear = 0;
        paintMeter();
      }
    };
    reducedQuery.addEventListener?.("change", onReducedChange);

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const nextWidth = entry.contentRect.width || width;
      const nextHeight = entry.contentRect.height || height;
      // Keep the composition where it was when the canvas changes size (a
      // phone's address bar, rotation, a window resize): scale positions with
      // the viewport instead of letting the field shift under the camera.
      if (nextWidth !== width && width > 0) {
        const sx = nextWidth / width;
        for (const frame of frames) {
          frame.x *= sx;
          if (frame.saved) frame.saved.x *= sx;
        }
      }
      if (nextHeight !== height && height > 0) {
        const sy = nextHeight / height;
        for (const frame of frames) {
          frame.y *= sy;
          if (frame.saved) frame.saved.y *= sy;
        }
      }
      width = nextWidth;
      height = nextHeight;
    });
    resizeObserver.observe(root);

    // Caption decode: whenever the nearest frame's category changes, scramble
    // it in from random glyphs, left to right. A decode always finishes before
    // the next target starts, and decodes are spaced out, so a fast fly-through
    // cannot restart the scramble every few frames and turn it into racing
    // gibberish.
    const CAPTION_DECODE_MS = 260;
    const CAPTION_MIN_INTERVAL_MS = 900;
    let captionTarget = "";
    let captionQueued: string | null = null;
    let captionStartedAt = -Infinity;
    let shownCaption = "";

    const applyFrame = (frame: Frame) => {
      const opacity = frame.opacity.toFixed(3);
      if (opacity !== frame.lastOpacity) {
        frame.lastOpacity = opacity;
        frame.el.style.opacity = opacity;
      }
      const transform = `translate3d(${frame.x.toFixed(1)}px, ${frame.y.toFixed(1)}px, ${frame.z.toFixed(1)}px) rotateZ(${frame.roll.toFixed(2)}deg)`;
      if (transform !== frame.lastTransform) {
        frame.lastTransform = transform;
        frame.el.style.transform = transform;
      }
    };

    const NEAR_Z = -60;
    // Depth (0 far, 1 near) at which a frame is recycled. The fade-out ends
    // exactly here, so a frame leaves and re-enters at zero opacity.
    const NEAR_DEPTH = (worldDepth + NEAR_Z) / worldDepth;
    const FADE_IN_END = 0.32;
    const FADE_OUT_START = 0.9;
    const opacityFor = (z: number) => {
      const depth = clamp01((z + worldDepth) / worldDepth);
      const fadeIn = clamp01(depth / FADE_IN_END);
      const fadeOut = 1 - clamp01((depth - FADE_OUT_START) / (NEAR_DEPTH - FADE_OUT_START));
      return Math.min(fadeIn, fadeOut) * 0.92;
    };

    // Opening a frame gathers the rest of the world behind it, to the left, as
    // a stack. Closing sends every frame back to the exact place it held, and
    // the fly-through resumes from there.
    const stackTargetFor = (frame: Frame, index: number) =>
      frame === focused
        ? { x: 0, y: 0, z: 0, roll: 0, opacity: 1 }
        : {
            x: -width * (width < 600 ? 0.17 : 0.2) - index * 2,
            y: (index % 9 - 4) * (width < 600 ? 9 : 7),
            z: -300 - index * 34,
            roll: (index % 5 - 2) * 1.2,
            opacity: Math.max(0.04, 0.42 - index * 0.022)
          };

    const focusFrame = (frame: Frame) => {
      if (phase !== "idle" || !itemsRef.current.length) return;
      const item = itemFor(frame.imageIndex);
      if (!item) return;
      focused = frame;
      focusedItem = item;
      phase = "stacking";
      setHover(null);
      for (const f of frames) f.saved = { x: f.x, y: f.y, z: f.z, roll: f.roll, opacity: f.opacity };
      frame.el.classList.add("ftg-active");
      root.classList.add("ftg-focused");

      const raw = Number(item.yesPct);
      const yes = Number.isFinite(raw) ? Math.max(0, Math.min(100, Math.round(raw))) : 50;
      const yesColor = item.yesColor || "var(--theme-yes)";
      const noColor = item.noColor || "var(--theme-no)";
      if (infoCategoryRef.current) infoCategoryRef.current.textContent = item.category;
      if (infoQuestionRef.current) infoQuestionRef.current.textContent = item.question || item.category;
      if (infoYesRef.current) {
        infoYesRef.current.textContent = `${item.yesLabel || "Yes"} ${yes}%`;
        infoYesRef.current.style.color = yesColor;
        infoYesRef.current.style.background = `color-mix(in srgb, ${yesColor} 14%, transparent)`;
      }
      if (infoNoRef.current) {
        infoNoRef.current.textContent = `${item.noLabel || "No"} ${100 - yes}%`;
        infoNoRef.current.style.color = noColor;
        infoNoRef.current.style.background = `color-mix(in srgb, ${noColor} 14%, transparent)`;
      }
      if (infoVolumeRef.current) {
        const compact = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 });
        infoVolumeRef.current.textContent =
          `${compact.format(Number(item.volume) || 0)} ${item.volumeUnit || ""}`.trim();
      }
      const isOpen = String(item.status || "") === "open" && !!item.closesAt;
      if (infoCountdownRowRef.current) infoCountdownRowRef.current.style.display = isOpen ? "flex" : "none";
      if (infoCountdownRef.current) {
        infoCountdownRef.current.textContent = isOpen ? countdownText(item.closesAt || null) : "";
      }
      // The panel is readable immediately - the stack keeps gathering behind
      // it - so a tap never feels like it did nothing.
      root.classList.add("ftg-stacked");
      if (infoEl) infoEl.inert = false;
    };

    const unfocus = () => {
      if (!focused || (phase !== "stacked" && phase !== "stacking")) return;
      phase = "unstacking";
      root.classList.remove("ftg-stacked");
      focused.el.classList.remove("ftg-active");
      if (infoEl) infoEl.inert = true;
    };

    let pending: { frame: Frame; x: number; y: number } | null = null;
    // Set when a pointer gesture turns into a drag, so the click that follows
    // the release does not open the frame the drag ended over.
    let suppressClick = false;

    // Keyboard access stays on the frames themselves; pointer input is picked
    // on the root in screen space (see pickFrame) because the 3D frames are
    // not reachable by the browser's hit test.
    const frameHandlers = frames.map((frame) => {
      const onKeyDown = (event: KeyboardEvent) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          focusFrame(frame);
        }
      };
      frame.el.addEventListener("keydown", onKeyDown);
      frame.el.tabIndex = 0;
      frame.el.setAttribute("role", "button");
      return { el: frame.el, onKeyDown };
    });

    // A frame can be the event target even where hit testing works, and
    // assistive tech activates role="button" elements with a click that has no
    // coordinates - so the target wins over the position when it names one.
    const frameOf = (target: EventTarget | null): Frame | null => {
      const el = (target as Element | null)?.closest?.(".ftg-frame");
      if (!el) return null;
      return frames.find((frame) => frame.el === el) ?? null;
    };

    const onRootPointerDown = (event: PointerEvent) => {
      if (event.button > 0 || phase !== "idle") return;
      if (event.pointerType === "touch") touchY = event.clientY;
      if ((event.target as Element | null)?.closest?.(".ftg-info")) return;
      suppressClick = false;
      const frame = frameOf(event.target) ?? pickFrame(event.clientX, event.clientY);
      if (frame) pending = { frame, x: event.clientX, y: event.clientY };
    };
    // Fallback for environments where pointer events are unreliable: a plain
    // click still opens the frame under the cursor. focusFrame ignores repeats.
    const onRootClick = (event: MouseEvent) => {
      if (suppressClick) {
        suppressClick = false;
        return;
      }
      if (phase !== "idle") return;
      if ((event.target as Element | null)?.closest?.(".ftg-info")) return;
      const frame = frameOf(event.target) ?? pickFrame(event.clientX, event.clientY);
      if (frame) focusFrame(frame);
    };
    root.addEventListener("pointerdown", onRootPointerDown);
    root.addEventListener("click", onRootClick);

    // A tap opens the frame, a drag or scroll gesture does not. Opening on
    // release (rather than click) survives the frame moving under the finger.
    const onPointerUp = (event: PointerEvent) => {
      touchY = null;
      if (!pending) return;
      const moved = Math.hypot(event.clientX - pending.x, event.clientY - pending.y);
      if (moved < 12) focusFrame(pending.frame);
      else suppressClick = true;
      pending = null;
    };
    const onPointerCancel = () => {
      pending = null;
      touchY = null;
    };
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);

    const closeButton = infoCloseRef.current;
    const onClose = () => unfocus();
    closeButton?.addEventListener("click", onClose);
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") unfocus();
    };
    window.addEventListener("keydown", onEscape);

    let raf = 0;
    let last = performance.now();
    let lastCountdown = 0;
    let inView = true;
    // The gear sets a target speed; the world eases toward it quickly, so a
    // wheel step lands now but still accelerates instead of snapping.
    let currentSpeed = speedForGear(gear);

    const tick = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;

      // Smooth the look-around so the pointer does not snap the world. An open
      // frame owns the view, so the world levels out while it is focused.
      const smoothing = 1 - Math.exp(-dt * 4.5);
      rotX += ((focused ? 0 : targetRotX) - rotX) * smoothing;
      rotY += ((focused ? 0 : targetRotY) - rotY) * smoothing;
      world.style.transform = `rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg)`;

      // Moving the mouse parks the fly-through (the parallax keeps working),
      // so a frame is easy to aim at; it eases back up after a short rest.
      const pointerResting = now - lastPointerMove > POINTER_REST_MS;
      const targetSpeed = pointerResting ? speedForGear(gear) : 0;
      const speedRate = pointerResting
        ? Math.abs(targetSpeed) < Math.abs(currentSpeed) ? 9 : 5.5
        : 12;
      currentSpeed += (targetSpeed - currentSpeed) * (1 - Math.exp(-dt * speedRate));
      const t = currentSpeed * dt;

      let nearest = frames[0];

      if (phase === "idle") {
        for (const frame of frames) {
          frame.z += t;
          if (frame.z > NEAR_Z) {
            // Slid past the camera going forward. The fade ended at this depth,
            // so it is invisible as it reappears at the far end with new art.
            // Land exactly on the far plane: overshooting it would trip the
            // reverse wrap on the next tick and bounce the frame forever.
            frame.z = -worldDepth;
            placeFrame(frame);
            // The ring must not ride a recycled frame to the back of the world.
            if (frame === hovered) setHover(null);
            assignImage(frame);
          } else if (frame.z < -worldDepth) {
            // Reverse: re-enter exactly at the near plane (opacity 0) and recede
            // again. Entering any closer would trip the forward recycle next tick.
            frame.z = NEAR_Z;
            placeFrame(frame);
            if (frame === hovered) setHover(null);
            assignImage(frame);
          }
          if (!frame.img.getAttribute("src") && itemsRef.current.length) assignImage(frame);

          frame.opacity = opacityFor(frame.z);
          applyFrame(frame);

          if (!nearest || frame.z > nearest.z) nearest = frame;
        }
      } else {
        const ease = 1 - Math.exp(-dt * 9);
        let settled = true;
        frames.forEach((frame, index) => {
          const target = phase === "unstacking" && frame.saved ? frame.saved : stackTargetFor(frame, index);
          frame.x += (target.x - frame.x) * ease;
          frame.y += (target.y - frame.y) * ease;
          frame.z += (target.z - frame.z) * ease;
          frame.roll += (target.roll - frame.roll) * ease;
          frame.opacity += (target.opacity - frame.opacity) * ease;
          if (
            Math.abs(target.x - frame.x) > 2 ||
            Math.abs(target.y - frame.y) > 2 ||
            Math.abs(target.z - frame.z) > 4 ||
            Math.abs(target.opacity - frame.opacity) > 0.03
          ) {
            settled = false;
          }
          applyFrame(frame);
        });

        if (settled) {
          if (phase === "stacking") {
            phase = "stacked";
          } else if (phase === "unstacking") {
            phase = "idle";
            focused = null;
            focusedItem = null;
            root.classList.remove("ftg-focused");
            for (const frame of frames) {
              frame.saved = null;
              frame.el.classList.remove("ftg-active");
            }
          }
        }
      }

      // Keep the open poll's countdown honest while the card is up.
      if (focusedItem && phase !== "idle" && now - lastCountdown > 1000) {
        lastCountdown = now;
        if (infoCountdownRef.current) {
          infoCountdownRef.current.textContent = countdownText(focusedItem.closesAt || null);
        }
      }

      // The nearest frame names the caption; no content means no caption.
      // While a frame is open the caption steps aside for the info panel.
      if (phase === "idle" && caption) {
        const nextCaption =
          nearest && itemsRef.current.length ? itemFor(nearest.imageIndex)?.category || "" : "";
        if (nextCaption !== captionTarget) {
          // Only start a decode when the previous one has finished and had
          // time to read; otherwise queue the newest target. At speed this is
          // one calm decode at a time instead of a scramble restarting every
          // few frames.
          if (now - captionStartedAt >= CAPTION_MIN_INTERVAL_MS) {
            captionTarget = nextCaption;
            captionQueued = null;
            captionStartedAt = now;
          } else {
            captionQueued = nextCaption;
          }
        } else if (captionQueued !== null) {
          captionQueued = null;
        }
        if (captionQueued !== null && now - captionStartedAt >= CAPTION_MIN_INTERVAL_MS) {
          captionTarget = captionQueued;
          captionQueued = null;
          captionStartedAt = now;
        }
      }

      if (caption && phase === "idle") {
        const progress = reduced ? 1 : clamp01((now - captionStartedAt) / CAPTION_DECODE_MS);
        const text = progress >= 1 ? captionTarget : scramble(captionTarget, progress);
        if (text !== shownCaption) {
          shownCaption = text;
          caption.textContent = text;
        }
      }

      if (inView) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    // Off-screen galleries cost nothing: the loop stops until it is back.
    const intersectionObserver = new IntersectionObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const visible = entry.isIntersecting;
      if (visible === inView) return;
      inView = visible;
      if (inView) {
        last = performance.now();
        raf = requestAnimationFrame(tick);
      } else {
        cancelAnimationFrame(raf);
      }
    });
    intersectionObserver.observe(root);

    return () => {
      cancelAnimationFrame(raf);
      for (const { img, handler } of imageErrorHandlers) img.removeEventListener("error", handler);
      for (const { el, onKeyDown } of frameHandlers) {
        el.removeEventListener("keydown", onKeyDown);
      }
      root.removeEventListener("pointerdown", onRootPointerDown);
      root.removeEventListener("click", onRootClick);
      root.style.cursor = "";
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerCancel);
      closeButton?.removeEventListener("click", onClose);
      window.removeEventListener("keydown", onEscape);
      root.removeEventListener("pointermove", onPointerMove);
      root.removeEventListener("pointerleave", onPointerLeave);
      root.removeEventListener("wheel", onWheel);
      reducedQuery.removeEventListener?.("change", onReducedChange);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
    };
  }, [frameCount, worldDepth, baseSpeed, maxGear, initialGear, pointerTilt, captureWheel]);

  return (
    <div ref={rootRef} className={`ftg-root ${className ?? ""}`} role="group" aria-label={ariaLabel}>
      <style>{FTG_CSS}</style>

      <div className="ftg-stage" style={{ "--ftg-perspective": `${perspective}px` } as CSSProperties}>
        <div ref={worldRef} className="ftg-world">
          {Array.from({ length: frameCount }, (_, i) => (
            <div
              key={i}
              ref={(node) => {
                frameEls.current[i] = node;
              }}
              className="ftg-frame"
            >
              <img
                ref={(node) => {
                  imgEls.current[i] = node;
                }}
                alt=""
                loading="lazy"
                decoding="async"
                draggable={false}
              />
              <span className="ftg-bar">
                <i className="ftg-bar-fill ftg-bar-yes" />
                <i className="ftg-bar-fill ftg-bar-no" />
              </span>
              <span className="ftg-split">
                <span className="ftg-bar-pct-yes" />
                <span className="ftg-bar-pct-no" />
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="ftg-vignette" aria-hidden="true" />

      <div className="ftg-hud" aria-hidden="true">
        <div className="ftg-top">
          {kicker ? <span className="ftg-kicker">{kicker}</span> : <span />}
          {showMeter ? (
            <span className="ftg-meter" aria-hidden="true">
              {Array.from({ length: maxGear }, (_, i) => (
                <i
                  key={i}
                  ref={(node) => {
                    meterEls.current[i] = node;
                  }}
                />
              ))}
            </span>
          ) : null}
        </div>
      </div>

      <div className="ftg-caption" aria-hidden="true">
        <span ref={captionRef} className="ftg-caption-text" />
      </div>

      <div className="ftg-info" role="dialog" aria-label="Poll details" inert>
        <button ref={infoCloseRef} type="button" className="ftg-info-close" aria-label="Close poll details">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
        <span ref={infoCategoryRef} className="ftg-info-cat" />
        <p ref={infoQuestionRef} className="ftg-info-q" />
        <div className="ftg-info-split">
          <span ref={infoYesRef} className="ftg-info-yes" />
          <span ref={infoNoRef} className="ftg-info-no" />
        </div>
        <div className="ftg-info-vol">
          <span className="ftg-info-vol-label">Volume</span>
          <span ref={infoVolumeRef} className="ftg-info-vol-value" />
        </div>
        <div ref={infoCountdownRowRef} className="ftg-info-vol" style={{ display: "none" }}>
          <span className="ftg-info-vol-label">Closes in</span>
          <span ref={infoCountdownRef} className="ftg-info-vol-value" />
        </div>
      </div>
    </div>
  );
}
