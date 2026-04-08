import { betterAuth } from "better-auth";
import { createAuthMiddleware } from "better-auth/api";
import Database from "better-sqlite3";
import { mkdirSync } from "fs";
import path from "path";

import {
  SANDBOX_SESSION_EXPIRES_IN_SEC,
  SANDBOX_SESSION_UPDATE_AGE_SEC,
} from "@/lib/session-sandbox-config";
import {
  pushSandboxServerLog,
  serializeSandboxValue,
} from "@/lib/sandbox-server-log";

const dbPath = path.join(process.cwd(), "data", "auth.db");
mkdirSync(path.dirname(dbPath), { recursive: true });

function githubProvider() {
  const clientId = process.env.GITHUB_CLIENT_ID;
  const clientSecret = process.env.GITHUB_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    return {};
  }
  return {
    github: {
      clientId,
      clientSecret,
    },
  };
}

function googleProvider() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    return {};
  }
  return {
    google: {
      clientId,
      clientSecret,
    },
  };
}

function requestMethod(ctx: {
  request?: Request | undefined;
}): string | undefined {
  const req = ctx.request;
  if (!req || typeof req.method !== "string") {
    return undefined;
  }
  return req.method;
}

const sandboxBeforeHook = createAuthMiddleware(async (ctx) => {
  pushSandboxServerLog({
    kind: "hook:before",
    path: ctx.path,
    method: requestMethod(ctx),
    body: serializeSandboxValue(ctx.body),
  });
});

const sandboxAfterHook = createAuthMiddleware(async (ctx) => {
  pushSandboxServerLog({
    kind: "hook:after",
    path: ctx.path,
    method: requestMethod(ctx),
    body: serializeSandboxValue(ctx.body),
    returned: serializeSandboxValue(ctx.context.returned),
  });
});

export const auth = betterAuth({
  baseURL: process.env.BETTER_AUTH_URL,
  database: new Database(dbPath),
  session: {
    expiresIn: SANDBOX_SESSION_EXPIRES_IN_SEC,
    updateAge: SANDBOX_SESSION_UPDATE_AGE_SEC,
    freshAge: 0,
  },
  emailAndPassword: {
    enabled: true,
  },
  socialProviders: {
    ...githubProvider(),
    ...googleProvider(),
  },
  hooks: {
    before: sandboxBeforeHook,
    after: sandboxAfterHook,
  },
});

