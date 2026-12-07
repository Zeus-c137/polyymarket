"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Loader2, Plus, RefreshCw, X } from "lucide-react";
import { Button } from "@ui-sdk/react/button";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import { toast } from "sonner";
import { readApiJson } from "../../../utils/api";
import { navigatePoll, pollsNav } from "./nav";
import Breadcrumbs from "./Breadcrumbs";

export default function AdminPollSettings() {
  const [config, setConfig] = useState<any>(null);
  const [stakedEnabled, setStakedEnabled] = useState(false);
  const [categories, setCategories] = useState<string[]>([]);
  const [newCategory, setNewCategory] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await readApiJson<{ config?: any }>(
        await fetch("/api/admin/config", { credentials: "same-origin" })
      );
      const next = data.config || data;
      setConfig(next);
      setStakedEnabled(Boolean(next?.stakedPollsEnabled));
      setCategories(
        Array.isArray(next?.pollCategories)
          ? next.pollCategories.filter((value: unknown) => typeof value === "string" && value.trim())
          : []
      );
      setError("");
    } catch (err: any) {
      setError(err?.message || "Poll settings could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const persist = async (patch: Record<string, unknown>) => {
    setSaving(true);
    try {
      const current = config?.id
        ? config
        : (await readApiJson<{ config?: any }>(await fetch("/api/admin/config", { credentials: "same-origin" })))
            .config;
      const saved = await readApiJson<{ config: any }>(
        await fetch("/api/admin/config", {
          method: "PUT",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...current, ...patch })
        })
      );
      const next = saved.config || { ...current, ...patch };
      setConfig(next);
      setStakedEnabled(Boolean(next.stakedPollsEnabled));
      setCategories(Array.isArray(next.pollCategories) ? next.pollCategories : []);
      window.dispatchEvent(new Event("siteConfigUpdated"));
      try {
        localStorage.setItem("siteConfigUpdatedAt", String(Date.now()));
      } catch {
        // storage can be unavailable in a private window
      }
      return next;
    } finally {
      setSaving(false);
    }
  };

  const toggleStaked = async (checked: boolean) => {
    const previous = stakedEnabled;
    setStakedEnabled(checked);
    try {
      await persist({ stakedPollsEnabled: checked });
      toast.success(checked ? "Staked polls enabled." : "Staked polls disabled.");
    } catch (err: any) {
      setStakedEnabled(previous);
      toast.error(err?.message || "The staked-mode switch could not be saved.");
    }
  };

  const addCategory = async () => {
    const name = newCategory.trim().slice(0, 64);
    if (!name) return;
    if (categories.some((existing) => existing.toLowerCase() === name.toLowerCase())) {
      toast.error("That category already exists.");
      return;
    }
    try {
      await persist({ pollCategories: [...categories, name] });
      setNewCategory("");
      toast.success(`Category "${name}" added.`);
    } catch (err: any) {
      toast.error(err?.message || "Categories could not be saved.");
    }
  };

  const removeCategory = async (name: string) => {
    try {
      await persist({ pollCategories: categories.filter((existing) => existing !== name) });
      toast.success(`Category "${name}" removed.`);
    } catch (err: any) {
      toast.error(err?.message || "Categories could not be saved.");
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-20 text-[11px] text-[var(--theme-text)] opacity-60">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading poll settings…
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Breadcrumbs items={[{ label: "Polls", href: pollsNav.list }, { label: "Settings" }]} />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <Button
            onClick={() => navigatePoll(pollsNav.list)}
            className="mt-0.5 h-8 w-8 shrink-0 rounded-lg border border-[var(--theme-card-border)] p-0"
            aria-label="Back to polls"
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <h2 className="text-lg font-black tracking-tight text-[var(--theme-text)]">Poll settings</h2>
            <p className="mt-1 text-[11px] text-[var(--theme-text)] opacity-60">
              Staked polls move real UGX from balances into a pool. Categories are the filter pills in the app.
            </p>
          </div>
        </div>
        <Button
          onClick={() => void load()}
          disabled={loading || saving}
          className="h-8 shrink-0 rounded-lg border border-[var(--theme-card-border)] px-3 text-[11px] font-bold text-[var(--theme-text)]"
        >
          <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-400/40 bg-red-500/10 px-3 py-2 text-[11px] font-semibold text-red-400">
          {error}
        </div>
      )}

      <section className="rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h3 className="text-xs font-black text-[var(--theme-text)]">Staked polls</h3>
            <p className="mt-1 text-[10px] leading-relaxed text-[var(--theme-text)] opacity-60">
              When this is off, every poll is a free vote. Turning it on lets you create staked polls; existing polls
              keep their mode.
            </p>
          </div>
          <Switch
            checked={stakedEnabled}
            onCheckedChange={(checked) => void toggleStaked(Boolean(checked))}
            className="shrink-0"
            aria-label="Staked polls"
          >
            <SwitchThumb />
          </Switch>
        </div>
        {saving && <p className="mt-2 text-[10px] text-[var(--theme-text)] opacity-50">Saving…</p>}
      </section>

      <section className="rounded-[var(--theme-radius)] border border-[var(--theme-card-border)] bg-[var(--theme-card-bg)] p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="text-xs font-black text-[var(--theme-text)]">Poll categories</h3>
            <p className="mt-1 text-[10px] text-[var(--theme-text)] opacity-60">
              {categories.length} categor{categories.length === 1 ? "y" : "ies"} · removing one hides its pill but does
              not move polls already filed under it.
            </p>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {categories.length === 0 && (
            <p className="text-[11px] text-[var(--theme-text)] opacity-60">No categories yet.</p>
          )}
          {categories.map((category) => (
            <span
              key={category}
              className="flex items-center gap-1 rounded-full border border-[var(--theme-card-border)] bg-[var(--theme-bg)]/40 px-2.5 py-1 text-[11px] font-bold text-[var(--theme-text)]"
            >
              {category}
              <button
                type="button"
                onClick={() => void removeCategory(category)}
                disabled={saving}
                aria-label={`Remove ${category}`}
                className="rounded-full text-[var(--theme-text)] opacity-60 transition hover:opacity-100 active:scale-90 disabled:opacity-30"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>

        <div className="mt-3 flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <Field>
              <FieldLabel className="sr-only">New poll category</FieldLabel>
              <Input
                value={newCategory}
                onChange={(event) => setNewCategory(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void addCategory();
                  }
                }}
                placeholder="New category (e.g. Politics)"
                maxLength={64}
              />
            </Field>
          </div>
          <Button
            onClick={() => void addCategory()}
            disabled={saving || !newCategory.trim()}
            data-variant="solid"
            className="h-9 shrink-0 rounded-xl px-3 text-[11px] font-bold disabled:opacity-50"
          >
            <Plus className="mr-1.5 h-3.5 w-3.5" />
            Add
          </Button>
        </div>
      </section>

      {config?.pollCategories === undefined && (
        <p className="text-[10px] text-[var(--theme-text)] opacity-40">
          Settings load from the site config. Changes save immediately and apply to new polls and the app filters.
        </p>
      )}
    </div>
  );
}
