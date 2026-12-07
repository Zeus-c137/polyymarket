"use client";

import { useEffect, useState } from "react";
import AdminPollsPage from "./AdminPollsPage";
import AdminPollEditor from "./AdminPollEditor";
import AdminPollDetail from "./AdminPollDetail";
import AdminPollAnalytics from "./AdminPollAnalytics";
import AdminPollSettings from "./AdminPollSettings";

function currentPath(): string {
  const hash = window.location.hash;
  if (hash.startsWith("#/admin/polls")) return hash.slice("#/admin".length);
  return "";
}

export default function AdminMarkets() {
  const [path, setPath] = useState(currentPath);

  useEffect(() => {
    const onHash = () => setPath(currentPath());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  if (path === "/polls/new" || path === "/polls/new/") return <AdminPollEditor pollId={null} />;
  if (path === "/polls/analytics") return <AdminPollAnalytics />;
  if (path === "/polls/settings") return <AdminPollSettings />;

  const edit = path.match(/^\/polls\/([^/]+)\/edit\/?$/);
  if (edit) return <AdminPollEditor pollId={decodeURIComponent(edit[1])} />;

  const detail = path.match(/^\/polls\/([^/]+)\/?$/);
  if (detail) return <AdminPollDetail pollId={decodeURIComponent(detail[1])} />;

  return <AdminPollsPage />;
}
