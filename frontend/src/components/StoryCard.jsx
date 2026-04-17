import React from "react";
import { formatDate, formatRelative, isFresh } from "../constants";

export default function StoryCard({ article, onOpen, bookmarked, onToggleBookmark }) {
  const fresh = isFresh(article);
  return (
    <article
      className="story-card"
      data-sev={article.severity || ""}
      data-testid={`story-card-${article.id}`}
      onClick={(e) => {
        if (e.target.closest(".story-button") || e.target.closest(".bookmark-btn")
            || e.target.closest("a")) return;
        onOpen(article);
      }}
    >
      <div className="story-header">
        <div className="story-meta">
          <span className="feed-label">{article.feed_name}</span>
          <span>{formatDate(article.pub_date, { day: "2-digit", month: "short",
                                                hour: "2-digit", minute: "2-digit" })}</span>
        </div>
        {article.image_url ? (
          <img
            className="story-image"
            src={article.image_url}
            alt={article.title}
            loading="lazy"
            onError={(e) => { e.currentTarget.classList.add("hidden"); }}
          />
        ) : null}
        <h3 className="story-title">{article.title}</h3>
      </div>

      {article.description && (
        <p className="story-desc">{article.description}</p>
      )}

      <div className="chip-row">
        {article.severity && (
          <span className={`sev-chip ${article.severity}`}>{article.severity}</span>
        )}
        {(article.cves || []).slice(0, 3).map((c) => (
          <span key={c} className="cve-chip">{c}</span>
        ))}
        {fresh && <span className="fresh-chip">Fresh · {formatRelative(article.pub_date)}</span>}
      </div>

      <div className="story-actions">
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <button
            type="button"
            className={`bookmark-btn ${bookmarked ? "active" : ""}`}
            onClick={(e) => { e.stopPropagation(); onToggleBookmark(article); }}
            title={bookmarked ? "Remove bookmark" : "Bookmark"}
            data-testid={`bookmark-toggle-${article.id}`}
          >
            {bookmarked ? "★" : "☆"}
          </button>
          <a
            className="source-link"
            href={article.link}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            data-testid={`source-link-${article.id}`}
          >
            Source ↗
          </a>
        </div>
        <button
          type="button"
          className="story-button"
          onClick={(e) => { e.stopPropagation(); onOpen(article); }}
          data-testid={`open-story-${article.id}`}
        >
          Read brief
        </button>
      </div>
    </article>
  );
}
