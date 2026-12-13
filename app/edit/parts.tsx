"use client";
import { useState } from "react";
import {
  api, prepareImage, longDate, shortDate, parseDate, displayName, sortMembers, MAX_UPLOAD_BYTES,
  type Event, type Member, type EventPatch,
} from "../client";

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.wwiag.org").replace(/\/+$/, "");

const isLink = (s: string) => /^(https?:\/\/|mailto:)\S+$/i.test(s.trim());
const isImage = (s: string) => /^https?:\/\/\S+$/i.test(s.trim()) || /^\/[^/\s]\S*$/.test(s.trim());

/** What is wrong with one event, for the checks before publishing. */
export function eventIssues(e: Event) {
  const out: string[] = [];
  const name = e.title.trim() ? `“${e.title.trim()}”` : "An event with no title";
  if (!e.title.trim()) out.push(`${name} needs a title.`);
  if (!parseDate(e.date)) out.push(`${name} needs a date.`);
  if (e.flyer.trim() && !isImage(e.flyer)) out.push(`${name}: the flyer address must start with https:// (or upload the image instead).`);
  if (e.signupUrl.trim() && !isLink(e.signupUrl)) out.push(`${name}: the sign-up link must start with https://.`);
  return out;
}

export const isBlank = (e: Event) => Object.values(e).every(v => !String(v).trim());

const Icon = {
  plus: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>,
  trash: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>,
  upload: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M5 20h14" /></svg>,
};
export { Icon };

/* ---------- One upcoming event ---------- */

export function EventCard({ ev, isNew, today, showErrors, onChange, onRemove }: {
  ev: Event;
  isNew: boolean;
  today: string;
  showErrors: boolean;
  onChange: (patch: EventPatch) => void;
  onRemove: () => void;
}) {
  const set = (field: keyof Event) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    onChange({ [field]: e.target.value });
  const past = parseDate(ev.date) && ev.date < today;
  const bad = (cond: boolean) => (showErrors && cond ? true : undefined);

  return (
    <article className={`card${isNew ? " card--new" : ""}`}>
      <div className="card__head">
        <div>
          <div className="card__when">{longDate(ev.date) || "No date yet"}{ev.time.trim() ? ` · ${ev.time.trim()}` : ""}</div>
          <h3 className={`card__title${ev.title.trim() ? "" : " is-empty"}`}>{ev.title.trim() || "New event"}</h3>
        </div>
        <button type="button" className="btn btn--danger" onClick={onRemove}>
          {Icon.trash}<span>Remove</span>
        </button>
      </div>

      <div className="card__fields">
        <label className="field">
          <span>Title</span>
          <input type="text" value={ev.title} onChange={set("title")} aria-invalid={bad(!ev.title.trim())}
            placeholder="Faith Symposium: Hope and Joy" />
        </label>

        <div className="row row--date">
          <label className="field">
            <span>Date</span>
            <input type="date" value={ev.date} onChange={set("date")} aria-invalid={bad(!parseDate(ev.date))} />
          </label>
          <label className="field">
            <span>Time <span className="opt">(optional)</span></span>
            <input type="text" value={ev.time} onChange={set("time")} placeholder="2:30 to 4:30 PM" />
          </label>
        </div>
        {past && (
          <p className="hint" style={{ marginTop: -8 }}>
            This date has already passed, so the event will go straight to the Past events page.
          </p>
        )}

        <label className="field">
          <span>Place <span className="opt">(optional)</span></span>
          <input type="text" value={ev.place} onChange={set("place")}
            placeholder="Weston Public Library, 87 School Street, Weston, MA" />
        </label>

        <label className="field">
          <span>Description <span className="opt">(optional)</span></span>
          <textarea value={ev.description} onChange={set("description")} rows={4} />
          <small>A few sentences about the program. Each new line shows as its own line on the website.</small>
        </label>

        <div className="card__more">
          <h4>Flyer <span className="opt" style={{ fontWeight: 400, color: "var(--muted)" }}>(optional)</span></h4>
          <FlyerField ev={ev} onChange={onChange} showErrors={showErrors} />
        </div>

        <div className="card__more">
          <h4>Sign-up button <span className="opt" style={{ fontWeight: 400, color: "var(--muted)" }}>(optional)</span></h4>
          <div className="row row--2">
            <label className="field">
              <span>Link</span>
              <input type="url" inputMode="url" value={ev.signupUrl} onChange={set("signupUrl")}
                aria-invalid={bad(Boolean(ev.signupUrl.trim()) && !isLink(ev.signupUrl))}
                placeholder="https://forms.gle/…" />
              <small>A sign-up form, tickets or more information. Leave empty for no button.</small>
            </label>
            <label className="field">
              <span>Button text</span>
              <input type="text" value={ev.signupLabel} onChange={set("signupLabel")} placeholder="Sign up" maxLength={40} />
            </label>
          </div>
          {ev.signupUrl.trim() && (
            isLink(ev.signupUrl)
              ? <div className="hint">On the website: <span className="preview-btn" style={{ marginLeft: 8 }}>{ev.signupLabel.trim() || "Sign up"}</span></div>
              : <p className="bad">The link must start with https://</p>
          )}
        </div>
      </div>
    </article>
  );
}

/* ---------- Flyer: upload or paste an address ---------- */

function FlyerField({ ev, onChange, showErrors }: { ev: Event; onChange: (patch: EventPatch) => void; showErrors: boolean }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [broken, setBroken] = useState("");  // the address whose preview could not be loaded
  const [local, setLocal] = useState("");  // what was just uploaded, shown before the website updates
  const [pasting, setPasting] = useState(Boolean(ev.flyer) && !ev.flyer.startsWith("/images/"));
  const url = ev.flyer.trim();
  const src = local || (url.startsWith("/") ? SITE_URL + url : url);

  async function upload(file: File) {
    setErr("");
    if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) {
      setErr("Please choose a JPG, PNG, WebP or GIF picture. For a PDF flyer, save a page of it as a picture first.");
      return;
    }
    setBusy(true);
    try {
      const prepared = await prepareImage(file);
      const bytes = Math.floor(((prepared.dataUrl.split(",").pop() ?? "").length * 3) / 4);
      if (bytes > MAX_UPLOAD_BYTES) {
        setErr(`That picture is ${(Math.ceil(bytes / 104857.6) / 10).toFixed(1)} MB, and the most is 3 MB. Please save it smaller, or as a JPG, and try again.`);
        return;
      }
      const out = await api<{ path: string }>("/api/upload", {
        filename: file.name, contentType: prepared.contentType, data: prepared.dataUrl,
      });
      setLocal(prepared.dataUrl);
      // Read the event as it is now, so anything typed during the upload stays.
      onChange(cur => ({
        flyer: out.path,
        flyerAlt: cur.flyerAlt || (cur.title.trim() ? `Flyer for ${cur.title.trim()}` : ""),
      }));
    } catch (e) {
      setErr(e instanceof Error ? e.message : "The upload failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flyer">
      <div className="flyer__thumb">
        {url && isImage(url) && broken !== src
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={src} alt="" onError={() => setBroken(src)} />
          : <span>{url ? "No preview yet" : "No flyer"}</span>}
      </div>
      <div style={{ display: "grid", gap: 10 }}>
        <div className="flyer__btns">
          <label className="btn btn--quiet" aria-disabled={busy} style={{ cursor: busy ? "wait" : "pointer" }}>
            {Icon.upload}<span>{busy ? "Uploading…" : url ? "Replace picture" : "Choose a picture"}</span>
            <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" disabled={busy}
              onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) upload(f); }} />
          </label>
          {url && (
            <button type="button" className="btn btn--danger"
              onClick={() => { onChange({ flyer: "", flyerAlt: "" }); setLocal(""); setErr(""); }}>
              Remove flyer
            </button>
          )}
        </div>
        <small className="hint">JPG, PNG, WebP or GIF. Big pictures are made smaller for you. It is saved to the website straight away and shows there about a minute after you publish.</small>
        {local && !err && <p className="okay">Uploaded. Publish to show it on the website.</p>}
        {err && <p className="bad" role="alert">{err}</p>}
        {url && (
          <label className="field">
            <span>Describe the flyer <span className="opt">(for people using screen readers)</span></span>
            <input type="text" value={ev.flyerAlt} onChange={e => onChange({ flyerAlt: e.target.value })}
              placeholder={ev.title.trim() ? `Flyer for ${ev.title.trim()}` : "Flyer for the program"} />
          </label>
        )}
        {!pasting && !url && (
          <button type="button" className="hint" onClick={() => setPasting(true)}
            style={{ background: "none", border: 0, padding: 0, textAlign: "left", cursor: "pointer", textDecoration: "underline" }}>
            Or use a picture that is already online
          </button>
        )}
        {(pasting || (url && !url.startsWith("/images/"))) && (
          <label className="field">
            <span>Picture address</span>
            <input type="url" inputMode="url" value={ev.flyer} onChange={e => onChange({ flyer: e.target.value })}
              aria-invalid={showErrors && url && !isImage(url) ? true : undefined}
              placeholder="https://…" />
          </label>
        )}
      </div>
    </div>
  );
}

/* ---------- One past event: wording only ---------- */

export function PastEvent({ ev, onChange }: { ev: Event; onChange: (patch: EventPatch) => void }) {
  const set = (field: keyof Event) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    onChange({ [field]: e.target.value });
  return (
    <details>
      <summary>
        <span className="d">{shortDate(ev.date)}</span>
        <span className="t">{ev.title || "(no title)"}</span>
        <span className="e">Edit</span>
      </summary>
      <div className="card__fields">
        <p className="hint">{longDate(ev.date)}. The date of a past event can’t be changed.</p>
        <label className="field">
          <span>Title</span>
          <input type="text" value={ev.title} onChange={set("title")} />
        </label>
        <div className="row row--2">
          <label className="field">
            <span>Time</span>
            <input type="text" value={ev.time} onChange={set("time")} />
          </label>
          <label className="field">
            <span>Place</span>
            <input type="text" value={ev.place} onChange={set("place")} />
          </label>
        </div>
        <label className="field">
          <span>Description</span>
          <textarea value={ev.description} onChange={set("description")} rows={5} />
          <small>On the Past events page this shows as text only, without the flyer or button.</small>
        </label>
      </div>
    </details>
  );
}

/* ---------- Planning Group ---------- */

export function PeopleEditor({ rows, onChange, onAdd, onRemove }: {
  rows: { key: string; m: Member }[];
  onChange: (key: string, next: Member) => void;
  onAdd: () => void;
  onRemove: (key: string) => void;
}) {
  return (
    <div className="people">
      <div className="people__head" aria-hidden="true">
        <span>Title <span className="opt">(Rev., Dr.)</span></span><span>First name</span><span>Last name</span><span>Honorary</span>
      </div>
      {rows.map(({ key, m }) => {
        const set = (field: "title" | "first" | "last") => (e: React.ChangeEvent<HTMLInputElement>) =>
          onChange(key, { ...m, [field]: e.target.value });
        return (
          <div className="person" key={key}>
            <label className="p-title">
              <span className="plabel">Title</span>
              <input type="text" value={m.title} onChange={set("title")} aria-label="Title (optional), such as Rev. or Dr." />
            </label>
            <label className="p-first">
              <span className="plabel">First name</span>
              <input type="text" value={m.first} onChange={set("first")} aria-label="First name" />
            </label>
            <label className="p-last">
              <span className="plabel">Last name</span>
              <input type="text" value={m.last} onChange={set("last")} aria-label="Last name" />
            </label>
            <div className="p-actions">
            <label className="check">
              <input type="checkbox" checked={m.honorary} onChange={e => onChange(key, { ...m, honorary: e.target.checked })}
                aria-label={`${displayName({ ...m, honorary: false }) || "This person"} is an honorary member`} />
              <span className="only-phone">Honorary</span>
            </label>
            <button type="button" className="btn btn--danger" onClick={() => onRemove(key)}
              aria-label={`Remove ${displayName(m) || "this row"}`} title="Remove">
              {Icon.trash}
            </button>
            </div>
          </div>
        );
      })}
      <button type="button" className="btn btn--quiet" onClick={onAdd} style={{ justifySelf: "start" }}>
        {Icon.plus}<span>Add a person</span>
      </button>
    </div>
  );
}

/** How the list will read on the Our structure page. */
export function PeoplePreview({ members, year }: { members: Member[]; year: number }) {
  const sorted = sortMembers(members);
  return (
    <div className="card" style={{ background: "var(--bg-soft)" }}>
      <p className="hint" style={{ fontWeight: 600 }}>How it will look on the website, A to Z by last name</p>
      <p className="heading-preview" style={{ marginTop: 10 }}>The following are members of the Planning Group for {year}</p>
      <ul className="names">
        {sorted.map((m, i) => <li key={i}>{displayName(m)}</li>)}
      </ul>
      {sorted.some(m => m.honorary) && <p className="hint" style={{ marginTop: 10 }}>*Honorary Members</p>}
    </div>
  );
}
