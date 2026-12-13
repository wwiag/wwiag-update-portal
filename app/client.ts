"use client";

/** Shared pieces for the two screens: the saved sign-in, talking to the
 *  server, the content types, dates, and shrinking a flyer before upload. */

const KEY = "wwiag_admin_token";

export const getToken = () => (typeof window === "undefined" ? "" : localStorage.getItem(KEY) ?? "");
export const setToken = (t: string) => localStorage.setItem(KEY, t);
export const clearToken = () => localStorage.removeItem(KEY);

export class SignedOut extends Error {}
export type ApiError = Error & { problems?: string[]; status?: number };

/** Call one of this app's own /api routes with the saved sign-in. */
export async function api<T = Record<string, unknown>>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken()}` },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  if (res.status === 401) { clearToken(); throw new SignedOut(); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || "Something went wrong. Please try again.") as ApiError;
    err.problems = Array.isArray(data.problems) ? data.problems : undefined;
    err.status = res.status;
    throw err;
  }
  return data as T;
}

/* ---------- Content (the same shapes as the website's content.json) ---------- */

export type Event = {
  date: string; title: string; time: string; place: string; description: string;
  flyer: string; flyerAlt: string; signupUrl: string; signupLabel: string;
};
export type Member = { title: string; first: string; last: string; honorary: boolean };
export type Content = {
  events: Event[];
  planningGroup: { year: number; members: Member[] };
  [key: string]: unknown;
};

export const blankEvent = (): Event => ({
  date: "", title: "", time: "", place: "", description: "",
  flyer: "", flyerAlt: "", signupUrl: "", signupLabel: "",
});
export const blankMember = (): Member => ({ title: "", first: "", last: "", honorary: false });

/** A change to one event: the fields that changed, or a function of the
 *  event as it is now (for changes that finish later, like an upload, so
 *  typing done in the meantime is kept). */
export type EventPatch = Partial<Event> | ((current: Event) => Partial<Event>);

/** Fill in any missing fields, so the editor never meets an undefined. */
export function normalise(c: Partial<Content>): Content {
  const events = (Array.isArray(c.events) ? c.events : []).map(e => ({ ...blankEvent(), ...e }));
  const pg = c.planningGroup ?? { year: new Date().getFullYear(), members: [] };
  const members = (Array.isArray(pg.members) ? pg.members : []).map(m => ({ ...blankMember(), ...m, honorary: m.honorary === true }));
  return { ...c, events, planningGroup: { year: Number(pg.year) || new Date().getFullYear(), members } };
}

/* ---------- Dates (YYYY-MM-DD, read as a local date like the website) ---------- */

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function parseDate(iso: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getMonth() === Number(m[2]) - 1 ? d : null;
}

/** "Sunday, November 29, 2026", as the website writes it. */
export function longDate(iso: string) {
  const d = parseDate(iso);
  return d ? `${DAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}` : "";
}

/** "Nov 29, 2026" */
export function shortDate(iso: string) {
  const d = parseDate(iso);
  return d ? `${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}, ${d.getFullYear()}` : "";
}

/** Same as the website: A to Z by last name, then first name. */
export function sortMembers(list: Member[]) {
  const c = new Intl.Collator("en", { sensitivity: "base" });
  return [...list].filter(m => m.first.trim() || m.last.trim())
    .sort((a, b) => c.compare(a.last.trim(), b.last.trim()) || c.compare(a.first.trim(), b.first.trim()));
}

export function displayName(m: Member) {
  return [m.title, m.first, m.last].map(s => s.trim()).filter(Boolean).join(" ") + (m.honorary ? "*" : "");
}

/* ---------- Flyers ---------- */

/**
 * Shrink a flyer before it is sent. A poster straight from a phone or a
 * design program can be 4 MB and 3,000 pixels tall; the website shows it
 * about 300 pixels wide. 1,400 pixels on the longest side stays sharp when
 * opened full size. Same approach as the ICB admin page.
 */
/** The most the server accepts (Vercel refuses requests over 4.5 MB). */
export const MAX_UPLOAD_BYTES = 3 * 1024 * 1024;

export async function prepareImage(file: File): Promise<{ dataUrl: string; contentType: string }> {
  const MAX_EDGE = 1400;
  const original = await new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(new Error("That file could not be read."));
    r.readAsDataURL(file);
  });
  // An animated GIF would lose its animation through a canvas.
  if (file.type === "image/gif") return { dataUrl: original, contentType: file.type };

  const img = await new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => rej(new Error("That file could not be opened as a picture."));
    i.src = original;
  });
  const scale = Math.min(1, MAX_EDGE / Math.max(img.width, img.height));
  const w = Math.round(img.width * scale), h = Math.round(img.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return { dataUrl: original, contentType: file.type };
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  // Flyers are pictures of a page, so JPEG is several times smaller than PNG.
  const dataUrl = canvas.toDataURL("image/jpeg", 0.86);
  const size = (d: string) => (d.split(",").pop() ?? "").length;
  if (scale === 1 && size(dataUrl) >= size(original)) return { dataUrl: original, contentType: file.type };
  return { dataUrl, contentType: "image/jpeg" };
}
