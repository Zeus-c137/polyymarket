/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Markets — the entry surface. The feed is the product: every open poll, its
 * live odds and where the pool stands. The old home blocks (balance card,
 * bots, milestones) belong to their own tabs and are not repeated here.
 */
import React from "react";
import type { UserProfile } from "../types";
import MarketsView from "./MarketsView";

interface DashboardViewProps {
  profile: UserProfile;
  siteConfig?: any;
  onNavigateToDeposit: () => void;
}

export default function DashboardView({ profile, siteConfig, onNavigateToDeposit }: DashboardViewProps) {
  return (
    <div className="w-full">
      <MarketsView
        userProfile={profile}
        siteConfig={siteConfig}
        initialView="markets"
        onNavigateToDeposit={onNavigateToDeposit}
      />
    </div>
  );
}
