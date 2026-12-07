export const pollsNav = {
  list: "#/admin/polls",
  new: "#/admin/polls/new",
  detail: (id: string) => `#/admin/polls/${encodeURIComponent(id)}`,
  edit: (id: string) => `#/admin/polls/${encodeURIComponent(id)}/edit`,
  analytics: "#/admin/polls/analytics",
  settings: "#/admin/polls/settings"
};

export function navigatePoll(path: string) {
  window.location.hash = path;
}
