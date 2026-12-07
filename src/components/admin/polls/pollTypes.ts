import type { PollExposure, PollSnapshot } from "../../../types";

export interface PollBookPosition {
  user: string;
  side: string;
  stake: number;
  status: string;
  payout: number;
}

export interface PollBook {
  id: string;
  question: string;
  status: string;
  poolTotal: number;
  yesPool: number;
  noPool: number;
  rakeBps: number;
  rakeCollected: number;
  voters: number;
  positions: PollBookPosition[];
}

export interface PollBooks {
  summary: {
    rakeCollected: number;
    openEscrow: number;
    paidOut: number;
    voters: number;
    openPositions: number;
    settledPolls: number;
  };
  polls: PollBook[];
}

export type PollFilter = "all" | "draft" | "live" | "finished";
export type PollAction = "publish" | "close" | "settle" | "void";

export interface PollDraft {
  question: string;
  description: string;
  category: string;
  mode: "free" | "staked";
  image: string;
  closesAt: string;
  minStake: number;
  rakeBps: number;
  perUserCap: number;
  rulesText: string;
  resolutionSourceUrl: string;
}

export interface PollData {
  polls: PollSnapshot[];
  exposure: PollExposure[];
  books: PollBooks;
}
