import { NextResponse } from "next/server";

import { getSandboxServerLogsSince } from "@/lib/sandbox-server-log";

export function GET(req: Request) {
  const since = new URL(req.url).searchParams.get("since");
  const entries = getSandboxServerLogsSince(since ?? undefined);
  return NextResponse.json({ entries });
}

