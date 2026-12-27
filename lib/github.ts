/**
 * Reading and writing files in the website's GitHub repository.
 *
 * The website has no database: content.json and the flyer images are files
 * in its repository. Publishing is a commit, and Vercel redeploys the site
 * when it sees one, usually within a minute or two.
 */

import { repoName, setupIssues } from "./settings.mjs";

export const CONTENT_FILE = "content.json";

// Read the settings inside each request, never once when the file loads.
// The ICB admin once kept publishing to an old repository after the
// setting had been corrected, because a value read at load time stuck.
export function repo() {
  return repoName(process.env.GITHUB_REPO);
}

function token() {
  return (process.env.GITHUB_TOKEN ?? "").trim();
}

// Only for tests/run-local.sh, which points this at a pretend GitHub on
// this computer. Leave it unset everywhere else.
function apiBase() {
  return (process.env.GITHUB_API_URL || "https://api.github.com").replace(/\/+$/, "");
}

/** What is missing or wrong in the settings, in plain sentences. */
export function setup(): string[] {
  return setupIssues(process.env.GITHUB_TOKEN, process.env.GITHUB_REPO);
}

/** Is there a real token and a sensible repository name? */
export function isConnected() {
  return setup().length === 0;
}

function url(path: string) {
  const clean = path.split("/").map(encodeURIComponent).join("/");
  return `${apiBase()}/repos/${repo()}/contents/${clean}`;
}

function headers(extra: Record<string, string> = {}) {
  return {
    Authorization: `Bearer ${token()}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    ...extra,
  };
}

export class GitHubError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/** A file's text and its sha (GitHub's version id), or null if missing. */
export async function readFile(path: string): Promise<{ text: string; sha: string } | null> {
  const res = await fetch(url(path), { headers: headers(), cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) throw new GitHubError(await describe(res, "read"), res.status);
  const data = await res.json();
  return { text: Buffer.from(String(data.content ?? ""), "base64").toString("utf8"), sha: data.sha };
}

export async function readContent() {
  const file = await readFile(CONTENT_FILE);
  if (!file) throw new GitHubError(`${CONTENT_FILE} was not found in ${repo()}.`, 404);
  return { content: JSON.parse(file.text) as Record<string, unknown>, sha: file.sha };
}

/**
 * Write a file. `sha` is the version being replaced; GitHub refuses the
 * write (409) if the file has changed since, so two people publishing at
 * once can never silently overwrite each other.
 */
export async function writeFile(path: string, base64: string, message: string, sha?: string) {
  const res = await fetch(url(path), {
    method: "PUT",
    headers: headers({ "Content-Type": "application/json" }),
    body: JSON.stringify({ message, content: base64, ...(sha ? { sha } : {}) }),
  });
  if (!res.ok) throw new GitHubError(await describe(res, "write"), res.status);
  return res.json();
}

async function describe(res: Response, what: string) {
  if (res.status === 401) return "GitHub did not accept the token. It may have expired: make a new one and update GITHUB_TOKEN.";
  if (res.status === 403) return `The GitHub token is not allowed to ${what} ${repo()}. It needs Contents: read and write on that repository.`;
  if (res.status === 404) return `GitHub could not find ${repo()}. Check GITHUB_REPO and the token's repository access.`;
  if (res.status === 409) return "Someone else published at the same moment.";
  const text = await res.text().catch(() => "");
  return `GitHub could not ${what} the file (${res.status}). ${text.slice(0, 200)}`;
}
