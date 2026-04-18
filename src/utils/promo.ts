import crypto from "crypto";

export function makePromoCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 6; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return `MAMB-${s}`;
}

export function makePromoV2(promoCode: string, secret: string): string {
  const base = Buffer.from(promoCode).toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(base).digest("base64url").slice(0, 10);
  return `v2_${base}.${sig}`;
}

export function makeQrToken(promoV2: string): string {
  return crypto.createHash("sha256").update(promoV2).digest("base64url").slice(0, 22);
}
