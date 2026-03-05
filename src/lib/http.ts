import type { NextRequest } from "next/server";

export function getClientKey(request: NextRequest): string {
  const forwardedFor = request.headers.get("x-forwarded-for");
  const realIp = request.headers.get("x-real-ip");
  const ip =
    forwardedFor?.split(",").map((value) => value.trim())[0] ?? realIp ?? "local";
  return ip;
}

export function jsonLog(event: string, payload: Record<string, unknown>): void {
  // Keep logging structured for easy parsing in container logs.
  console.log(JSON.stringify({ ts: new Date().toISOString(), event, ...payload }));
}

