"use client";

import { useEffect, useMemo, useState } from "react";
import { ImagePlus, Loader2, Save, Upload, X } from "lucide-react";
import { Button } from "@ui-sdk/react/button";
import { Field, FieldDescription, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-sdk/react/select";
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { Textarea } from "@ui-sdk/react/textarea";
import { toast } from "sonner";
import { navigatePoll, pollsNav } from "./nav";
import Breadcrumbs from "./Breadcrumbs";
import {
  fetchPolls,
  formatLocalInput,
  publishPoll,
  savePoll,
  toDraft,
  uploadPollImage,
  type PollDraft
} from "./pollApi";

function emptyDraft(): PollDraft {
  return {
    question: "",
    description: "",
    category: "General",
    mode: "free",
    image: "",
    closesAt: formatLocalInput(new Date(Date.now() + 6 * 60 * 60 * 1000)),
    minStake: 1000,
    rakeBps: 300,
    perUserCap: 0,
    rulesText: "",
    resolutionSourceUrl: ""
  };
}

function update<K extends keyof PollDraft>(draft: PollDraft, key: K, value: PollDraft[K]): PollDraft {
  return { ...draft, [key]: value };
}

export default function AdminPollEditor({ pollId }: { pollId: string | null }) {
  const [draft, setDraft] = useState<PollDraft | null>(null);
  const [loading, setLoading] = useState(Boolean(pollId));
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!pollId) {
        setDraft(emptyDraft());
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const polls = await fetchPolls();
        const found = polls.find((poll) => poll.id === pollId);
        if (!found) throw new Error("That poll could not be found.");
        if (!cancelled) setDraft(toDraft(found));
      } catch (err: any) {
        if (!cancelled) setError(err?.message || "The poll could not be loaded.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [pollId]);

  const categories = useMemo(() => (draft ? [draft.category] : []), [draft?.category]);

  const patch = <K extends keyof PollDraft>(key: K, value: PollDraft[K]) => {
    setDraft((current) => (current ? update(current, key, value) : current));
  };

  const onFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || uploading) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      toast.error("Only PNG, JPG or WebP images are allowed.");
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      toast.error("Image must be smaller than 4 MB.");
      return;
    }
    setUploading(true);
    try {
      const url = await uploadPollImage(file);
      patch("image", url);
      toast.success("Image uploaded.");
    } catch (err: any) {
      toast.error(err?.message || "The image could not be uploaded.");
    } finally {
      setUploading(false);
    }
  };

  const validate = () => {
    if (!draft) return "The poll is still loading.";
    if (draft.question.trim().length < 4) return "Write the question first (at least 4 characters).";
    if (!draft.closesAt || Number.isNaN(new Date(draft.closesAt).getTime())) return "Choose a close time.";
    if (draft.mode === "staked") {
      if (draft.minStake <= 0) return "Set a minimum stake.";
      if (draft.perUserCap > 0 && draft.perUserCap < draft.minStake) {
        return "The per-account cap has to be at least the minimum stake. Set 0 for no cap.";
      }
    }
    return "";
  };

  const submit = async (publish: boolean) => {
    if (!draft) return;
    const message = validate();
    if (message) {
      setError(message);
      return;
    }
    setSaving(true);
    setError("");
    try {
      const saved = await savePoll(draft, pollId || undefined);
      if (publish) await publishPoll(saved.id);
      toast.success(publish ? "Poll published." : "Draft saved.");
      navigatePoll(pollsNav.detail(saved.id));
    } catch (err: any) {
      setError(err?.message || "The poll could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-20 text-[11px] text-[var(--theme-text)] opacity-60">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading poll…
      </div>
    );
  }

  if (!draft) {
    return (
      <div className="rounded-[var(--theme-radius)] border border-red-400/40 bg-red-500/10 px-3 py-2 text-[11px] font-semibold text-red-400">
        {error || "The poll could not be loaded."}
      </div>
    );
  }

  const isStaked = draft.mode === "staked";

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <Breadcrumbs items={[{ label: "Polls", href: pollsNav.list }, { label: pollId ? "Edit poll" : "New poll" }]} />
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div>
            <h2 className="text-lg font-black tracking-tight text-[var(--theme-text)]">
              {pollId ? "Edit poll" : "New poll"}
            </h2>
            <p className="mt-1 text-[11px] text-[var(--theme-text)] opacity-60">
              One question, two sides: Yes and No. Save a draft, check it, then publish.
            </p>
          </div>
        </div>
        <span className="rounded-full border border-[var(--theme-card-border)] px-2.5 py-1 text-[10px] font-bold text-[var(--theme-text)] opacity-60">
          {pollId ? "Editing draft" : "Draft"}
        </span>
      </div>

      {error && (
        <div className="rounded-xl border border-red-400/40 bg-red-500/10 px-3 py-2 text-[11px] font-semibold text-red-400">
          {error}
        </div>
      )}

      <div className="space-y-4 rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-4 sm:p-5">
        <div className="grid gap-3 lg:grid-cols-[1.4fr_1fr]">
          <Field name="question">
            <FieldLabel>Question</FieldLabel>
            <Input
              value={draft.question}
              onValueChange={(value) => patch("question", value)}
              placeholder="Will Uganda's CPI come in under 4% this month?"
              maxLength={255}
            />
            <FieldDescription>
              {draft.question.trim().length}/255 · keep it to one answerable sentence.
            </FieldDescription>
          </Field>

          <Field name="category">
            <FieldLabel>Category</FieldLabel>
            <Select value={draft.category} onValueChange={(value) => patch("category", value)}>
              <SelectTrigger className="h-9 w-full rounded-xl border-[var(--theme-card-border)] bg-[var(--theme-bg)]/50 px-3 text-xs font-semibold">
                <SelectValue placeholder="General" />
              </SelectTrigger>
              <SelectContent>
                {Array.from(new Set(["General", ...categories])).map((option) => (
                  <SelectItem key={option} value={option}>
                    {option}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldDescription>Shown as a filter pill in the app.</FieldDescription>
          </Field>
        </div>

        <div className="grid gap-3 lg:grid-cols-[1fr_1fr]">
          <label className="flex flex-col gap-1.5 text-[10px] font-black uppercase tracking-[0.14em] text-[var(--theme-text-muted)]">
            Close time
            <input
              type="datetime-local"
              value={draft.closesAt}
              onChange={(event) => patch("closesAt", event.target.value)}
              className="h-9 w-full rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-bg)]/50 px-3 text-xs font-semibold text-[var(--theme-text)] outline-none focus:border-[var(--theme-primary)]"
            />
            <span className="text-[10px] font-normal normal-case tracking-normal text-[var(--theme-text-muted)]">
              The poll closes at this time even without an admin click.
            </span>
          </label>

          <Field name="description">
            <FieldLabel>Context (optional)</FieldLabel>
            <Textarea
              value={draft.description}
              onValueChange={(value) => patch("description", value)}
              placeholder="What is this poll about?"
              rows={2}
              autoResize
            />
          </Field>
        </div>

        <div className="rounded-2xl border border-[var(--theme-card-border)] p-3">
          <Field name="mode">
            <FieldLabel>Mode</FieldLabel>
            <SegmentedControl
              value={draft.mode}
              onValueChange={(value) => patch("mode", value as "free" | "staked")}
              aria-label="Poll mode"
            >
              <SegmentedControlIndicator />
              <SegmentedControlItem value="free">Free vote</SegmentedControlItem>
              <SegmentedControlItem value="staked">Staked</SegmentedControlItem>
            </SegmentedControl>
            <FieldDescription>
              {isStaked
                ? "Staked polls move real UGX into a pool; the winning side shares it after rake."
                : "Free polls ask for a vote, never money. One vote per account."}
            </FieldDescription>
          </Field>

          {isStaked && (
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <Field name="minStake">
                <FieldLabel>Minimum stake (UGX)</FieldLabel>
                <Input
                  inputMode="numeric"
                  value={String(draft.minStake)}
                  onValueChange={(value) => patch("minStake", Number(value.replace(/[^0-9]/g, "")) || 0)}
                />
                <FieldDescription>Whole shillings.</FieldDescription>
              </Field>
              <Field name="perUserCap">
                <FieldLabel>Per-account cap (UGX)</FieldLabel>
                <Input
                  inputMode="numeric"
                  value={String(draft.perUserCap)}
                  onValueChange={(value) => patch("perUserCap", Number(value.replace(/[^0-9]/g, "")) || 0)}
                />
                <FieldDescription>0 = no cap. At least the minimum stake.</FieldDescription>
              </Field>
              <Field name="rakeBps">
                <FieldLabel>Rake (%)</FieldLabel>
                <Input
                  inputMode="decimal"
                  value={String(draft.rakeBps / 100)}
                  onValueChange={(value) =>
                    patch("rakeBps", Math.round((Number(value.replace(/[^0-9.]/g, "")) || 0) * 100))
                  }
                />
                <FieldDescription>Percent of the pool taken at settlement.</FieldDescription>
              </Field>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-[var(--theme-card-border)] p-3">
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-xl border border-[var(--theme-card-border)] bg-[var(--theme-bg)]/40">
              {draft.image ? (
                <img src={draft.image} alt="Poll preview" className="h-full w-full object-cover" />
              ) : (
                <ImagePlus className="h-5 w-5 text-[var(--theme-text-muted)]" />
              )}
            </div>
            <div className="min-w-0 flex-1 space-y-2">
              <Field name="imageUrl">
                <FieldLabel>Image URL</FieldLabel>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    value={draft.image}
                    onValueChange={(value) => patch("image", value)}
                    placeholder="https://… or upload a file"
                  />
                  <div className="flex shrink-0 items-center gap-1.5">
                    <label className="flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--theme-card-border)] px-3 text-[11px] font-bold text-[var(--theme-text)] active:scale-95">
                      <Upload className="h-3.5 w-3.5" />
                      {uploading ? "Uploading…" : "Upload"}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        disabled={uploading}
                        onChange={(event) => void onFile(event)}
                      />
                    </label>
                    {draft.image && (
                      <Button
                        onClick={() => patch("image", "")}
                        className="h-9 w-9 rounded-xl border border-[var(--theme-card-border)] p-0"
                        aria-label="Remove the poll image"
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
                <FieldDescription>
                  Upload a PNG, JPG or WebP up to 4 MB, or paste a URL. The image is shown on the card and the poll
                  page.
                </FieldDescription>
              </Field>
            </div>
          </div>
        </div>

        <div className="grid gap-3 lg:grid-cols-2">
          <Field name="resolutionSourceUrl">
            <FieldLabel>Resolution source (optional)</FieldLabel>
            <Input
              type="url"
              value={draft.resolutionSourceUrl}
              onValueChange={(value) => patch("resolutionSourceUrl", value)}
              placeholder="https://…"
            />
          </Field>
          <Field name="rulesText">
            <FieldLabel>Resolution rules</FieldLabel>
            <Textarea
              value={draft.rulesText}
              onValueChange={(value) => patch("rulesText", value)}
              placeholder="Exactly how this poll is decided, in one short paragraph."
              rows={2}
            />
          </Field>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--theme-card-border)] pt-3">
          <Button
            onClick={() => navigatePoll(pollId ? pollsNav.detail(pollId) : pollsNav.list)}
            className="h-9 rounded-xl border border-[var(--theme-card-border)] px-3 text-[11px] font-bold text-[var(--theme-text)]"
          >
            Cancel
          </Button>
          <Button
            onClick={() => void submit(false)}
            disabled={saving || uploading}
            className="h-9 rounded-xl border border-[var(--theme-card-border)] px-3 text-[11px] font-bold text-[var(--theme-text)] disabled:opacity-60"
          >
            {saving ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Save className="mr-1.5 h-3.5 w-3.5" />}
            {pollId ? "Update draft" : "Save draft"}
          </Button>
          <Button
            onClick={() => void submit(true)}
            disabled={saving || uploading}
            data-variant="solid"
            className="h-9 rounded-xl px-3 text-[11px] font-bold disabled:opacity-60"
          >
            {saving ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Save className="mr-1.5 h-3.5 w-3.5" />}
            {pollId ? "Save & publish" : "Publish poll"}
          </Button>
        </div>
      </div>
    </div>
  );
}
