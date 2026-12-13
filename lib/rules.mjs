// What the admin page is allowed to publish, and how.
//
// Plain JavaScript (only Node's own crypto), so the server routes use it
// and `npm test` checks it without any build step.
//
// The website's content.json has two parts the admin page edits:
//   events         every program, upcoming and past, as one list
//   planningGroup  { year, members: [{ title, first, last, honorary }] }
// Everything else in the file is left exactly as it is.

import { createHash } from "node:crypto";

/** The keys this admin page owns. Anything else it sends is ignored. */
export const OWNED_KEYS = ["events", "planningGroup"];

export const EVENT_FIELDS = [
  "date", "title", "time", "place", "description",
  "flyer", "flyerAlt", "signupUrl", "signupLabel",
];

// Generous limits, only there so a stuck key or a pasted document cannot
// fill the file.
const LIMITS = {
  date: 10, title: 200, time: 80, place: 300, description: 4000,
  flyer: 500, flyerAlt: 300, signupUrl: 500, signupLabel: 40,
};

/**
 * A short fingerprint of the events and the Planning Group. The page gets
 * it when it loads and sends it back with Publish; if the live file's
 * fingerprint has changed since, someone else published in between, and
 * publishing this page's copy would erase their changes, so it is refused.
 */
export function versionOf(content) {
  const c = content && typeof content === "object" ? content : {};
  return createHash("sha256")
    .update(JSON.stringify([c.events ?? null, c.planningGroup ?? null]))
    .digest("hex").slice(0, 16);
}

/** Today's date as YYYY-MM-DD in Massachusetts, wherever the server runs. */
export function todayIn(zone = "America/New_York", now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(now);
}

/** A real calendar date written YYYY-MM-DD. */
export function isDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s ?? ""));
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

/** Same rule the website uses for a link: only http(s) and mailto. */
export function isLink(s) {
  return /^(https?:\/\/|mailto:)\S+$/i.test(String(s ?? "").trim());
}

/** Same rule the website uses for a picture: a full http(s) address or a
 *  path on the site itself, starting with one slash. */
export function isImage(s) {
  const v = String(s ?? "").trim();
  return /^https?:\/\/\S+$/i.test(v) || /^\/[^/\s]\S*$/.test(v);
}

function text(v, max, keepLines = false) {
  let s = String(v ?? "").replace(/\r\n?/g, "\n");
  s = keepLines
    ? s.split("\n").map(l => l.trim()).join("\n").replace(/\n{3,}/g, "\n\n")
    : s.replace(/\s+/g, " ");
  return s.trim().slice(0, max);
}

/** One event with exactly the website's fields, all strings. */
export function cleanEvent(e) {
  const src = e && typeof e === "object" ? e : {};
  const out = {};
  for (const f of EVENT_FIELDS) out[f] = text(src[f], LIMITS[f], f === "description");
  return out;
}

/** One Planning Group member. */
export function cleanMember(m) {
  const src = m && typeof m === "object" ? m : {};
  return {
    title: text(src.title, 40),
    first: text(src.first, 80),
    last: text(src.last, 80),
    honorary: src.honorary === true,
  };
}

const collator = new Intl.Collator("en", { sensitivity: "base" });

/** A to Z by last name, then first name: the order the website shows. */
export function sortMembers(list) {
  return [...list].sort((a, b) =>
    collator.compare(a.last, b.last) || collator.compare(a.first, b.first));
}

/** The members, cleaned, without empty rows, in website order. */
export function cleanMembers(list) {
  return sortMembers((Array.isArray(list) ? list : []).map(cleanMember)
    .filter(m => m.first || m.last));
}

function sameMembers(a, b) {
  return JSON.stringify(cleanMembers(a)) === JSON.stringify(cleanMembers(b));
}

/** Problems with one event, in plain words. Empty when it is fine. */
export function eventProblems(e) {
  const name = e.title ? `“${e.title}”` : "An event with no title";
  const out = [];
  if (!e.title) out.push(`${name} needs a title.`);
  if (!isDate(e.date)) out.push(`${name} needs a date.`);
  if (e.flyer && !isImage(e.flyer)) out.push(`${name}: the flyer must be an uploaded image or a full https:// address.`);
  if (e.signupUrl && !isLink(e.signupUrl)) out.push(`${name}: the sign-up link must start with https://.`);
  return out;
}

/**
 * Past events are the group's record on the Past events page, so the admin
 * page may fix their wording but never remove them. Returns the live past
 * events that are missing from `incoming`, matched by date (the editor
 * locks a past event's date).
 */
export function removedPast(liveEvents, incomingEvents, today) {
  const have = new Map();
  for (const e of incomingEvents) have.set(e.date, (have.get(e.date) ?? 0) + 1);
  const missing = [];
  for (const e of (Array.isArray(liveEvents) ? liveEvents : []).map(cleanEvent)) {
    if (!isDate(e.date) || e.date >= today) continue;
    const n = have.get(e.date) ?? 0;
    if (n > 0) have.set(e.date, n - 1);
    else missing.push(e);
  }
  return missing;
}

/**
 * Build the file to publish from what is live right now and what the admin
 * sent. Only `events` and `planningGroup` come from the admin; every other
 * key is copied from the live file.
 *
 *   today  YYYY-MM-DD in Massachusetts
 *   year   this year in Massachusetts
 *
 * The Planning Group heading's year becomes this year when the list of
 * names changes, or when the admin ticks "this list is current"
 * (planningGroup.year sent as this year). Otherwise it stays as it was.
 */
export function buildPublish(live, incoming, today, year) {
  const base = live && typeof live === "object" ? live : {};
  const sent = incoming && typeof incoming === "object" ? incoming : {};
  const problems = [];
  const out = { ...base };

  if (Array.isArray(sent.events)) {
    const events = sent.events.map(cleanEvent)
      // A card left completely blank is dropped rather than refused.
      .filter(e => EVENT_FIELDS.some(f => e[f]));
    for (const e of events) problems.push(...eventProblems(e));
    for (const e of removedPast(base.events, events, today)) {
      problems.push(`“${e.title || e.date}” is a past event, and past events can’t be removed.`);
    }
    out.events = [...events].sort((a, b) => a.date.localeCompare(b.date));
  }

  if (sent.planningGroup && typeof sent.planningGroup === "object") {
    const livePg = base.planningGroup && typeof base.planningGroup === "object" ? base.planningGroup : {};
    const members = cleanMembers(sent.planningGroup.members);
    if (!members.length) problems.push("The Planning Group needs at least one name.");
    const changed = !sameMembers(livePg.members, members);
    const confirmed = Number(sent.planningGroup.year) === year;
    const liveYear = Number(livePg.year) || year;
    out.planningGroup = { year: changed || confirmed ? year : liveYear, members };
  }

  return { content: out, problems };
}
