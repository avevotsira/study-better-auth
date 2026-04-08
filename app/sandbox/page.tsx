"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { authClient } from "@/lib/auth-client";
import {
  SANDBOX_SESSION_EXPIRES_IN_SEC,
  SANDBOX_SESSION_REFETCH_INTERVAL_SEC,
  SANDBOX_SESSION_UPDATE_AGE_SEC,
} from "@/lib/session-sandbox-config";
import {
  getSandboxClientLogs,
  subscribeSandboxClientLogs,
  type SandboxClientLogEntry,
} from "@/lib/sandbox-client-log";
import type { SandboxServerLogEntry } from "@/lib/sandbox-server-log";

const EXTENSION_LOG_CAP = 20;

type SessionExtensionEvent = {
  id: string;
  at: number;
  expiresAt: string;
};

function sessionExpiresAtMs(raw: unknown): number | null {
  if (raw == null) {
    return null;
  }
  if (typeof raw === "string") {
    const t = Date.parse(raw);
    return Number.isFinite(t) ? t : null;
  }
  if (raw instanceof Date) {
    const t = raw.getTime();
    return Number.isFinite(t) ? t : null;
  }
  return null;
}

function formatCountdown(msRemaining: number): string {
  if (msRemaining <= 0) {
    return "expired (or about to)";
  }
  const totalSec = Math.floor(msRemaining / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  if (m <= 0) {
    return `${s}s`;
  }
  return `${m}m ${s}s`;
}

type SessionRow = {
  id: string;
  token: string;
  createdAt: string;
  expiresAt: string;
  userAgent?: string | null;
};

function mapSessionsForTable(
  list: {
    id: string;
    token: string;
    createdAt: Date | string;
    expiresAt: Date | string;
    userAgent?: string | null;
  }[],
): SessionRow[] {
  return list.map((s) => ({
    id: s.id,
    token: s.token,
    createdAt: String(s.createdAt),
    expiresAt: String(s.expiresAt),
    userAgent: s.userAgent,
  }));
}

function formatJson(value: unknown) {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export default function SandboxPage() {
  const sessionState = authClient.useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [lastResult, setLastResult] = useState<string | null>(null);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [updateSessionJson, setUpdateSessionJson] = useState('{"theme":"dark"}');
  const [clientLogs, setClientLogs] = useState<SandboxClientLogEntry[]>(() => getSandboxClientLogs());
  const [serverLogs, setServerLogs] = useState<SandboxServerLogEntry[]>([]);
  const serverSinceRef = useRef<string | null>(null);
  const prevExpiresMsRef = useRef<number | null>(null);
  const [extensionEvents, setExtensionEvents] = useState<SessionExtensionEvent[]>([]);
  const [nowMs, setNowMs] = useState<number | null>(null);

  const sessionExpiresRaw = sessionState.data?.session?.expiresAt;
  const sessionExpiresMs = sessionExpiresAtMs(sessionExpiresRaw);

  useEffect(() => {
    if (sessionExpiresMs == null) {
      prevExpiresMsRef.current = null;
      return;
    }
    const prev = prevExpiresMsRef.current;
    prevExpiresMsRef.current = sessionExpiresMs;
    if (prev == null) {
      return;
    }
    if (sessionExpiresMs <= prev) {
      return;
    }
    const iso = new Date(sessionExpiresMs).toISOString();
    queueMicrotask(() => {
      setExtensionEvents((prevEvents) => {
        const id =
          typeof crypto !== "undefined" && "randomUUID" in crypto
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random()}`;
        const next: SessionExtensionEvent[] = [
          ...prevEvents,
          { id, at: Date.now(), expiresAt: iso },
        ];
        return next.length > EXTENSION_LOG_CAP ? next.slice(-EXTENSION_LOG_CAP) : next;
      });
    });
  }, [sessionExpiresMs]);

  useEffect(() => {
    if (sessionExpiresMs == null) {
      return;
    }
    const tick = () => {
      setNowMs(Date.now());
    };
    const id = window.setInterval(tick, 1000);
    queueMicrotask(tick);
    return () => window.clearInterval(id);
  }, [sessionExpiresMs]);

  useEffect(() => {
    return subscribeSandboxClientLogs(() => {
      setClientLogs([...getSandboxClientLogs()]);
    });
  }, []);

  useEffect(() => {
    const poll = async () => {
      const q = serverSinceRef.current
        ? `?since=${encodeURIComponent(serverSinceRef.current)}`
        : "";
      const res = await fetch(`/api/sandbox/logs${q}`);
      if (!res.ok) {
        return;
      }
      const j = (await res.json()) as { entries: SandboxServerLogEntry[] };
      if (j.entries.length > 0) {
        setServerLogs((prev) => [...prev, ...j.entries]);
        serverSinceRef.current = j.entries[j.entries.length - 1]!.id;
      }
    };
    void poll();
    const id = window.setInterval(poll, 900);
    return () => window.clearInterval(id);
  }, []);

  const run = useCallback(async (label: string, fn: () => Promise<unknown>) => {
    setLastResult(null);
    try {
      const out = await fn();
      setLastResult(`${label}:\n${formatJson(out)}`);
    } catch (e) {
      setLastResult(`${label} (threw):\n${e instanceof Error ? e.message : String(e)}`);
    }
  }, []);

  const onSignUp = () =>
    run("signUp.email", () =>
      authClient.signUp.email({
        email,
        password,
        name: email.split("@")[0] || "Sandbox",
      }),
    );

  const onSignIn = () =>
    run("signIn.email", () => authClient.signIn.email({ email, password }));

  const onGetSession = () => run("getSession", () => authClient.getSession());

  const onListSessions = () =>
    run("listSessions", async () => {
      const r = await authClient.listSessions();
      const list = mapSessionsForTable(r.data ?? []);
      setSessions(list);
      return r;
    });

  const onRevokeOther = () =>
    run("revokeOtherSessions", () => authClient.revokeOtherSessions());

  const onRevokeAll = () => run("revokeSessions", () => authClient.revokeSessions());

  const onSignOut = () => run("signOut", () => authClient.signOut());

  const onUpdateSession = () =>
    run("updateSession", async () => {
      let body: Record<string, unknown>;
      try {
        body = JSON.parse(updateSessionJson) as Record<string, unknown>;
      } catch {
        throw new Error("Invalid JSON in update session body");
      }
      return authClient.updateSession(body);
    });

  const onServerGetSession = () =>
    run("POST /api/sandbox/auth-api getSession", async () => {
      const res = await fetch("/api/sandbox/auth-api", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "getSession" }),
      });
      return res.json();
    });

  const onServerListSessions = () =>
    run("POST /api/sandbox/auth-api listSessions", async () => {
      const res = await fetch("/api/sandbox/auth-api", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "listSessions" }),
      });
      return res.json();
    });

  return (
    <div className="mx-auto flex min-h-full max-w-6xl flex-col gap-6 p-6">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Better Auth — session sandbox</h1>
        <Link href="/" className="text-sm underline">
          Home
        </Link>
      </header>

      <section className="flex flex-col gap-3 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
        <h2 className="font-medium">Email / password</h2>
        <div className="flex flex-wrap gap-2">
          <input
            className="min-w-[200px] flex-1 rounded border border-zinc-300 bg-transparent px-2 py-1 dark:border-zinc-600"
            placeholder="email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
          />
          <input
            className="min-w-[160px] flex-1 rounded border border-zinc-300 bg-transparent px-2 py-1 dark:border-zinc-600"
            placeholder="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="rounded bg-zinc-900 px-3 py-1.5 text-sm text-white dark:bg-zinc-100 dark:text-zinc-900"
            onClick={() => void onSignUp()}
          >
            Sign up
          </button>
          <button
            type="button"
            className="rounded border border-zinc-300 px-3 py-1.5 text-sm dark:border-zinc-600"
            onClick={() => void onSignIn()}
          >
            Sign in
          </button>
        </div>
      </section>

      <section className="flex flex-col gap-2 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
        <h2 className="font-medium">useSession()</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Server rolls <code className="font-mono">expiresAt</code> forward when a session request runs and the
          session is older than <code className="font-mono">updateAge</code> (here{" "}
          {SANDBOX_SESSION_UPDATE_AGE_SEC}s); it extends by <code className="font-mono">expiresIn</code> (here{" "}
          {SANDBOX_SESSION_EXPIRES_IN_SEC}s). The browser only sees the new value after a refetch:{" "}
          <code className="font-mono">sessionOptions.refetchInterval</code> ({SANDBOX_SESSION_REFETCH_INTERVAL_SEC}s
          here), window focus, or manual <code className="font-mono">refetch</code> / <code className="font-mono">getSession</code>.
          Polling adds lines to the client log below.
        </p>
        {sessionExpiresMs != null ? (
          <div className="rounded border border-zinc-200 bg-zinc-50 p-3 text-sm dark:border-zinc-700 dark:bg-zinc-900/50">
            <div className="font-medium text-zinc-800 dark:text-zinc-200">Session timing (from hook data)</div>
            <div className="mt-1 font-mono text-xs text-zinc-700 dark:text-zinc-300">
              expiresAt: {new Date(sessionExpiresMs).toLocaleString()}
            </div>
            <div className="mt-1 text-zinc-600 dark:text-zinc-400">
              expires in:{" "}
              <span className="font-mono">
                {nowMs == null ? "…" : formatCountdown(sessionExpiresMs - nowMs)}
              </span>
            </div>
          </div>
        ) : null}
        {extensionEvents.length > 0 ? (
          <div className="rounded border border-zinc-200 p-3 dark:border-zinc-700">
            <div className="font-medium text-sm">Rolling refresh (expiresAt moved later)</div>
            <ul className="mt-2 max-h-40 list-inside list-disc space-y-1 overflow-auto font-mono text-[11px] text-zinc-600 dark:text-zinc-400">
              {extensionEvents.map((e) => (
                <li key={e.id}>
                  {new Date(e.at).toLocaleTimeString()} → extended to {e.expiresAt}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <pre className="max-h-48 overflow-auto rounded bg-zinc-100 p-2 text-xs dark:bg-zinc-900">
          {formatJson({
            isPending: sessionState.isPending,
            isRefetching: sessionState.isRefetching,
            error: sessionState.error,
            data: sessionState.data,
          })}
        </pre>
        <button
          type="button"
          className="w-fit rounded border border-zinc-300 px-2 py-1 text-sm dark:border-zinc-600"
          onClick={() => void sessionState.refetch()}
        >
          refetch session
        </button>
      </section>

      <section className="flex flex-col gap-3 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
        <h2 className="font-medium">Client session APIs</h2>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="rounded border border-zinc-300 px-2 py-1 text-sm dark:border-zinc-600"
            onClick={() => void onGetSession()}
          >
            getSession
          </button>
          <button
            type="button"
            className="rounded border border-zinc-300 px-2 py-1 text-sm dark:border-zinc-600"
            onClick={() => void onListSessions()}
          >
            listSessions
          </button>
          <button
            type="button"
            className="rounded border border-zinc-300 px-2 py-1 text-sm dark:border-zinc-600"
            onClick={() => void onRevokeOther()}
          >
            revokeOtherSessions
          </button>
          <button
            type="button"
            className="rounded border border-zinc-300 px-2 py-1 text-sm dark:border-zinc-600"
            onClick={() => void onRevokeAll()}
          >
            revokeSessions (all)
          </button>
          <button
            type="button"
            className="rounded border border-zinc-300 px-2 py-1 text-sm dark:border-zinc-600"
            onClick={() => void onSignOut()}
          >
            signOut
          </button>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-sm text-zinc-600 dark:text-zinc-400">updateSession JSON body</label>
          <textarea
            className="min-h-[72px] rounded border border-zinc-300 bg-transparent p-2 font-mono text-xs dark:border-zinc-600"
            value={updateSessionJson}
            onChange={(e) => setUpdateSessionJson(e.target.value)}
          />
          <button
            type="button"
            className="w-fit rounded border border-zinc-300 px-2 py-1 text-sm dark:border-zinc-600"
            onClick={() => void onUpdateSession()}
          >
            updateSession
          </button>
        </div>
      </section>

      <section className="flex flex-col gap-3 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
        <h2 className="font-medium">Server auth.api (Route Handler + cookies)</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Calls <code className="font-mono">auth.api.*</code> with <code className="font-mono">headers()</code>. Watch server log for{" "}
          <code className="font-mono">auth.api</code> lines (separate from HTTP hook traces for the auth handler).
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="rounded border border-zinc-300 px-2 py-1 text-sm dark:border-zinc-600"
            onClick={() => void onServerGetSession()}
          >
            auth.api getSession
          </button>
          <button
            type="button"
            className="rounded border border-zinc-300 px-2 py-1 text-sm dark:border-zinc-600"
            onClick={() => void onServerListSessions()}
          >
            auth.api listSessions
          </button>
        </div>
      </section>

      {sessions.length > 0 ? (
        <section className="flex flex-col gap-2 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
          <h2 className="font-medium">Sessions (from last listSessions)</h2>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-700">
                  <th className="p-2">id</th>
                  <th className="p-2">token</th>
                  <th className="p-2">expires</th>
                  <th className="p-2">userAgent</th>
                  <th className="p-2"> </th>
                </tr>
              </thead>
              <tbody>
                {sessions.map((s) => (
                  <tr key={s.id} className="border-b border-zinc-100 dark:border-zinc-800">
                    <td className="p-2 font-mono text-xs">{s.id}</td>
                    <td className="max-w-[200px] truncate p-2 font-mono text-xs">{s.token}</td>
                    <td className="p-2 text-xs">{s.expiresAt}</td>
                    <td className="max-w-[180px] truncate p-2 text-xs">{s.userAgent ?? "—"}</td>
                    <td className="p-2">
                      <button
                        type="button"
                        className="rounded bg-red-700 px-2 py-1 text-xs text-white"
                        onClick={() =>
                          void run("revokeSession", () => authClient.revokeSession({ token: s.token }))
                        }
                      >
                        Revoke
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {lastResult ? (
        <section className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
          <h2 className="mb-2 font-medium">Last action result</h2>
          <pre className="max-h-64 overflow-auto whitespace-pre-wrap font-mono text-xs">{lastResult}</pre>
        </section>
      ) : null}

      <section className="grid flex-1 gap-4 md:grid-cols-2">
        <div className="flex min-h-[320px] flex-col rounded-lg border border-zinc-200 dark:border-zinc-800">
          <h2 className="border-b border-zinc-200 p-3 font-medium dark:border-zinc-700">Client (better-fetch)</h2>
          <pre className="flex-1 overflow-auto p-3 font-mono text-[11px] leading-relaxed">
            {[...clientLogs].reverse().map((e) => (
              <div key={e.id} className="mb-3 border-b border-zinc-100 pb-2 last:border-0 dark:border-zinc-800">
                <div className="text-zinc-500">
                  {e.ts} · {e.phase} · {e.method} {e.url}
                </div>
                {e.status != null ? (
                  <div>
                    status {e.status} {e.statusText ?? ""}
                  </div>
                ) : null}
                {e.body !== undefined && e.body !== null && e.body !== "" ? (
                  <div>body: {formatJson(e.body)}</div>
                ) : null}
                {e.data !== undefined ? <div>data: {formatJson(e.data)}</div> : null}
                {e.error !== undefined ? <div>error: {formatJson(e.error)}</div> : null}
              </div>
            ))}
          </pre>
        </div>
        <div className="flex min-h-[320px] flex-col rounded-lg border border-zinc-200 dark:border-zinc-800">
          <h2 className="border-b border-zinc-200 p-3 font-medium dark:border-zinc-700">Server (hooks + auth.api)</h2>
          <pre className="flex-1 overflow-auto p-3 font-mono text-[11px] leading-relaxed">
            {[...serverLogs].reverse().map((e) => (
              <div key={e.id} className="mb-3 border-b border-zinc-100 pb-2 last:border-0 dark:border-zinc-800">
                <div className="text-zinc-500">
                  {e.ts} · {e.kind}
                  {e.path ? ` · ${e.path}` : ""}
                  {e.action ? ` · ${e.action}` : ""}
                </div>
                {e.method ? <div>method {e.method}</div> : null}
                {e.body !== undefined ? <div>body: {formatJson(e.body)}</div> : null}
                {e.returned !== undefined ? <div>returned: {formatJson(e.returned)}</div> : null}
                {e.note ? <div>note: {e.note}</div> : null}
              </div>
            ))}
          </pre>
        </div>
      </section>
    </div>
  );
}
