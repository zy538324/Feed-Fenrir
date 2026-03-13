// src/auth/middleware.js
// Express middleware that protects all routes behind login + MFA.

const PUBLIC_PATHS = [
  '/auth/login',
  '/auth/mfa',
  '/auth/mfa-setup',
  '/auth/logout',
];

/**
 * requireAuth — attach to app before any API/static routes.
 * Allows through: public auth paths, and static assets needed by the login page.
 */
export function requireAuth(req, res, next) {
  // Always allow the auth routes themselves
  if (PUBLIC_PATHS.some(p => req.path.startsWith(p))) return next();

  // Allow login/mfa page assets (CSS fonts loaded by the login page)
  if (req.path.startsWith('/fonts') || req.path.startsWith('/favicon')) return next();

  const sess = req.session;

  // Not logged in at all
  if (!sess?.userId) {
    if (req.path.startsWith('/api/')) {
      return res.status(401).json({ ok: false, error: 'Unauthorised' });
    }
    return res.redirect('/auth/login');
  }

  // Logged in but MFA not yet verified this session
  if (!sess.mfaVerified) {
    if (req.path.startsWith('/api/')) {
      return res.status(401).json({ ok: false, error: 'MFA required' });
    }
    return res.redirect('/auth/mfa');
  }

  next();
}
