import { config as loadDotenv } from "dotenv";
import fs from "node:fs";
import path from "node:path";

function tryLoadDotenv(p: string) {
  if (fs.existsSync(p)) {
    loadDotenv({ path: p });
    return true;
  }
  return false;
}

// npm --workspace часто запускает команду с cwd внутри workspace (apps/max-bot),
// поэтому пробуем загрузить .env как из cwd, так и из корня репозитория.
tryLoadDotenv(path.resolve(process.cwd(), ".env"));
tryLoadDotenv(path.resolve(process.cwd(), "../../.env"));

export type Config = {
  botToken: string;
  backendUrl: string;
  botApiSecret: string;
};

export function loadConfig(): Config {
  // Prefer BOT_* (generic per-bot process), but allow MAX_* (project-wide) for convenience.
  const botToken = (process.env.BOT_TOKEN || process.env.MAX_BOT_TOKEN || "").trim();
  const backendUrl = (process.env.BACKEND_URL || "http://localhost:3000").trim().replace(/\/+$/, "");
  const botApiSecret = (process.env.BOT_API_SECRET || process.env.MAX_BOT_API_SECRET || "").trim();

  if (!botToken) throw new Error("BOT_TOKEN (или MAX_BOT_TOKEN) is required");
  if (!backendUrl) throw new Error("BACKEND_URL is required");
  if (!botApiSecret) throw new Error("BOT_API_SECRET (или MAX_BOT_API_SECRET) is required");

  return { botToken, backendUrl, botApiSecret };
}


