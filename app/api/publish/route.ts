import { NextResponse } from "next/server";
import { isSignedIn } from "../../../lib/auth";
import { isConnected, readContent, writeFile, repo, CONTENT_FILE, GitHubError } from "../../../lib/github";
import { buildPublish, todayIn, versionOf } from "../../../lib/rules.mjs";

/**
 * POST { content } -> publish the events and the Planning Group.
 *
 * The server re-reads the live content.json, takes only `events` and
 * `planningGroup` from what was sent (lib/rules.mjs checks them), keeps
 * everything else as it is live, and commits against the version it just
 * read.
 *
 * The page sends back the version it loaded. If the live events or
 * Planning Group have changed since (someone else published), nothing is
 * published: this page's copy would quietly erase their changes. If
 * GitHub refuses the write because the file changed in the moment between
 * reading and writing, it reads again, and the version check runs again.
 */
export async function POST(req: Request) {
  if (!isSignedIn(req)) {
    return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  }
  if (!isConnected()) {
    return NextResponse.json({
      error: "This admin page is not connected to the website yet, so nothing was published.",
    }, { status: 400 });
  }

  const body = await req.json().catch(() => null);
  const sent = body?.content;
  const base = String(body?.version ?? "");
  if (!sent || typeof sent !== "object") {
    return NextResponse.json({ error: "Nothing was sent to publish." }, { status: 400 });
  }

  const today = todayIn();
  const year = Number(today.slice(0, 4));

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const live = await readContent();
      if (versionOf(live.content) !== base) {
        return NextResponse.json({
          error: "Someone else published changes after you opened this page, so nothing was published.",
          conflict: true,
        }, { status: 409 });
      }
      const { content, problems } = buildPublish(live.content, sent, today, year);
      if (problems.length) {
        return NextResponse.json({ error: "Please fix these first.", problems }, { status: 400 });
      }
      if (JSON.stringify(content) === JSON.stringify(live.content)) {
        return NextResponse.json({ ok: true, unchanged: true, content, version: versionOf(content) });
      }
      const text = JSON.stringify(content, null, 2) + "\n";
      await writeFile(
        CONTENT_FILE,
        Buffer.from(text, "utf8").toString("base64"),
        "Update events and Planning Group via the WWIAG admin page",
        live.sha,
      );
      return NextResponse.json({ ok: true, content, repo: repo(), version: versionOf(content) });
    } catch (e) {
      if (e instanceof GitHubError && e.status === 409 && attempt === 0) continue;
      const message = e instanceof Error ? e.message : "Publishing failed.";
      return NextResponse.json({ error: message }, { status: 502 });
    }
  }
  return NextResponse.json({ error: "Publishing failed. Please try again." }, { status: 502 });
}
