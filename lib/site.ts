/**
 * The public website's address, for the logo, "View the website" and flyer
 * previews. Set SITE_URL in Vercel (for example https://www.wwiag.org).
 *
 * It is read on the server and sent to the page with the content, instead
 * of being a NEXT_PUBLIC_ setting. Vercel refuses to make NEXT_PUBLIC_
 * settings secret (they are built into the page), and teams that make
 * every new setting secret could not save one at all.
 */
const DEFAULT_SITE = "https://www.wwiag.org";

export function siteUrl() {
  const s = (process.env.SITE_URL ?? "").trim().replace(/\/+$/, "");
  return /^https?:\/\/[^\s/]+/i.test(s) ? s : DEFAULT_SITE;
}
