import { first, run } from "./d1.js";

export async function getMfaSecret(env, username) {
  return first(
    env,
    "SELECT totp_secret, verified FROM mfa_secrets WHERE username = ?",
    [username],
  );
}

export async function saveMfaSecret(env, username, secret) {
  return run(
    env,
    `INSERT INTO mfa_secrets (username, totp_secret, verified, created_at)
     VALUES (?, ?, 0, ?)
     ON CONFLICT(username) DO UPDATE
       SET totp_secret = excluded.totp_secret,
           verified = 0,
           created_at = excluded.created_at`,
    [username, secret, Date.now()],
  );
}

export async function markMfaVerified(env, username) {
  return run(
    env,
    "UPDATE mfa_secrets SET verified = 1 WHERE username = ?",
    [username],
  );
}
