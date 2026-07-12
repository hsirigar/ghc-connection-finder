import { NextResponse } from "next/server";
import { ZodError } from "zod";

export function jsonError(status: number, message: string, extra?: Record<string, unknown>) {
  return NextResponse.json({ error: message, ...extra }, { status });
}

export function zodMessage(e: ZodError): string {
  const first = e.issues[0];
  return first ? `${first.path.join(".") || "input"}: ${first.message}` : "Invalid input";
}

// True while the app runs on localhost (any build). Used to surface
// verification links in API responses when email can't deliver locally;
// never true once APP_BASE_URL points at the real domain.
export function isLocalhost(): boolean {
  return (process.env.APP_BASE_URL ?? "http://localhost:3000").includes("localhost");
}

export function requireAdmin(req: Request): boolean {
  const token = req.headers.get("x-admin-token") ?? new URL(req.url).searchParams.get("adminToken");
  return Boolean(token) && token === process.env.ADMIN_TOKEN;
}
