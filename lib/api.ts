import { NextResponse } from "next/server";
import { ZodError } from "zod";

export function jsonError(status: number, message: string, extra?: Record<string, unknown>) {
  return NextResponse.json({ error: message, ...extra }, { status });
}

export function zodMessage(e: ZodError): string {
  const first = e.issues[0];
  return first ? `${first.path.join(".") || "input"}: ${first.message}` : "Invalid input";
}

export function requireAdmin(req: Request): boolean {
  const token = req.headers.get("x-admin-token") ?? new URL(req.url).searchParams.get("adminToken");
  return Boolean(token) && token === process.env.ADMIN_TOKEN;
}
