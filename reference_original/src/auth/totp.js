import speakeasy from "speakeasy";
import qrcode from "qrcode";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const TOKEN_DIGITS = 6;
const STEP_SECONDS = 30;

export function generateSecret(username, appName = "PalmerTech News") {
  const secret = speakeasy.generateSecret({
    name: `${appName} (${username})`,
    length: 20,
  });

  return {
    base32: secret.base32,
    otpauth: secret.otpauth_url,
  };
}

export async function generateQRDataURL(otpauthUrl) {
  const svg = await qrcode.toString(otpauthUrl, {
    type: "svg",
    width: 220,
    margin: 2,
  });
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function decodeBase32(secret) {
  const clean = String(secret || "")
    .toUpperCase()
    .replace(/[^A-Z2-7]/g, "");

  let bits = 0;
  let value = 0;
  const bytes = [];

  for (const char of clean) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index === -1) continue;
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  return new Uint8Array(bytes);
}

async function generateTotp(secretBytes, counter) {
  const key = await crypto.subtle.importKey(
    "raw",
    secretBytes,
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"],
  );

  const buffer = new ArrayBuffer(8);
  const view = new DataView(buffer);
  const high = Math.floor(counter / 0x1_0000_0000);
  const low = counter % 0x1_0000_0000;
  view.setUint32(0, high);
  view.setUint32(4, low);

  const hmac = new Uint8Array(await crypto.subtle.sign("HMAC", key, buffer));
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  return String(code % 10 ** TOKEN_DIGITS).padStart(TOKEN_DIGITS, "0");
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let index = 0; index < a.length; index += 1) {
    mismatch |= a.charCodeAt(index) ^ b.charCodeAt(index);
  }
  return mismatch === 0;
}

export async function verifyToken(secret, token) {
  const normalized = String(token || "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(normalized)) return false;

  const secretBytes = decodeBase32(secret);
  if (!secretBytes.length) return false;

  const currentCounter = Math.floor(Date.now() / 1000 / STEP_SECONDS);
  for (let delta = -1; delta <= 1; delta += 1) {
    const candidate = await generateTotp(secretBytes, currentCounter + delta);
    if (timingSafeEqual(candidate, normalized)) return true;
  }

  return false;
}
