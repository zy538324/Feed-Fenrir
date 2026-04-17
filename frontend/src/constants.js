export const CATEGORY_LABELS = {
  vulnerabilities: "Vulnerabilities",
  threats: "Threats & Breaches",
  industry: "Industry & Analysis",
  detections: "Detections & Research",
};

export const CATEGORY_ORDER = ["vulnerabilities", "threats", "industry", "detections"];

export function formatDate(timestamp, options = {}) {
  if (!timestamp) return "Unknown time";
  return new Date(Number(timestamp)).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    ...options,
  });
}

export function formatRelative(timestamp) {
  if (!timestamp) return "never";
  const diff = Math.max(0, Math.floor((Date.now() - Number(timestamp)) / 1000));
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

export function isFresh(article) {
  return article.pub_date && Date.now() - Number(article.pub_date) < 90 * 60 * 1000;
}
