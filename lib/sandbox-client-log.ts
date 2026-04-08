export type SandboxClientLogPhase = "request" | "success" | "error";

export type SandboxClientLogEntry = {
  id: string;
  ts: string;
  phase: SandboxClientLogPhase;
  url: string;
  method: string;
  body?: unknown;
  status?: number;
  statusText?: string;
  data?: unknown;
  error?: unknown;
};

const MAX_ENTRIES = 200;
const buffer: SandboxClientLogEntry[] = [];
const listeners = new Set<() => void>();
let seq = 0;

function notify() {
  for (const fn of listeners) {
    fn();
  }
}

export function subscribeSandboxClientLogs(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function appendSandboxClientLog(
  partial: Omit<SandboxClientLogEntry, "id" | "ts"> &
    Partial<Pick<SandboxClientLogEntry, "id" | "ts">>,
) {
  const id = partial.id ?? `${Date.now()}-c${++seq}`;
  const entry: SandboxClientLogEntry = {
    ...partial,
    id,
    ts: partial.ts ?? new Date().toISOString(),
  };
  buffer.push(entry);
  if (buffer.length > MAX_ENTRIES) {
    buffer.splice(0, buffer.length - MAX_ENTRIES);
  }
  notify();
}

export function getSandboxClientLogs(): SandboxClientLogEntry[] {
  return [...buffer];
}

