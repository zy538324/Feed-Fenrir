import React, { useEffect } from "react";
import { formatDate } from "../constants";

export default function ReaderModal({ article, onClose }) {
  useEffect(() => {
    if (!article) return;
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [article, onClose]);

  if (!article) return null;
  const meta = [];
  if (article.author) meta.push(`By ${article.author}`);
  if (article.pub_date) meta.push(formatDate(article.pub_date));

  return (
    <div
      className="modal-overlay open"
      role="dialog"
      aria-modal="true"
      onClick={(e) => { if (e.target.classList.contains("modal-overlay")) onClose(); }}
      data-testid="reader-modal"
    >
      <article className="reader-modal">
        <button
          className="modal-close"
          onClick={onClose}
          aria-label="Close article"
          data-testid="modal-close"
        >
          ×
        </button>
        {article.image_url && (
          <img className="modal-image" src={article.image_url} alt={article.title} />
        )}
        <div className="modal-head">
          <div className="modal-source">{article.feed_name}</div>
          <h2 className="modal-title">{article.title}</h2>
          <div className="modal-meta">
            {meta.map((m, i) => <span key={i}>{m}</span>)}
            {article.severity && (
              <span className={`sev-chip ${article.severity}`}>{article.severity}</span>
            )}
            {(article.cves || []).map((c) => (
              <span key={c} className="cve-chip">{c}</span>
            ))}
          </div>
        </div>
        <div className="modal-fallback">
          <p>{article.description || "The full article preview isn't available — open the source to continue reading."}</p>
          <p>
            <a href={article.link} target="_blank" rel="noopener noreferrer">
              Read the full story at the source ↗
            </a>
          </p>
        </div>
      </article>
    </div>
  );
}
