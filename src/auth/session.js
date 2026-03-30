const COOKIE_NAME = "nf.sid";
const COOKIE_TTL_SECONDS = 8 * 60 * 60;
const encoder = new TextEncoder();

let cachedSecret = null;
let cachedKeyPromise = null;

function toBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(value) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4 || 4)) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function getHmacKey(secret) {
  if (!secret) throw new Error("SESSION_SECRET is not configured");
  if (secret !== cachedSecret) {
    cachedSecret = secret;
    cachedKeyPromise = crypto.subtle.importKey(
      "raw",
      encoder.encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign", "verify"],
    );
  }
  return cachedKeyPromise;
}

function parseCookieHeader(header) {
  return Object.fromEntries(
    (header || "")
      .split(";")
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const [name, ...rest] = part.split("=");
        return [name, rest.join("=")];
      }),
  );
}

export async function readSession(request, secret) {
  const cookies = parseCookieHeader(request.headers.get("Cookie"));
  const token = cookies[COOKIE_NAME];
  if (!token) return null;

  const [payloadPart, signaturePart] = token.split(".");
  if (!payloadPart || !signaturePart) return null;

  const key = await getHmacKey(secret);
  const valid = await crypto.subtle.verify(
    "HMAC",
    key,
    fromBase64Url(signaturePart),
    encoder.encode(payloadPart),
  );
  if (!valid) return null;

  const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(payloadPart)));
  if (!payload?.exp || payload.exp < Date.now()) return null;
  return payload;
}

function cookieFlags({ secure = true } = {}) {
  return [
    "Path=/",
    "HttpOnly",
    secure ? "Secure" : null,
    "SameSite=Lax",
  ]
    .filter(Boolean)
    .join("; ");
}

export async function createSessionCookie(secret, session, options = {}) {
  const payload = {
    userId: session.userId,
    displayName: session.displayName,
    mfaVerified: Boolean(session.mfaVerified),
    mfaStage: session.mfaStage || (session.mfaVerified ? "complete" : "verify"),
    exp: Date.now() + COOKIE_TTL_SECONDS * 1000,
  };
  const payloadPart = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const key = await getHmacKey(secret);
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(payloadPart));
  const token = `${payloadPart}.${toBase64Url(new Uint8Array(signature))}`;
  return `${COOKIE_NAME}=${token}; ${cookieFlags(options)}; Max-Age=${COOKIE_TTL_SECONDS}`;
}

export function clearSessionCookie(options = {}) {
  return `${COOKIE_NAME}=; ${cookieFlags(options)}; Max-Age=0`;
}
