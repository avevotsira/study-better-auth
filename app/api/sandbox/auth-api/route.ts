import { headers } from "next/headers";
import { NextResponse } from "next/server";

import { auth } from "@/lib/auth";
import {
  pushSandboxServerLog,
  serializeSandboxValue,
} from "@/lib/sandbox-server-log";

type Action = "getSession" | "listSessions";

function isAction(x: unknown): x is Action {
  return x === "getSession" || x === "listSessions";
}

export async function POST(req: Request) {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON body" }, { status: 400 });
  }

  const action =
    typeof json === "object" && json !== null && "action" in json
      ? (json as { action: unknown }).action
      : undefined;

  if (!isAction(action)) {
    return NextResponse.json(
      { error: "action must be getSession or listSessions" },
      { status: 400 },
    );
  }

  const h = await headers();

  if (action === "getSession") {
    const session = await auth.api.getSession({ headers: h });
    pushSandboxServerLog({
      kind: "auth.api",
      action: "getSession",
      returned: serializeSandboxValue(session),
    });
    return NextResponse.json({ data: session });
  }

  const sessions = await auth.api.listSessions({ headers: h });
  pushSandboxServerLog({
    kind: "auth.api",
    action: "listSessions",
    returned: serializeSandboxValue(sessions),
  });
  return NextResponse.json({ data: sessions });
}

