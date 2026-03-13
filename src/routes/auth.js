// src/routes/auth.js
import { Router }       from 'express';
import bcrypt           from 'bcryptjs';
import { USERS }        from '../auth/users.js';
import { generateSecret, generateQRDataURL, verifyToken } from '../auth/totp.js';
import pool             from '../db/pool.js';

const router = Router();

// ── Helpers ──────────────────────────────────────────────────────────────────
function findUser(username) {
  return USERS.find(u => u.username.toLowerCase() === username.toLowerCase()) || null;
}

async function getMfaSecret(username) {
  const { rows } = await pool.query(
    'SELECT totp_secret, verified FROM mfa_secrets WHERE username = $1', [username]
  );
  return rows[0] || null;
}

async function saveMfaSecret(username, secret) {
  await pool.query(
    `INSERT INTO mfa_secrets (username, totp_secret, verified)
     VALUES ($1, $2, FALSE)
     ON CONFLICT (username) DO UPDATE SET totp_secret = $2, verified = FALSE`,
    [username, secret]
  );
}

async function markMfaVerified(username) {
  await pool.query(
    'UPDATE mfa_secrets SET verified = TRUE WHERE username = $1', [username]
  );
}

// ── GET /auth/login ───────────────────────────────────────────────────────────
router.get('/login', (req, res) => {
  if (req.session?.userId && req.session?.mfaVerified) return res.redirect('/');
  res.sendFile('login.html', { root: process.cwd() + '/public/auth' });
});

// ── POST /auth/login ──────────────────────────────────────────────────────────
router.post('/login', async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password)
    return res.status(400).json({ ok: false, error: 'Username and password required' });

  const user = findUser(username);
  // Constant-time compare even on miss (prevent user enumeration timing)
  const hashToCheck = user?.hash || '$2a$12$invalidhashpaddinginvalidhashpa';
  const valid = await bcrypt.compare(password, hashToCheck);

  if (!user || !valid)
    return res.status(401).json({ ok: false, error: 'Invalid username or password' });

  // Regenerate session on login to prevent fixation
  req.session.regenerate(async err => {
    if (err) return res.status(500).json({ ok: false, error: 'Session error' });

    req.session.userId      = user.username;
    req.session.displayName = user.displayName;
    req.session.mfaVerified = false;

    // Check if this user has already set up and verified MFA
    const mfa = await getMfaSecret(user.username);
    if (mfa?.verified) {
      req.session.save(() => res.json({ ok: true, next: '/auth/mfa' }));
    } else {
      req.session.save(() => res.json({ ok: true, next: '/auth/mfa-setup' }));
    }
  });
});

// ── GET /auth/mfa-setup ───────────────────────────────────────────────────────
router.get('/mfa-setup', async (req, res) => {
  if (!req.session?.userId) return res.redirect('/auth/login');
  if (req.session?.mfaVerified) return res.redirect('/');
  res.sendFile('mfa-setup.html', { root: process.cwd() + '/public/auth' });
});

// ── GET /auth/mfa-setup/qr ────────────────────────────────────────────────────
// Returns the QR code data URI and the manual entry key for the setup page.
router.get('/mfa-setup/qr', async (req, res) => {
  if (!req.session?.userId) return res.status(401).json({ ok: false });

  const username = req.session.userId;
  const { base32, otpauth } = generateSecret(username);
  await saveMfaSecret(username, base32);

  const qrDataUrl = await generateQRDataURL(otpauth);
  res.json({ ok: true, qr: qrDataUrl, manual: base32 });
});

// ── POST /auth/mfa-setup/verify ───────────────────────────────────────────────
router.post('/mfa-setup/verify', async (req, res) => {
  if (!req.session?.userId) return res.status(401).json({ ok: false });

  const { token } = req.body || {};
  const mfa = await getMfaSecret(req.session.userId);
  if (!mfa) return res.status(400).json({ ok: false, error: 'No MFA secret found. Reload the setup page.' });

  const valid = verifyToken(mfa.totp_secret, token);
  if (!valid) return res.status(401).json({ ok: false, error: 'Invalid code — check your authenticator app and try again.' });

  await markMfaVerified(req.session.userId);
  req.session.mfaVerified = true;
  req.session.save(() => res.json({ ok: true, next: '/' }));
});

// ── GET /auth/mfa ─────────────────────────────────────────────────────────────
router.get('/mfa', (req, res) => {
  if (!req.session?.userId) return res.redirect('/auth/login');
  if (req.session?.mfaVerified) return res.redirect('/');
  res.sendFile('mfa.html', { root: process.cwd() + '/public/auth' });
});

// ── POST /auth/mfa ────────────────────────────────────────────────────────────
router.post('/mfa', async (req, res) => {
  if (!req.session?.userId) return res.status(401).json({ ok: false });

  const { token } = req.body || {};
  const mfa = await getMfaSecret(req.session.userId);
  if (!mfa?.verified)
    return res.status(400).json({ ok: false, error: 'MFA not set up for this account.' });

  const valid = verifyToken(mfa.totp_secret, token);
  if (!valid)
    return res.status(401).json({ ok: false, error: 'Invalid code. Try again.' });

  req.session.mfaVerified = true;
  req.session.save(() => res.json({ ok: true, next: '/' }));
});

// ── POST /auth/logout ─────────────────────────────────────────────────────────
router.post('/logout', (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('connect.sid');
    res.json({ ok: true });
  });
});

export default router;
