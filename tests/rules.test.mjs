// npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  todayIn, isDate, isLink, isImage, cleanEvent, cleanMembers,
  removedPast, buildPublish, versionOf,
} from "../lib/rules.mjs";

const ev = (date, title, extra = {}) => ({ date, title, time: "", place: "", description: "", flyer: "", flyerAlt: "", signupUrl: "", signupLabel: "", ...extra });
const person = (first, last, extra = {}) => ({ title: "", first, last, honorary: false, ...extra });

const LIVE = {
  events: [ev("2025-02-23", "Winter Potluck"), ev("2026-11-29", "Faith Symposium")],
  planningGroup: { year: 2026, members: [person("Rukhsana", "Ahmed"), person("Janot", "Mendler de Suarez")] },
  somethingElse: { keep: true },
};

test("today is worked out in Massachusetts, not on the server's clock", () => {
  // 03:00 UTC on Jan 1 is still Dec 31 in Boston.
  assert.equal(todayIn("America/New_York", new Date("2027-01-01T03:00:00Z")), "2026-12-31");
  assert.equal(todayIn("America/New_York", new Date("2027-01-01T06:00:00Z")), "2027-01-01");
});

test("dates must be real calendar dates", () => {
  assert.ok(isDate("2026-02-28"));
  assert.ok(!isDate("2026-02-30"));
  assert.ok(!isDate("2026-2-3"));
  assert.ok(!isDate(""));
});

test("links and pictures follow the website's rules", () => {
  assert.ok(isLink("https://forms.gle/abc"));
  assert.ok(isLink("mailto:wwiagweb@gmail.com"));
  assert.ok(!isLink("javascript:alert(1)"));
  assert.ok(!isLink("www.example.org"));
  assert.ok(isImage("/images/events/2026-12-11-flyer.jpg"));
  assert.ok(isImage("https://example.org/flyer.png"));
  assert.ok(!isImage("//evil.example/x.png"));
  assert.ok(!isImage("javascript:alert(1)"));
});

test("an event keeps only the website's fields, as trimmed text", () => {
  const e = cleanEvent({ title: "  Talk \n here ", description: " Line one \r\n Line two ", extra: "x", date: "2026-12-20" });
  assert.equal(e.title, "Talk here");
  assert.equal(e.description, "Line one\nLine two");
  assert.equal(e.extra, undefined);
  assert.equal(e.flyer, "");
});

test("Planning Group: empty rows dropped, sorted by last name then first", () => {
  const out = cleanMembers([
    person("Raphael (Rob)", "Woods"), person("", ""), person("Farooq", "Mirza"),
    person("Farhana", "Mirza"), person("Janot", "Mendler de Suarez"),
  ]);
  assert.deepEqual(out.map(m => m.first), ["Janot", "Farhana", "Farooq", "Raphael (Rob)"]);
});

test("only events and the Planning Group change; other keys are copied from live", () => {
  const sent = { events: LIVE.events, planningGroup: LIVE.planningGroup, somethingElse: "hacked", newKey: 1 };
  const { content, problems } = buildPublish(LIVE, sent, "2026-12-11", 2026);
  assert.deepEqual(problems, []);
  assert.deepEqual(content.somethingElse, { keep: true });
  assert.equal(content.newKey, undefined);
});

test("a new event is added and the list comes out in date order", () => {
  const sent = { events: [ev("2027-03-07", "Spring Program"), ...LIVE.events] };
  const { content, problems } = buildPublish(LIVE, sent, "2026-12-11", 2026);
  assert.deepEqual(problems, []);
  assert.deepEqual(content.events.map(e => e.date), ["2025-02-23", "2026-11-29", "2027-03-07"]);
});

test("an upcoming event may be removed", () => {
  const live = { ...LIVE, events: [...LIVE.events, ev("2027-03-07", "Spring Program")] };
  const { problems } = buildPublish(live, { events: LIVE.events }, "2026-12-11", 2026);
  assert.deepEqual(problems, []);
});

test("a past event may be reworded but never removed", () => {
  const reworded = [ev("2025-02-23", "Winter Potluck Dinner"), LIVE.events[1]];
  assert.deepEqual(buildPublish(LIVE, { events: reworded }, "2026-12-11", 2026).problems, []);

  const { problems } = buildPublish(LIVE, { events: [LIVE.events[1]] }, "2026-12-11", 2026);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /Winter Potluck/);
  assert.deepEqual(removedPast(LIVE.events, [LIVE.events[1]].map(cleanEvent), "2026-12-11").map(e => e.date), ["2025-02-23"]);
});

test("an event that became past since the page was opened is protected too", () => {
  // Nov 29 is upcoming on Nov 28 and may be removed then; on Nov 30 it may not.
  assert.deepEqual(buildPublish(LIVE, { events: [LIVE.events[0]] }, "2026-11-28", 2026).problems, []);
  assert.equal(buildPublish(LIVE, { events: [LIVE.events[0]] }, "2026-11-30", 2026).problems.length, 1);
});

test("events need a title and a real date; links must be safe", () => {
  const sent = { events: [...LIVE.events,
    ev("2027-01-10", ""), ev("", "No date"),
    ev("2027-01-11", "Bad link", { signupUrl: "javascript:alert(1)" }),
    ev("2027-01-12", "Bad flyer", { flyer: "c:/Users/me/flyer.jpg" })] };
  const { problems } = buildPublish(LIVE, sent, "2026-12-11", 2026);
  assert.equal(problems.length, 4);
});

test("a completely blank event card is dropped, not refused", () => {
  const { content, problems } = buildPublish(LIVE, { events: [...LIVE.events, ev("", "")] }, "2026-12-11", 2026);
  assert.deepEqual(problems, []);
  assert.equal(content.events.length, 2);
});

test("Planning Group year: unchanged list keeps its year", () => {
  const { content } = buildPublish(LIVE, { planningGroup: { year: 2026, members: LIVE.planningGroup.members } }, "2027-01-05", 2027);
  assert.equal(content.planningGroup.year, 2026);
});

test("Planning Group year: a changed list takes this year", () => {
  const members = [...LIVE.planningGroup.members, person("Asif", "Razvi")];
  const { content } = buildPublish(LIVE, { planningGroup: { year: 2026, members } }, "2027-01-05", 2027);
  assert.equal(content.planningGroup.year, 2027);
  assert.deepEqual(content.planningGroup.members.map(m => m.last), ["Ahmed", "Mendler de Suarez", "Razvi"]);
});

test("Planning Group year: ticking 'current' takes this year without a change", () => {
  const { content } = buildPublish(LIVE, { planningGroup: { year: 2027, members: LIVE.planningGroup.members } }, "2027-01-05", 2027);
  assert.equal(content.planningGroup.year, 2027);
});

test("Planning Group year can only be this year or what it was", () => {
  const { content } = buildPublish(LIVE, { planningGroup: { year: 1999, members: LIVE.planningGroup.members } }, "2027-01-05", 2027);
  assert.equal(content.planningGroup.year, 2026);
});

test("the Planning Group can't be emptied", () => {
  const { problems } = buildPublish(LIVE, { planningGroup: { year: 2026, members: [person("", "")] } }, "2026-12-11", 2026);
  assert.equal(problems.length, 1);
});

test("honorary is only true when sent as true", () => {
  const out = cleanMembers([person("A", "B", { honorary: "yes" }), person("C", "D", { honorary: true })]);
  assert.deepEqual(out.map(m => m.honorary), [false, true]);
});

test("the version changes when events or the Planning Group change, and only then", () => {
  const v = versionOf(LIVE);
  assert.equal(versionOf(structuredClone(LIVE)), v);
  assert.equal(versionOf({ ...LIVE, somethingElse: 1 }), v);
  assert.notEqual(versionOf({ ...LIVE, events: [...LIVE.events, ev("2027-03-01", "New")] }), v);
  assert.notEqual(versionOf({ ...LIVE, planningGroup: { ...LIVE.planningGroup, year: 2030 } }), v);
});
