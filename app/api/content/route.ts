import { NextResponse } from "next/server";
import { isSignedIn } from "../../../lib/auth";
import { isConnected, readContent, repo, setup, GitHubError } from "../../../lib/github";
import { todayIn, versionOf } from "../../../lib/rules.mjs";
import { siteUrl } from "../../../lib/site";
import sample from "../../../lib/sample-content.json";

export const dynamic = "force-dynamic";

/**
 * GET -> the live content.json from the website's repository, plus today's
 * date in Massachusetts (so the page splits upcoming and past the same way
 * the server checks them), the repository name (not shown on the page, but
 * here for checking GITHUB_REPO), and the public website's address from
 * SITE_URL.
 *
 * When GITHUB_TOKEN or GITHUB_REPO is missing or wrong, it returns a copy
 * of the website's content marked `mock: true`, with what needs fixing in
 * `setup`. The page shows a warning and publishing refuses.
 */
export async function GET(req: Request) {
  if (!isSignedIn(req)) {
    return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  }

  const today = todayIn();
  const site = siteUrl();
  if (!isConnected()) {
    return NextResponse.json({ content: sample, mock: true, setup: setup(), repo: "", today, site, version: versionOf(sample) });
  }

  try {
    const { content } = await readContent();
    return NextResponse.json({ content, mock: false, repo: repo(), today, site, version: versionOf(content) });
  } catch (e) {
    const status = e instanceof GitHubError ? 502 : 500;
    const message = e instanceof Error ? e.message : "Could not load the website's content.";
    return NextResponse.json({ error: message, repo: repo(), site }, { status });
  }
}
