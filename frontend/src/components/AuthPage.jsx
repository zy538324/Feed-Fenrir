import React, { useState } from "react";
import { useAuth } from "../AuthContext";
import { formatApiErrorDetail } from "../api";

export default function AuthPage() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState("login");   // "login" | "register"
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      if (mode === "login") {
        await login(email.trim(), password);
      } else {
        await register(email.trim(), password, displayName.trim() || undefined);
      }
    } catch (err) {
      setError(formatApiErrorDetail(err.response?.data?.detail) || err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-shell" data-testid="auth-shell">
      <form className="auth-card" onSubmit={submit} data-testid="auth-form">
        <div className="auth-brand">
          <span style={{ color: "var(--accent)", fontSize: "1.1rem" }}>◢</span>
          <span>CyberFeed · Secure Access</span>
        </div>
        <h1 className="auth-title serif">
          {mode === "login" ? "Sign in to the desk" : "Create your desk"}
        </h1>
        <p className="auth-sub">
          {mode === "login"
            ? "Private briefing of curated cybersecurity intelligence."
            : "Pick a handle and start curating threat feeds."}
        </p>

        {error && (
          <div className="auth-error" data-testid="auth-error">{error}</div>
        )}

        {mode === "register" && (
          <div className="auth-field">
            <label htmlFor="display_name">Display name</label>
            <input
              id="display_name"
              type="text"
              autoComplete="nickname"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g. nightshift_analyst"
              data-testid="auth-display-name"
            />
          </div>
        )}

        <div className="auth-field">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@domain.com"
            data-testid="auth-email"
          />
        </div>

        <div className="auth-field">
          <label htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="At least 6 characters"
            data-testid="auth-password"
          />
        </div>

        <button
          type="submit"
          className="auth-submit"
          disabled={loading}
          data-testid="auth-submit"
        >
          {loading ? "..." : mode === "login" ? "Enter the desk" : "Create desk"}
        </button>

        <div className="auth-switch">
          {mode === "login" ? "No desk yet?" : "Already have one?"}
          <button
            type="button"
            onClick={() => { setMode(mode === "login" ? "register" : "login"); setError(""); }}
            data-testid="auth-switch"
          >
            {mode === "login" ? "Create one" : "Sign in"}
          </button>
        </div>
      </form>
    </div>
  );
}
