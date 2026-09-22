import { NextResponse } from "next/server";
import { ZodError } from "zod";

export function jsonError(status: number, message: string, extra?: Record<string, unknown>) {
  return NextResponse.json({ error: message, ...extra }, { status });
}

// Database reachability. A free-tier Postgres that has suspended or been
// disabled is the one runtime failure users actually hit, and an unhandled
// throw in a route handler becomes an empty 500 that the browser reports as
// "Network error. Please try again." That message sends people off to check
// their wifi over a server-side outage, so name the real cause instead.
export function isDbUnreachable(e: unknown): boolean {
  const name = (e as { name?: string } | null)?.name ?? "";
  const code = (e as { code?: string } | null)?.code ?? "";
  return (
    name === "PrismaClientInitializationError" ||
    // P1001 unreachable, P1002 timed out, P1008 operation timeout,
    // P1017 server closed the connection.
    ["P1001", "P1002", "P1008", "P1017"].includes(code)
  );
}

export function dbUnavailable() {
  return jsonError(
    503,
    "We can't reach our database right now. This is a problem on our side, not with your connection. Please try again in a few minutes."
  );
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
