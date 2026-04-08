export type SandboxServerLogKind = "hook:before" | "hook:after" | "auth.api";

export type SandboxServerLogEntry = {
  id: string;
  ts: string;
  kind: SandboxServerLogKind;
  path?: string;
  method?: string;
  body?: unknown;
  returned?: unknown;
  action?: string;
  note?: string;
};

const MAX_ENTRIES = 200;
const buffer: SandboxServerLogEntry[] = [];
let seq = 0;

export function pushSandboxServerLog(
  partial: Omit<SandboxServerLogEntry, "id" | "ts"> & Partial<Pick<SandboxServerLogEntry, "id" | "ts">>,
) {
  const id = partial.id ?? `${Date.now()}-${++seq}`;
  const entry: SandboxServerLogEntry = {
    ...partial,
    id,
    ts: partial.ts ?? new Date().toISOString(),
  };
  buffer.push(entry);
  if (buffer.length > MAX_ENTRIES) {
    buffer.splice(0, buffer.length - MAX_ENTRIES);
  }
}

/** Entries with id strictly after `sinceId` (for polling). If unknown id, returns full snapshot. */
export function getSandboxServerLogsSince(sinceId?: string | null): SandboxServerLogEntry[] {
  if (!sinceId) {
    return [...buffer];
  }
  const i = buffer.findIndex((e) => e.id === sinceId);
  if (i === -1) {
    return [...buffer];
  }
  return buffer.slice(i + 1);
}

export function getAllSandboxServerLogs(): SandboxServerLogEntry[] {
  return [...buffer];
}

/** Best-effort JSON-safe snapshot for hook / API logs. */
export function serializeSandboxValue(value: unknown): unknown {
  if (value === null || value === undefined) {
    return value;
  }
  if (typeof value !== "object") {
    return value;
  }
  if (value instanceof Error) {
    return { name: value.name, message: value.message };
  }
  if (typeof Response !== "undefined" && value instanceof Response) {
    return {
      type: "Response",
      status: value.status,
      statusText: value.statusText,
    };
  }
  try {
    return JSON.parse(
      JSON.stringify(value, (_key, v) => {
        if (typeof v === "bigint") {
          return v.toString();
        }
        return v;
      }),
    );
  } catch {
    return String(value);
  }
}
