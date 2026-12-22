"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Folder, Loader2, Plus, RefreshCw, X } from "lucide-react";
import { Button } from "@ui-sdk/react/button";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import { toast } from "sonner";
import { readApiJson } from "../../../utils/api";
import { navigatePoll, pollsNav } from "./nav";
import { normalizePollCategories, type PollCategory } from "../../../utils/pollCategories";

/** One category row: identity, subcategories, icon and actions. */
function CategoryRow({
  category,
  saving,
  onSave,
  onRemove
}: {
  category: PollCategory;
  saving: boolean;
  onSave: (next: PollCategory, message?: string) => void;
  onRemove: () => void;
}) {
  const [icon, setIcon] = useState(category.icon);
  const [childName, setChildName] = useState("");
  const [childIcon, setChildIcon] = useState("");

  useEffect(() => setIcon(category.icon), [category.icon]);

  const addChild = () => {
    const name = childName.trim();
    if (!name) return;
    if (category.children.some((entry) => entry.name.toLowerCase() === name.toLowerCase())) {
      toast.error("That subcategory already exists.");
      return;
    }
    onSave(
      { ...category, children: [...category.children, { name, icon: childIcon.trim() }] },
      `Subcategory "${name}" added.`
    );
    setChildName("");
    setChildIcon("");
  };

  return (
    <tr className="border-t border-[var(--theme-card-border)] align-top">
      <td className="px-3 py-2.5">
        <div className="flex items-center gap-2">
          {icon ? (
            <img src={icon} alt="" className="h-5 w-5 shrink-0 object-contain" />
          ) : (
            <Folder className="h-4 w-4 shrink-0 text-[var(--theme-text-muted)]" />
          )}
          <span className="font-bold text-[var(--theme-text)]">{category.name}</span>
        </div>
        <Input
          value={icon}
          onChange={(event) => setIcon(event.target.value)}
          onBlur={() => {
            if (icon !== category.icon) onSave({ ...category, icon }, "Category icon saved.");
          }}
          placeholder="Icon URL (optional)"
          className="mt-1.5 h-7 w-full text-[10px]"
          maxLength={512}
        />
      </td>

      <td className="px-3 py-2.5">
        {category.children.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {category.children.map((child) => (
              <span
                key={child.name}
                className="flex items-center gap-1 rounded-full border border-[var(--theme-card-border)] px-2 py-0.5 text-[10px] font-bold text-[var(--theme-text)]"
              >
                {child.icon ? <img src={child.icon} alt="" className="h-3 w-3 object-contain" /> : null}
                {child.name}
                <button
                  type="button"
                  disabled={saving}
                  onClick={() =>
                    onSave(
                      { ...category, children: category.children.filter((entry) => entry.name !== child.name) },
                      `Subcategory "${child.name}" removed.`
                    )
                  }
                  aria-label={`Remove ${child.name}`}
                  className="text-[var(--theme-text-muted)] transition hover:text-rose-500 disabled:opacity-30"
                >
                  <X className="h-2.5 w-2.5" />
                </button>
              </span>
            ))}
          </div>
        ) : (
          <span className="text-[10px] text-[var(--theme-text-muted)]">None</span>
        )}
        <div className="mt-1.5 flex gap-1">
          <Input
            value={childName}
            onChange={(event) => setChildName(event.target.value)}
            placeholder="New subcategory"
            className="h-7 flex-1 text-[10px]"
            maxLength={64}
          />
          <Input
            value={childIcon}
            onChange={(event) => setChildIcon(event.target.value)}
            placeholder="Icon URL"
            className="h-7 w-24 text-[10px]"
            maxLength={512}
          />
          <Button
            onClick={addChild}
            disabled={saving || !childName.trim()}
            className="h-7 shrink-0 rounded-lg px-2 text-[10px] font-bold disabled:opacity-50"
          >
            <Plus className="h-3 w-3" />
          </Button>
        </div>
      </td>

      <td className="px-3 py-2.5 text-right">
        <button
          type="button"
          onClick={onRemove}
          disabled={saving}
          aria-label={`Remove ${category.name}`}
          className="rounded-full p-1 text-[var(--theme-text-muted)] transition hover:text-rose-500 disabled:opacity-30"
        >
          <X className="h-4 w-4" />
        </button>
      </td>
    </tr>
  );
}

export default function AdminPollSettings() {
  const [config, setConfig] = useState<any>(null);
  const [stakedEnabled, setStakedEnabled] = useState(false);
  const [categories, setCategories] = useState<PollCategory[]>([]);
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
      setCategories(normalizePollCategories(next?.pollCategories));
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
      setCategories(normalizePollCategories(next.pollCategories));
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
    if (categories.some((existing) => existing.name.toLowerCase() === name.toLowerCase())) {
      toast.error("That category already exists.");
      return;
    }
    try {
      await persist({ pollCategories: [...categories, { name, icon: "", children: [] }] });
      setNewCategory("");
      toast.success(`Category "${name}" added.`);
    } catch (err: any) {
      toast.error(err?.message || "Categories could not be saved.");
    }
  };

  const removeCategory = async (name: string) => {
    try {
      await persist({ pollCategories: categories.filter((existing) => existing.name !== name) });
      toast.success(`Category "${name}" removed.`);
    } catch (err: any) {
      toast.error(err?.message || "Categories could not be saved.");
    }
  };

  const saveCategory = async (next: PollCategory, message?: string) => {
    try {
      await persist({ pollCategories: categories.map((entry) => (entry.name === next.name ? next : entry)) });
      if (message) toast.success(message);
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

        <div className="mt-3 overflow-x-auto rounded-xl border border-[var(--theme-card-border)]">
          <table className="w-full min-w-[40rem] text-left text-[11px]">
            <thead className="bg-[var(--theme-bg)]/40 text-[9px] uppercase tracking-wider text-[var(--theme-text-muted)]">
              <tr>
                <th className="px-3 py-2 font-black">Category</th>
                <th className="px-3 py-2 font-black">Subcategories</th>
                <th className="px-3 py-2 text-right font-black">Actions</th>
              </tr>
            </thead>
            <tbody>
              {categories.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-3 py-6 text-center text-[10px] text-[var(--theme-text)] opacity-60">
                    No categories yet.
                  </td>
                </tr>
              ) : (
                categories.map((category) => (
                  <CategoryRow
                    key={category.name}
                    category={category}
                    saving={saving}
                    onSave={(next, message) => void saveCategory(next, message)}
                    onRemove={() => void removeCategory(category.name)}
                  />
                ))
              )}
            </tbody>
          </table>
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
