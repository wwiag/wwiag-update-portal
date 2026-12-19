"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  api, getToken, clearToken, SignedOut, normalise, blankEvent, blankMember, sortMembers,
  type Content, type Event, type Member, type EventPatch, type ApiError,
} from "../client";
import {
  EventCard, PastEvent, PeopleEditor, PeoplePreview, eventIssues, isBlank, Icon,
} from "./parts";

type EventRow = { key: string; ev: Event; isNew: boolean; past: boolean };
type PersonRow = { key: string; m: Member };
type Loaded = { content: Content; mock: boolean; repo: string; today: string; site: string; version: string };

let counter = 0;
const nextKey = () => `k${++counter}`;

/** What gets sent to /api/publish, and what "unsaved changes" compares. */
function payload(events: EventRow[], people: PersonRow[], year: number) {
  return {
    events: events.map(r => r.ev).filter(e => !isBlank(e)),
    planningGroup: { year, members: people.map(r => r.m) },
  };
}

const sameNames = (a: Member[], b: Member[]) =>
  JSON.stringify(sortMembers(a).map(m => [m.title.trim(), m.first.trim(), m.last.trim(), m.honorary])) ===
  JSON.stringify(sortMembers(b).map(m => [m.title.trim(), m.first.trim(), m.last.trim(), m.honorary]));

export default function Editor() {
  const router = useRouter();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState("");
  const [events, setEvents] = useState<EventRow[]>([]);
  const [people, setPeople] = useState<PersonRow[]>([]);
  const [confirmYear, setConfirmYear] = useState(false);
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const [showErrors, setShowErrors] = useState(false);
  const [toast, setToast] = useState<{ text: string; kind: "ok" | "error" } | null>(null);
  const [conflict, setConflict] = useState(false);

  const signOut = useCallback(() => { clearToken(); router.replace("/"); }, [router]);

  /** Put a freshly loaded or published content file into the editor. */
  const take = useCallback((raw: Partial<Content>, info: Omit<Loaded, "content">) => {
    const content = normalise(raw);
    const ev = [...content.events].sort((a, b) => a.date.localeCompare(b.date))
      .map(e => ({ key: nextKey(), ev: e, isNew: false, past: Boolean(e.date) && e.date < info.today }));
    const pp = content.planningGroup.members.map(m => ({ key: nextKey(), m }));
    setLoaded({ content, ...info });
    setEvents(ev);
    setPeople(pp);
    setConfirmYear(false);
    setSaved(JSON.stringify(payload(ev, pp, content.planningGroup.year)));
    setProblems([]);
    setShowErrors(false);
    setConflict(false);
  }, []);

  const load = useCallback(async () => {
    setLoadError("");
    try {
      const data = await api<{ content: Content; mock: boolean; repo: string; today: string; site: string; version: string }>("/api/content");
      take(data.content, { mock: data.mock, repo: data.repo, today: data.today, site: data.site, version: data.version });
    } catch (e) {
      if (e instanceof SignedOut) { router.replace("/"); return; }
      setLoadError(e instanceof Error ? e.message : "Could not load the website's content.");
    }
  }, [router, take]);

  useEffect(() => {
    if (!getToken()) { router.replace("/"); return; }
    load();
  }, [load, router]);

  const thisYear = loaded ? Number(loaded.today.slice(0, 4)) : new Date().getFullYear();
  const savedYear = loaded?.content.planningGroup.year ?? thisYear;
  const namesChanged = loaded ? !sameNames(loaded.content.planningGroup.members, people.map(r => r.m)) : false;
  const headingYear = namesChanged || confirmYear ? thisYear : savedYear;

  const current = useMemo(
    () => JSON.stringify(payload(events, people, confirmYear ? thisYear : savedYear)),
    [events, people, confirmYear, thisYear, savedYear],
  );
  const dirty = Boolean(loaded) && current !== saved;

  // Warn before closing the tab with changes that are not published.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  const upcoming = events.filter(r => !r.past);
  const past = events.filter(r => r.past).sort((a, b) => b.ev.date.localeCompare(a.ev.date));

  function updateEvent(key: string, patch: EventPatch) {
    setEvents(list => list.map(r => (r.key === key
      ? { ...r, ev: { ...r.ev, ...(typeof patch === "function" ? patch(r.ev) : patch) } }
      : r)));
  }
  function addEvent() {
    const row = { key: nextKey(), ev: blankEvent(), isNew: true, past: false };
    setEvents(list => [row, ...list]);
    requestAnimationFrame(() => {
      document.querySelector<HTMLInputElement>(".card--new input[type=text]")?.focus();
    });
  }
  function removeEvent(row: EventRow) {
    const name = row.ev.title.trim() ? `“${row.ev.title.trim()}”` : "this event";
    if (isBlank(row.ev) || window.confirm(`Remove ${name}? It will disappear from the website when you publish.`)) {
      setEvents(list => list.filter(r => r.key !== row.key));
    }
  }

  async function publish() {
    if (!loaded) return;
    const issues = events.filter(r => !isBlank(r.ev)).flatMap(r => eventIssues(r.ev));
    if (!people.some(r => r.m.first.trim() || r.m.last.trim())) issues.push("The Planning Group needs at least one name.");
    setShowErrors(true);
    setProblems(issues);
    if (issues.length) {
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    setBusy(true);
    try {
      const out = await api<{ content: Content; unchanged?: boolean; version: string }>("/api/publish", {
        content: payload(events, people, headingYear),
        version: loaded.version,
      });
      take(out.content, { mock: loaded.mock, repo: loaded.repo, today: loaded.today, site: loaded.site, version: out.version });
      setToast({
        text: out.unchanged ? "Nothing had changed, so nothing was published." : "Published. The website will show the changes in a minute or two.",
        kind: "ok",
      });
    } catch (e) {
      if (e instanceof SignedOut) { router.replace("/"); return; }
      const err = e as ApiError;
      if (err.status === 409) { setConflict(true); window.scrollTo({ top: 0, behavior: "smooth" }); return; }
      if (err.problems?.length) { setProblems(err.problems); window.scrollTo({ top: 0, behavior: "smooth" }); }
      setToast({ text: err.message || "Publishing failed.", kind: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <header className="top">
        <div className="wrap top__in">
          <a className="brand" href={loaded?.site} target="_blank" rel="noopener">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-mark.svg" alt="" width={42} height={40} />
            <div><b>WWIAG</b><span>Website admin</span></div>
          </a>
          <nav className="top__links">
            {loaded && <a href={loaded.site} target="_blank" rel="noopener">View the website</a>}
            <button type="button" onClick={() => { if (!dirty || window.confirm("You have changes that are not published. Sign out anyway?")) signOut(); }}>
              Sign out
            </button>
          </nav>
        </div>
      </header>

      <main className="page">
        <div className="wrap">
          {!loaded && !loadError && <div className="loading">Loading the website’s content…</div>}

          {loadError && (
            <div className="notice notice--error" role="alert">
              <strong>Could not load the website’s content.</strong> {loadError}
              <div style={{ marginTop: 12 }}><button className="btn" onClick={load}>Try again</button></div>
            </div>
          )}

          {loaded && (
            <>
              <section className="intro">
                <h1>Update the website</h1>
                <p>Change anything below, then press Publish at the bottom. The website shows your changes about a minute later.</p>
                {loaded.mock && (
                  <div className="notice">
                    <strong>Practice copy.</strong> This admin page is not connected to the website yet, so you can
                    try everything but Publish will not change the website.
                  </div>
                )}
                {conflict && (
                  <div className="notice notice--error" role="alert">
                    <strong>Someone else published changes after you opened this page.</strong> So that their changes
                    aren’t erased, nothing was published. Load the latest version, then make your change again.
                    Loading it clears what you have typed here, so copy anything long first.
                    <div style={{ marginTop: 12 }}><button className="btn" onClick={load}>Load the latest version</button></div>
                  </div>
                )}
                {problems.length > 0 && (
                  <div className="notice notice--error" role="alert">
                    <strong>Please fix {problems.length === 1 ? "this" : "these"} before publishing:</strong>
                    <ul>{problems.map((p, i) => <li key={i}>{p}</li>)}</ul>
                  </div>
                )}
                <nav className="jump" aria-label="Sections">
                  <a href="#upcoming">Upcoming events</a>
                  <a href="#past">Past events</a>
                  <a href="#planning">Planning Group</a>
                </nav>
              </section>

              <section className="section" id="upcoming" aria-labelledby="upcoming-h">
                <div className="section__head">
                  <div>
                    <h2 id="upcoming-h">Upcoming events</h2>
                    <p>These show on the home page and the Programs page. The day after an event, it moves to the Past events page by itself.</p>
                  </div>
                  <button type="button" className="btn btn--solid" onClick={addEvent}>{Icon.plus}<span>Add an event</span></button>
                </div>
                <div className="section__body">
                  {upcoming.length === 0 && (
                    <div className="empty">
                      <h3>No upcoming events.</h3>
                      <p>The website says “No upcoming programs right now” and invites people to join the email list. Add an event to show it instead.</p>
                    </div>
                  )}
                  {upcoming.map(r => (
                    <EventCard key={r.key} ev={r.ev} isNew={r.isNew} today={loaded.today} site={loaded.site} showErrors={showErrors}
                      onChange={ev => updateEvent(r.key, ev)} onRemove={() => removeEvent(r)} />
                  ))}
                </div>
              </section>

              <section className="section" id="past" aria-labelledby="past-h">
                <div className="section__head">
                  <div>
                    <h2 id="past-h">Past events</h2>
                    <p>Events from 2025 on. They stay on the Past events page as the group’s record, so they can’t be removed, but you can fix their wording. Programs from 1988 to 2024 are part of the website itself.</p>
                  </div>
                </div>
                <div className="section__body">
                  {past.length === 0
                    ? <div className="empty"><p>No past events yet.</p></div>
                    : <div className="past">{past.map(r => <PastEvent key={r.key} ev={r.ev} onChange={ev => updateEvent(r.key, ev)} />)}</div>}
                </div>
              </section>

              <section className="section" id="planning" aria-labelledby="planning-h">
                <div className="section__head">
                  <div>
                    <h2 id="planning-h">Planning Group</h2>
                    <p>Shown on the Our structure page, sorted A to Z by last name automatically. Put the whole last name in the last name box, for example “Mendler de Suarez”.</p>
                  </div>
                </div>
                <div className="section__body">
                  <div className="card">
                    <PeopleEditor
                      rows={people}
                      onChange={(key, m) => setPeople(list => list.map(r => (r.key === key ? { ...r, m } : r)))}
                      onAdd={() => {
                        setPeople(list => [...list, { key: nextKey(), m: blankMember() }]);
                        requestAnimationFrame(() => {
                          const rows = document.querySelectorAll<HTMLInputElement>(".person .p-first input");
                          rows[rows.length - 1]?.focus();
                        });
                      }}
                      onRemove={key => setPeople(list => list.filter(r => r.key !== key))}
                    />
                  </div>
                  {savedYear < thisYear && !namesChanged && (
                    <label className="check card" style={{ minHeight: 0 }}>
                      <input type="checkbox" checked={confirmYear} onChange={e => setConfirmYear(e.target.checked)} />
                      <span>This list is right for {thisYear}. (The heading says {savedYear} until the list is changed or this is ticked.)</span>
                    </label>
                  )}
                  {namesChanged && savedYear < thisYear && (
                    <p className="hint">Because the list has changed, the heading will say {thisYear}.</p>
                  )}
                  <PeoplePreview members={people.map(r => r.m)} year={headingYear} />
                </div>
              </section>

              {!loaded.mock && <p className="where">Saves to GitHub: <code>{loaded.repo}</code></p>}
            </>
          )}
        </div>
      </main>

      {loaded && (
        <div className="bar">
          <div className="wrap bar__in">
            <p className="bar__state" aria-live="polite">
              {dirty ? <><b>You have changes</b> that are not on the website yet.</> : "Everything is published."}
            </p>
            <button type="button" className="btn btn--solid" onClick={publish} disabled={busy || !dirty}>
              {busy ? "Publishing…" : "Publish"}
            </button>
          </div>
        </div>
      )}

      {toast && <div className={`toast toast--${toast.kind}`} role="status">{toast.text}</div>}
    </>
  );
}
