/**
 * The two settings that connect this page to the website, GITHUB_TOKEN and
 * GITHUB_REPO, checked in plain JavaScript so `npm test` covers them.
 */

/**
 * "owner/name" from whatever was typed. A pasted GitHub link works too,
 * because that is what people copy. Anything else gives "".
 */
export function repoName(raw) {
  const s = String(raw ?? "").trim()
    .replace(/^(https?:\/\/)?(www\.)?github\.com\//i, "")
    .replace(/^git@github\.com:/i, "")
    .replace(/[?#].*$/, "")
    .replace(/\/tree\/.*$/, "")
    .replace(/\/+$/, "")
    .replace(/\.git$/i, "");
  return /^[\w.-]+\/[\w.-]+$/.test(s) ? s : "";
}

/**
 * What stops this page from reaching the website, one sentence each. An
 * empty list means it is connected. Never includes a setting's value.
 */
export function setupIssues(token, rawRepo) {
  const issues = [];
  const t = String(token ?? "").trim();
  if (!t) issues.push("GITHUB_TOKEN is missing.");
  else if (/^(ghp_|github_pat_)?x{4,}/i.test(t)) issues.push("GITHUB_TOKEN is still the example value.");
  if (!String(rawRepo ?? "").trim()) issues.push("GITHUB_REPO is missing.");
  else if (!repoName(rawRepo)) issues.push("GITHUB_REPO is not a repository name. It should look like owner/name.");
  return issues;
}
