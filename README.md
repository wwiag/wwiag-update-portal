# WWIAG admin page

Where the Weston-Wayland Interfaith Action Group's Planning Group updates two
things on the website: **events** and the **Planning Group list**. Everything
else on the site is edited in the website's own code
(`Websites/wwiag/tools/build.py`).

It works the same way as the ICB Wayland admin page, with one shared password
instead of one per section, because the Planning Group works as one board.

## How it works

1. Someone signs in with the shared password.
2. The page loads `content.json` from the website's GitHub repository.
3. They add or change events and names, then press **Publish**.
4. The server reads the live `content.json` again, takes only `events` and
   `planningGroup` from what was sent, checks them (`lib/rules.mjs`), and
   commits the file. Vercel sees the commit and updates the website in a
   minute or two.

Rules the server enforces, whatever the page sends:

- Only `events` and `planningGroup` can change. Every other key in
  `content.json` is copied from the live file.
- Every event needs a title and a real date. Sign-up links must be `https://`
  (or `mailto:`); flyers must be an uploaded image or an `https://` address.
- **Past events can't be removed.** They are the group's record on the Past
  events page. Their wording can be fixed; the page locks their date.
- The Planning Group needs at least one name, and is saved A to Z by last name.
- The Planning Group heading's year becomes this year when the list changes,
  or when someone ticks "This list is right for {year}". Otherwise it stays.
- "Today" is Massachusetts time, wherever the server runs.
- Flyers: JPG, PNG, WebP or GIF only (never SVG), checked to really be that
  kind of image, shrunk in the browser to 1,400 pixels first, 3 MB at most
  after that (Vercel refuses requests over 4.5 MB, and the picture travels as
  text a third bigger than the file), saved as
  `images/events/YYYY-MM-DD-name.jpg`, never replacing another file.
- The page sends back a fingerprint of the events and Planning Group it
  loaded (`versionOf` in `lib/rules.mjs`). If someone else has published
  since, the publish is refused and the page offers to load the latest
  version, so an out-of-date page can never erase another person's changes.
  If GitHub refuses the write because the file changed in the moment between
  reading and writing, the server reads again and checks again.

## Signing in

`ADMIN_PASSWORD` is compared in constant time. A sign-in lasts 30 days on
that device, or until `TOKEN_SECRET` changes (which signs everyone out).
After 10 wrong passwords from one address in 15 minutes, that address waits
15 minutes. (This is kept in the server's memory, so on Vercel it only covers
one running copy of the app. It slows guessing down; a strong password is
still what keeps people out.)

## Running it

```bash
npm install
npm test              # the publishing rules and settings, 24 tests
npm run typecheck
```

**Try it safely, with no real repository:**

```bash
bash tests/run-local.sh
```

This copies the website from `../../Websites/wwiag` into `.test-site/`, starts
a pretend GitHub on this computer (`tests/fake-github.mjs`) that reads and
writes that copy, and runs the admin page on http://localhost:3007 with test
settings (the test password is in the script). The copied website is at
http://localhost:8271, so you can watch a publish land. Add `--fresh` to copy
the website again. Never point a test at the group's real repository.

**With the real settings:** copy `.env.local.example` to `.env.local`, fill it
in, and run `npm run dev` (http://localhost:3006). With no `GITHUB_TOKEN`, the
page shows a practice copy of the website's content, says which setting is
missing, and Publish is off.

Don't run `npm run build` while `npm run dev` is running: it breaks `.next`.
If that happens, stop the server, delete `.next`, and start again.

## Going live (the group's accounts)

1. The website repository lives in the group's GitHub account, and Vercel
   hosts it (Framework preset: Other, no build command).
2. This admin app's code is in its own repository, `wwiag/wwiag-update-portal`
   (public). Import it into Vercel as a second project (Next.js).
3. Signed in to GitHub as the account that owns the website repository, make a
   **fine-grained** token: only that repository, Contents: Read and write.
   Note when it expires.
4. In the admin project's Vercel settings, add `ADMIN_PASSWORD`,
   `TOKEN_SECRET` (`openssl rand -hex 32`), `GITHUB_TOKEN`, `GITHUB_REPO`
   (owner/name, the repository Vercel builds wwiag.org from) and `SITE_URL`,
   the website's address (`https://www.wwiag.org`). It is read on the server,
   so Vercel lets it be secret like the others; a `NEXT_PUBLIC_` setting could
   not be, and teams that make every new setting secret could not save one.
   Redeploy after changing any setting.
   Whoever runs the site types these in; they never go in a file that is
   committed, a README or a message.
5. Sign in, publish a harmless change, see it on the website, and change
   it back. (If it lands in the wrong place, check `GITHUB_REPO`: the
   page no longer prints the repository name, by Taymour's choice.)

## Known limits

- No approval step: a publish goes live straight away.
- If two people edit at once, the second to press Publish is stopped and has
  to load the latest version and make their change again; what they typed
  is not kept.
- An uploaded flyer is committed straight away, even if the event is never
  published. Unused files can be deleted from `images/events/` in GitHub.
- The GitHub token expires on the date chosen when it was made. When it does,
  publishing fails with a message saying so; make a new one and update
  `GITHUB_TOKEN` in Vercel.

## Files

| File | What it does |
|---|---|
| `lib/rules.mjs` | What may be published, and how. Plain JavaScript, tested by `npm test` |
| `lib/auth.ts` | The password, sign-in tokens and the wrong-password limit |
| `lib/settings.mjs` | Checks GITHUB_TOKEN and GITHUB_REPO, and says what is wrong |
| `lib/github.ts` | Reading and writing files in the website repository |
| `app/api/*` | `auth` (sign in), `content` (load), `publish`, `upload` (flyers) |
| `app/page.tsx` | The sign-in screen |
| `app/edit/` | The editor: upcoming events, past events, Planning Group |
| `app/client.ts` | Shared browser code: dates, types, shrinking flyers |
| `lib/sample-content.json` | A copy of the website's content for the practice mode |
| `tests/` | Rule tests, the pretend GitHub and `run-local.sh` |
