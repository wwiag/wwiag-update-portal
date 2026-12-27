// npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { repoName, setupIssues } from "../lib/settings.mjs";

test("a plain owner/name is kept as it is", () => {
  assert.equal(repoName(" wwiag/wwiag-website-new "), "wwiag/wwiag-website-new");
});

test("a pasted GitHub link becomes owner/name", () => {
  for (const s of [
    "https://github.com/wwiag/wwiag-website-new",
    "https://github.com/wwiag/wwiag-website-new/",
    "https://github.com/wwiag/wwiag-website-new.git",
    "https://github.com/wwiag/wwiag-website-new/tree/main",
    "github.com/wwiag/wwiag-website-new?tab=readme",
    "git@github.com:wwiag/wwiag-website-new.git",
  ]) assert.equal(repoName(s), "wwiag/wwiag-website-new", s);
});

test("anything that is not a repository gives nothing", () => {
  for (const s of ["", undefined, "wwiag", "https://www.wwiag.org/contact/", "a/b/c", "wwiag / site"]) {
    assert.equal(repoName(s), "", String(s));
  }
});

test("each missing or wrong setting is named", () => {
  assert.deepEqual(setupIssues("", ""), ["GITHUB_TOKEN is missing.", "GITHUB_REPO is missing."]);
  assert.deepEqual(setupIssues("github_pat_xxxxxxxx", "wwiag/site"), ["GITHUB_TOKEN is still the example value."]);
  assert.equal(setupIssues("something", "wwiag").length, 1);
  assert.deepEqual(setupIssues("something", "https://github.com/wwiag/site"), []);
});

test("the message never includes a setting's value", () => {
  const text = setupIssues("xxxxSECRETVALUE", "SECRETVALUE").join(" ");
  assert.ok(!text.includes("SECRETVALUE"));
});
