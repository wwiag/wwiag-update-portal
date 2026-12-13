import { NextResponse } from "next/server";
import { isSignedIn } from "../../../lib/auth";
import { isConnected, readFile, writeFile } from "../../../lib/github";
import { todayIn } from "../../../lib/rules.mjs";

/**
 * POST { filename, contentType, data } -> { path }
 *
 * Saves an event flyer into the website's repository under images/events/.
 * The page has already shrunk it to 1,400 pixels on its longest side. The
 * website serves it as a plain file once Vercel has redeployed, about a
 * minute later.
 */

const FOLDER = "images/events";
// Vercel refuses any request over 4.5 MB, and the picture arrives as text a
// third bigger than the file, so 3 MB is the most that can get through.
const MAX_BYTES = 3 * 1024 * 1024;

// Only formats a browser shows inline. Never SVG: it can carry scripts,
// and these files are served from the website's own address.
const TYPES: Record<string, { ext: string; magic: (b: Buffer) => boolean }> = {
  "image/jpeg": { ext: "jpg", magic: b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  "image/png": { ext: "png", magic: b => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  "image/gif": { ext: "gif", magic: b => b.subarray(0, 4).toString("latin1") === "GIF8" },
  "image/webp": { ext: "webp", magic: b => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP" },
};

/** "Hope & Joy Flyer.PNG" -> "2026-12-11-hope-joy-flyer" */
function baseName(name: string) {
  const slug = String(name || "flyer")
    .replace(/\.[^.]+$/, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "flyer";
  return `${todayIn()}-${slug}`;
}

export async function POST(req: Request) {
  if (!isSignedIn(req)) {
    return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  }
  if (!isConnected()) {
    return NextResponse.json({
      error: "This admin page is not connected to the website yet, so the flyer was not uploaded.",
    }, { status: 400 });
  }

  const body = (await req.json().catch(() => null)) ?? {};
  const type = TYPES[String(body.contentType)];
  if (!type) {
    return NextResponse.json({ error: "Please use a JPG, PNG, WebP or GIF image." }, { status: 400 });
  }

  const base64 = String(body.data ?? "").split(",").pop() ?? "";
  const bytes = Buffer.from(base64, "base64");
  if (!bytes.length) {
    return NextResponse.json({ error: "No image was received." }, { status: 400 });
  }
  if (bytes.length > MAX_BYTES) {
    return NextResponse.json({
      error: `That image is ${(Math.ceil(bytes.length / 104857.6) / 10).toFixed(1)} MB, and the most is 3 MB. Please use a smaller one.`,
    }, { status: 400 });
  }
  // Check the file really is the kind of image it claims to be.
  if (!type.magic(bytes)) {
    return NextResponse.json({ error: "That file does not look like a picture. Please choose another." }, { status: 400 });
  }

  try {
    // Never replace a flyer another event may be using: add -2, -3 instead.
    const base = baseName(body.filename);
    let path = "";
    for (let n = 1; n <= 20; n++) {
      const candidate = `${FOLDER}/${base}${n > 1 ? `-${n}` : ""}.${type.ext}`;
      if (!(await readFile(candidate))) { path = candidate; break; }
    }
    if (!path) {
      return NextResponse.json({ error: "Please rename the image and try again." }, { status: 400 });
    }
    await writeFile(path, bytes.toString("base64"), `Add flyer ${path.split("/").pop()} via the WWIAG admin page`);
    return NextResponse.json({ path: `/${path}`, bytes: bytes.length });
  } catch (e) {
    const message = e instanceof Error ? e.message : "The upload failed.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
