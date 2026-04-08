import { createAuthClient } from "better-auth/react";

import { appendSandboxClientLog } from "@/lib/sandbox-client-log";

const sandboxClientLogPlugin = {
  id: "sandbox-client-log",
  name: "Sandbox client log",
  hooks: {
    onRequest: (ctx: { url: URL | string; method: string; body: unknown }) => {
      appendSandboxClientLog({
        phase: "request",
        url: String(ctx.url),
        method: ctx.method,
        body: ctx.body,
      });
    },
    onSuccess: (ctx: {
      data: unknown;
      response: Response;
      request: { url: URL | string; method: string; body: unknown };
    }) => {
      appendSandboxClientLog({
        phase: "success",
        url: String(ctx.request.url),
        method: ctx.request.method,
        body: ctx.request.body,
        status: ctx.response.status,
        statusText: ctx.response.statusText,
        data: ctx.data,
      });
    },
    onError: (ctx: {
      error: unknown;
      response: Response;
      request: { url: URL | string; method: string; body: unknown };
    }) => {
      appendSandboxClientLog({
        phase: "error",
        url: String(ctx.request.url),
        method: ctx.request.method,
        body: ctx.request.body,
        status: ctx.response.status,
        statusText: ctx.response.statusText,
        error: ctx.error,
      });
    },
  },
};

export const authClient = createAuthClient({
  fetchOptions: {
    plugins: [sandboxClientLogPlugin],
  },
});

