/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Poll category tree. Stored in Site Config as JSON, so older installs that
 * saved a flat string array still normalize to the same shape. A category has
 * an optional icon and optional subcategories; a poll points at one of each.
 */

export interface PollSubcategory {
  name: string;
  icon: string;
}

export interface PollCategory {
  name: string;
  icon: string;
  children: PollSubcategory[];
}

function cleanName(value: unknown): string {
  return String(value || "")
    .trim()
    .slice(0, 64);
}

function cleanIcon(value: unknown): string {
  const icon = String(value || "").trim();
  return icon.slice(0, 512);
}

/** Accepts strings, `{ name, icon, children }` objects, or a mix of both. */
export function normalizePollCategories(raw: unknown): PollCategory[] {
  if (!Array.isArray(raw)) return [];
  const categories: PollCategory[] = [];
  const seen = new Set<string>();

  for (const entry of raw) {
    const name = cleanName(typeof entry === "string" ? entry : (entry as any)?.name);
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const children: PollSubcategory[] = [];
    const childSeen = new Set<string>();
    const rawChildren =
      typeof entry === "object" && entry && Array.isArray((entry as any).children) ? (entry as any).children : [];
    for (const child of rawChildren) {
      const childName = cleanName(typeof child === "string" ? child : child?.name);
      if (!childName) continue;
      const childKey = childName.toLowerCase();
      if (childSeen.has(childKey)) continue;
      childSeen.add(childKey);
      children.push({ name: childName, icon: cleanIcon(typeof child === "object" ? child?.icon : "") });
    }

    categories.push({
      name,
      icon: cleanIcon(typeof entry === "object" ? (entry as any)?.icon : ""),
      children
    });
  }

  return categories;
}

/** Flat names, for selects that only need the top level. */
export function categoryNames(categories: PollCategory[]): string[] {
  return categories.map((category) => category.name);
}

export function subcategoryNames(categories: PollCategory[], category: string): string[] {
  const match = categories.find((entry) => entry.name.toLowerCase() === String(category || "").toLowerCase());
  return match ? match.children.map((child) => child.name) : [];
}
