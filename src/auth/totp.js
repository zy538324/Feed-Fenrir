// src/auth/totp.js
// Thin wrapper around speakeasy for TOTP (RFC 6238) operations.

import speakeasy from 'speakeasy';
import qrcode    from 'qrcode';

const APP_NAME = 'PalmerTech News';

/** Generate a new TOTP secret for a user */
export function generateSecret(username) {
  const secret = speakeasy.generateSecret({
    name:   `${APP_NAME} (${username})`,
    length: 20,
  });
  return {
    base32:  secret.base32,
    otpauth: secret.otpauth_url,
  };
}

/** Render the otpauth URL as a base64 PNG data URI for embedding in HTML */
export async function generateQRDataURL(otpauthUrl) {
  return qrcode.toDataURL(otpauthUrl, { width: 220, margin: 2 });
}

/** Verify a 6-digit TOTP token against a base32 secret. */
export function verifyToken(secret, token) {
  return speakeasy.totp.verify({
    secret,
    encoding: 'base32',
    token:    String(token).replace(/\s/g, ''),
    window:   1,   // allow 1 step drift (~30s) either side
  });
}
