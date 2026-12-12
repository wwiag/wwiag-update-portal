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

  const addr = clientAddress(req);
  if (isLockedOut(addr)) {
    return NextResponse.json({
      error: "Too many wrong passwords. Please wait 15 minutes and try again.",
    }, { status: 429 });
  }

  const { password } = await req.json().catch(() => ({ password: "" }));
  if (!isPassword(password)) {
    noteFailure(addr);
    // A short pause makes guessing slower without bothering a person.
    await new Promise(r => setTimeout(r, 600));
    return NextResponse.json({ error: "That password is not right. Please try again." }, { status: 401 });
  }

  clearFailures(addr);
  return NextResponse.json({ token: newToken() });
}
