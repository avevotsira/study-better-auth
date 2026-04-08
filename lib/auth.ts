import { betterAuth } from "better-auth";
import Database from "better-sqlite3";
import { mkdirSync } from "fs";
import path from "path";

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

export const auth = betterAuth({
  baseURL: process.env.BETTER_AUTH_URL,
  database: new Database(dbPath),
  emailAndPassword: {
    enabled: true,
  },
  socialProviders: {
    ...githubProvider(),
    ...googleProvider(),
  },
});
