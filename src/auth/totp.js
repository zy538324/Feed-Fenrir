import speakeasy from "speakeasy";
import qrcode from "qrcode";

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
  return qrcode.toDataURL(otpauthUrl, { width: 220, margin: 2 });
}

export function verifyToken(secret, token) {
  return speakeasy.totp.verify({
    secret,
    encoding: "base32",
    token: String(token || "").replace(/\s/g, ""),
    window: 1,
  });
}
