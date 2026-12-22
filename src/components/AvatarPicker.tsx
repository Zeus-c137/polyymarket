/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Avatar surfaces shared by onboarding and the profile. DiceBear renders the
 * picture from a seed + style; the chooser is a ui-sdk dialog with a style row
 * and a radio group of that style's real variants. Nothing is inline: the
 * dialog owns focus, Escape and dismissal.
 */
import { useEffect, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle
} from "@ui-sdk/react/dialog";
import { Radio, RadioGroup, RadioIndicator } from "@ui-sdk/react/radio";
import { AVATAR_STYLES, STYLE_VARIANTS, avatarStyleOf, diceBearAvatarUrl, type AvatarStyle } from "../utils/avatar";

type AnimationMode = "always" | "hover" | "none";

export function DiceBearAvatar({
  style,
  seed,
  size = 96,
  options,
  animation = "none",
  className = ""
}: {
  style: string;
  seed: string;
  size?: number;
  /** Style options, e.g. { shapeVariant: "egg" }. */
  options?: Record<string, string>;
  /** "hover" loads the animated SVG once, on first hover, then toggles layers. */
  animation?: AnimationMode;
  className?: string;
}) {
  const [hovered, setHovered] = useState(false);
  const [animatedMounted, setAnimatedMounted] = useState(false);
  const [failed, setFailed] = useState(false);
  const optionKey = JSON.stringify(options || {});

  useEffect(() => {
    setFailed(false);
    setAnimatedMounted(false);
    setHovered(false);
  }, [style, seed, optionKey]);

  const baseSrc = diceBearAvatarUrl(style, seed, { animated: false, size, options });
  const animatedSrc = diceBearAvatarUrl(style, seed, { animated: true, size, options });
  const mountAnimated = animation === "always" || (animation === "hover" && (hovered || animatedMounted));
  const showAnimated = animation === "always" || (animation === "hover" && hovered);

  if (failed) {
    return (
      <span
        aria-hidden="true"
        className={`grid place-items-center rounded-full bg-[var(--theme-primary)]/10 text-[10px] font-black text-[var(--theme-primary)] ${className}`}
      >
        ?
      </span>
    );
  }

  return (
    <span
      className={`relative inline-block overflow-hidden ${className}`}
      onMouseEnter={() => animation === "hover" && setHovered(true)}
      onMouseLeave={() => animation === "hover" && setHovered(false)}
    >
      <img
        src={baseSrc}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className="h-full w-full object-cover"
      />
      {mountAnimated && (
        <img
          src={animatedSrc}
          alt=""
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
          onLoad={() => setAnimatedMounted(true)}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-150 ${
            showAnimated ? "opacity-100" : "opacity-0"
          }`}
        />
      )}
    </span>
  );
}

type Draft = { style: AvatarStyle; variant: string };

function parseAvatar(url: string): Draft {
  const style = avatarStyleOf(url);
  const config = STYLE_VARIANTS[style];
  let variant = "";
  try {
    variant = new URL(url).searchParams.get(config.option) || "";
  } catch {
    variant = "";
  }
  return { style, variant: config.values.includes(variant) ? variant : "" };
}

function draftUrl(draft: Draft, seed: string): string {
  const config = STYLE_VARIANTS[draft.style];
  return diceBearAvatarUrl(draft.style, seed, {
    animated: true,
    options: draft.variant ? { [config.option]: draft.variant } : {}
  });
}

function preloadImage(url: string) {
  if (typeof window === "undefined") return;
  const image = new Image();
  image.decoding = "async";
  image.src = url;
}

export function AvatarDialog({
  seed,
  value,
  onChange,
  trigger,
  title = "Choose your avatar",
  description = "Pick a style, then a look. You can change it later from your profile."
}: {
  /** Stable seed (username/email) so the same look always draws the same face. */
  seed: string;
  value: string;
  onChange: (url: string) => void;
  trigger: (open: () => void) => ReactNode;
  title?: string;
  description?: string;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>(() => parseAvatar(value));

  useEffect(() => {
    if (open) setDraft(parseAvatar(value));
  }, [open, value]);

  // Warm the browser cache before the sheet opens: the three preset thumbs and
  // the active style's variants. The visible <img>s then paint from cache
  // instead of firing a burst of requests on open.
  const activeDraftStyle = draft.style;
  useEffect(() => {
    for (const style of AVATAR_STYLES) {
      preloadImage(diceBearAvatarUrl(style.id, seed, { animated: false, size: 56 }));
    }
    const config = STYLE_VARIANTS[activeDraftStyle];
    for (const variant of config.values) {
      preloadImage(
        diceBearAvatarUrl(activeDraftStyle, seed, {
          animated: false,
          size: 52,
          options: { [config.option]: variant }
        })
      );
    }
  }, [seed, activeDraftStyle]);

  const variantConfig = STYLE_VARIANTS[draft.style];
  const activeLabel = AVATAR_STYLES.find((style) => style.id === draft.style)?.label || "Avatar";
  const preview = draftUrl(draft, seed);

  return (
    <>
      {trigger(() => setOpen(true))}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogBackdrop className="fixed inset-0 z-[70] bg-black/70 backdrop-blur-sm" />
        <DialogContent className="fixed inset-x-0 bottom-0 z-[71] max-h-[88dvh] w-full overflow-y-auto rounded-t-[24px] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] text-[var(--theme-text)] shadow-2xl outline-none sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:max-h-[86dvh] sm:w-[calc(100%-2rem)] sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[24px] sm:pb-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <DialogTitle className="font-display text-[15px] font-black tracking-tight">{title}</DialogTitle>
              <DialogDescription className="mt-1 text-[11px] leading-relaxed text-[var(--theme-text-muted)]">
                {description}
              </DialogDescription>
            </div>
            <DialogClose
              aria-label="Close avatar chooser"
              className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-[var(--theme-card-border)] text-[var(--theme-text)] opacity-70 transition active:scale-95"
            >
              <X className="h-4 w-4" />
            </DialogClose>
          </div>

          <div className="mt-4 flex justify-center">
            <DiceBearAvatar
              style={draft.style}
              seed={seed}
              options={draft.variant ? { [variantConfig.option]: draft.variant } : {}}
              size={96}
              animation="always"
              className="h-24 w-24 rounded-full bg-[var(--theme-bg)]/40"
            />
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2" role="list" aria-label="Avatar styles">
            {AVATAR_STYLES.map((style) => {
              const active = style.id === draft.style;
              return (
                <button
                  key={style.id}
                  type="button"
                  onClick={() => setDraft({ style: style.id, variant: "" })}
                  aria-pressed={active}
                  className={`flex flex-col items-center gap-1 rounded-2xl border p-2 transition-colors ${
                    active
                      ? "border-[var(--theme-primary)] bg-[var(--theme-primary)]/10"
                      : "border-[var(--theme-card-border)] bg-[var(--theme-bg)]/40"
                  }`}
                >
                  <DiceBearAvatar
                    style={style.id}
                    seed={seed}
                    size={56}
                    animation="hover"
                    className="h-14 w-14 rounded-full"
                  />
                  <span className="text-[9px] font-black uppercase tracking-wider text-[var(--theme-text-muted)]">
                    {style.label}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="mt-4">
            <p className="text-[9px] font-black uppercase tracking-[0.16em] text-[var(--theme-text-muted)]">
              {activeLabel} looks
            </p>
            <RadioGroup
              aria-label={`${activeLabel} variants`}
              value={draft.variant}
              onValueChange={(next) => {
                if (next) setDraft({ style: draft.style, variant: next });
              }}
              className="mt-2 grid max-h-[30dvh] grid-cols-3 gap-2 overflow-y-auto pr-1 min-[380px]:grid-cols-4 sm:max-h-[30dvh]"
            >
              {variantConfig.values.map((variant) => (
                <label
                  key={variant}
                  className="flex cursor-pointer flex-col items-center gap-1 rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-bg)]/40 p-1.5 transition-colors has-[[data-checked]]:border-[var(--theme-primary)] has-[[data-checked]]:bg-[var(--theme-primary)]/10"
                >
                  <DiceBearAvatar
                    style={draft.style}
                    seed={seed}
                    options={{ [variantConfig.option]: variant }}
                    size={52}
                    animation="hover"
                    className="h-[52px] w-[52px] rounded-full"
                  />
                  <Radio value={variant} className="sr-only">
                    <RadioIndicator />
                  </Radio>
                </label>
              ))}
            </RadioGroup>
          </div>

          <div className="mt-4 flex items-center justify-end gap-2 border-t border-[var(--theme-card-border)] pt-3">
            <DialogClose className="rounded-full border border-[var(--theme-card-border)] px-4 py-2 text-[11px] font-bold text-[var(--theme-text-muted)] transition hover:text-[var(--theme-text)]">
              Cancel
            </DialogClose>
            <DialogClose
              onClick={() => {
                if (preview !== value) onChange(preview);
              }}
              className="rounded-full bg-[var(--theme-primary)] px-5 py-2 text-[11px] font-black uppercase tracking-wider text-[var(--theme-on-primary)] transition active:scale-95"
            >
              OK
            </DialogClose>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
