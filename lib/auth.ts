import crypto from "crypto";

/**
 * Signing in.
 *
 * WWIAG's Planning Group works as one board, so there is one shared
 * password (ADMIN_PASSWORD) rather than ICB's two-stage, one-per-section
 * setup. Signing in returns a token the browser keeps and sends with every
 * request: "<issued>.<signature>", where the signature is an HMAC of the
 * issue time made with TOKEN_SECRET. Nobody can make a valid token without
 * TOKEN_SECRET, and a token stops working after MAX_AGE_DAYS, or at once
 * for everyone when TOKEN_SECRET is changed.
 */

const PREFIX = "wwiag-admin-v1";
const MAX_AGE_DAYS = 30;

export function isConfigured() {
  return Boolean(process.env.ADMIN_PASSWORD && process.env.TOKEN_SECRET);
}

function sign(issued: string) {
  return crypto.createHmac("sha256", process.env.TOKEN_SECRET ?? "")
    .update(`${PREFIX}:${issued}`).digest("hex");
}

/** Compare two strings in constant time, whatever their lengths. */
function sameText(a: string, b: string) {
  const ha = crypto.createHash("sha256").update(a).digest();
  const hb = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

export function isPassword(password: unknown) {
  const real = process.env.ADMIN_PASSWORD ?? "";
  return Boolean(real) && typeof password === "string" && sameText(password, real);
}

export function newToken(now = Date.now()) {
  const issued = String(Math.floor(now / 1000));
  return `${issued}.${sign(issued)}`;
}

export function isValidToken(token: string | null | undefined, now = Date.now()) {
  if (!token || !isConfigured()) return false;
  const m = /^(\d{9,12})\.([0-9a-f]{64})$/.exec(token);
  if (!m) return false;
  if (!sameText(m[2], sign(m[1]))) return false;
  const age = now / 1000 - Number(m[1]);
  // A little slack for clocks; nothing from the future, nothing too old.
  return age > -300 && age < MAX_AGE_DAYS * 86400;
}

/** The token sent as "Authorization: Bearer <token>". */
export function tokenOf(req: Request) {
  return (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
}

export function isSignedIn(req: Request) {
  return isValidToken(tokenOf(req));
}

/**
 * Slow down password guessing: after 10 wrong passwords from one address in
 * 15 minutes, refuse for the rest of that window. This lives in the
 * server's memory, so on Vercel it only covers one running copy of the app,
 * but it turns a fast guessing script into a slow one.
 */
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS = 10;
const fails = new Map<string, { count: number; since: number }>();

export function clientAddress(req: Request) {
  return (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "local";
}

export function isLockedOut(addr: string, now = Date.now()) {
  const f = fails.get(addr);
  if (!f) return false;
  if (now - f.since > WINDOW_MS) { fails.delete(addr); return false; }
  return f.count >= MAX_FAILS;
}

export function noteFailure(addr: string, now = Date.now()) {
  const f = fails.get(addr);
  if (!f || now - f.since > WINDOW_MS) fails.set(addr, { count: 1, since: now });
  else f.count += 1;
}

export function clearFailures(addr: string) {
  fails.delete(addr);
}
