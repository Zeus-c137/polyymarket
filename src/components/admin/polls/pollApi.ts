import type { PollExposure, PollSnapshot } from "../../../types";
import { readApiJson } from "../../../utils/api";
import type { PollBook, PollBooks, PollDraft, PollFilter, AdminPollPositionPage } from "./pollTypes";

export type { PollBooks, PollDraft, PollFilter, AdminPollPositionPage } from "./pollTypes";

export async function fetchPolls(): Promise<PollSnapshot[]> {
  const data = await readApiJson<{ polls: PollSnapshot[] }>(
    await fetch("/api/admin/polls", { credentials: "same-origin" })
  );
  return Array.isArray(data.polls) ? data.polls : [];
}

export async function fetchExposure(): Promise<PollExposure[]> {
  const data = await readApiJson<{ exposure: PollExposure[] }>(
    await fetch("/api/admin/polls/exposure", { credentials: "same-origin" })
  );
  return Array.isArray(data.exposure) ? data.exposure : [];
}

export async function fetchBooks(): Promise<PollBooks> {
  const data = await readApiJson<PollBooks>(await fetch("/api/admin/polls/books", { credentials: "same-origin" }));
  return {
    summary: data?.summary || {
      rakeCollected: 0,
      openEscrow: 0,
      paidOut: 0,
      voters: 0,
      openPositions: 0,
      settledPolls: 0
    },
    polls: Array.isArray(data?.polls) ? data.polls : []
  };
}

export async function fetchPollData(): Promise<{ polls: PollSnapshot[]; exposure: PollExposure[]; books: PollBooks }> {
  const [polls, exposure, books] = await Promise.all([fetchPolls(), fetchExposure(), fetchBooks()]);
  return { polls, exposure, books };
}

/** One poll's positions, paginated server-side (no global-books window). */
export async function fetchPollPositions(pollId: string, page: number, pageSize = 10): Promise<AdminPollPositionPage> {
  return readApiJson<AdminPollPositionPage>(
    await fetch(`/api/admin/polls/${encodeURIComponent(pollId)}/positions?page=${page}&pageSize=${pageSize}`, {
      credentials: "same-origin"
    })
  );
}

export function toDraft(poll: PollSnapshot): PollDraft {
  return {
    question: poll.question || "",
    description: poll.description || "",
    category: poll.category || "General",
    subcategory: poll.subcategory || "",
    mode: poll.mode === "staked" ? "staked" : "free",
    image: poll.image || "",
    closesAt: toLocalInput(poll.closesAt),
    minStake: Number(poll.minStake) || 0,
    rakeBps: Number(poll.rakeBps) || 0,
    perUserCap: Number(poll.perUserCap) || 0,
    rulesText: poll.rulesText || "",
    resolutionSourceUrl: poll.resolutionSourceUrl || "",
    yesDescription: poll.outcomes.find((outcome) => outcome.key === "yes")?.description || "",
    noDescription: poll.outcomes.find((outcome) => outcome.key === "no")?.description || "",
    yesShortLabel: poll.outcomes.find((outcome) => outcome.key === "yes")?.shortLabel || "",
    noShortLabel: poll.outcomes.find((outcome) => outcome.key === "no")?.shortLabel || "",
    yesColor: poll.outcomes.find((outcome) => outcome.key === "yes")?.color || "",
    noColor: poll.outcomes.find((outcome) => outcome.key === "no")?.color || "",
    yesIconUrl: poll.outcomes.find((outcome) => outcome.key === "yes")?.iconUrl || "",
    noIconUrl: poll.outcomes.find((outcome) => outcome.key === "no")?.iconUrl || ""
  };
}

export async function savePoll(draft: PollDraft, id?: string): Promise<PollSnapshot> {
  const data = await readApiJson<{ poll: PollSnapshot }>(
    await fetch("/api/admin/polls", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...(id ? { id } : {}),
        question: draft.question,
        description: draft.description,
        category: draft.category,
        subcategory: draft.subcategory,
        mode: draft.mode,
        image: draft.image,
        closesAt: new Date(draft.closesAt).toISOString(),
        minStake: draft.minStake,
        rakeBps: draft.rakeBps,
        perUserCap: draft.perUserCap,
        rulesText: draft.rulesText,
        resolutionSourceUrl: draft.resolutionSourceUrl,
        yesDescription: draft.yesDescription,
        noDescription: draft.noDescription,
        yesShortLabel: draft.yesShortLabel,
        noShortLabel: draft.noShortLabel,
        yesColor: draft.yesColor,
        noColor: draft.noColor,
        yesIconUrl: draft.yesIconUrl,
        noIconUrl: draft.noIconUrl
      })
    })
  );
  return data.poll;
}

/** Clones a finished poll into a fresh editable draft and returns it. */
export async function reopenPoll(id: string): Promise<PollSnapshot> {
  const data = await readApiJson<{ poll: PollSnapshot }>(
    await fetch(`/api/admin/polls/${encodeURIComponent(id)}/reopen`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({})
    })
  );
  return data.poll;
}

export async function publishPoll(id: string): Promise<PollSnapshot> {
  const data = await readApiJson<{ poll: PollSnapshot }>(
    await fetch(`/api/admin/polls/${encodeURIComponent(id)}/publish`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({})
    })
  );
  return data.poll;
}

export async function runPollAction(
  id: string,
  action: "publish" | "close" | "settle" | "void",
  body: Record<string, unknown> = {}
): Promise<PollSnapshot> {
  const data = await readApiJson<{ poll: PollSnapshot }>(
    await fetch(`/api/admin/polls/${encodeURIComponent(id)}/${action}`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    })
  );
  return data.poll;
}

export async function fetchResolutions(pollId: string): Promise<any[]> {
  const data = await readApiJson<{ resolutions: any[] }>(
    await fetch(`/api/admin/polls/${encodeURIComponent(pollId)}/resolutions`, { credentials: "same-origin" })
  );
  return Array.isArray(data.resolutions) ? data.resolutions : [];
}

export async function uploadPollImage(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read the image."));
    reader.readAsDataURL(file);
  });

  const body = await readApiJson<{ url: string }>(
    await fetch("/api/admin/upload", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "poll", data: dataUrl })
    })
  );
  if (!body.url) throw new Error("The upload did not return a URL.");
  return body.url;
}

export function toLocalInput(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatLocalInput(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function relativeClose(closesAt: string): string {
  const remaining = Date.parse(String(closesAt || "")) - Date.now();
  if (!Number.isFinite(remaining)) return "—";
  if (remaining <= 0) return "closed";
  const minutes = Math.floor(remaining / 60_000);
  if (minutes < 60) return `${minutes}m left`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ${minutes % 60}m left`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h left`;
}

export function statusClasses(status: string): string {
  if (status === "open") return "border-emerald-500/40 bg-emerald-500/10 text-emerald-500";
  if (status === "settled") return "border-sky-500/40 bg-sky-500/10 text-sky-500";
  if (status === "closed") return "border-amber-500/40 bg-amber-500/10 text-amber-500";
  if (status === "void") return "border-red-400/40 bg-red-400/10 text-red-400";
  return "border-[var(--theme-card-border)] bg-[var(--theme-bg)]/40 opacity-70";
}

export function filterPolls(polls: PollSnapshot[], filter: PollFilter): PollSnapshot[] {
  if (filter === "draft") return polls.filter((poll) => poll.status === "draft");
  if (filter === "live") return polls.filter((poll) => poll.status === "open" || poll.status === "closed");
  if (filter === "finished") return polls.filter((poll) => poll.status === "settled" || poll.status === "void");
  return polls;
}

export function pollBookFor(books: PollBooks, pollId: string): PollBook | undefined {
  return books.polls.find((book) => book.id === pollId);
}

export const emptyBooks: PollBooks = {
  summary: { rakeCollected: 0, openEscrow: 0, paidOut: 0, voters: 0, openPositions: 0, settledPolls: 0 },
  polls: []
};
