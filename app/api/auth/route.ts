import { NextResponse } from "next/server";
import {
  isConfigured, isPassword, newToken, clientAddress,
  isLockedOut, noteFailure, clearFailures,
} from "../../../lib/auth";

/** POST { password } -> { token } */
export async function POST(req: Request) {
  if (!isConfigured()) {
    return NextResponse.json({
      error: "The admin page is not set up yet: ADMIN_PASSWORD and TOKEN_SECRET are missing.",
    }, { status: 500 });
  }

  const body = await req.json().catch(() => null);
  const password = body && typeof body === "object" ? body.password : "";

  // Check the limit and count a wrong guess with no waiting in between, so
  // many guesses sent at the same moment can't all slip past the limit.
  const addr = clientAddress(req);
  if (isLockedOut(addr)) {
    return NextResponse.json({
      error: "Too many wrong passwords. Please wait 15 minutes and try again.",
    }, { status: 429 });
  }
  if (!isPassword(password)) {
    noteFailure(addr);
    // A short pause makes guessing slower without bothering a person.
    await new Promise(r => setTimeout(r, 600));
    return NextResponse.json({ error: "That password is not right. Please try again." }, { status: 401 });
  }

  clearFailures(addr);
  return NextResponse.json({ token: newToken() });
}
