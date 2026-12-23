// Creates .env.local with random secrets (never overwrites one) and the database tables.
import { createClient } from "@libsql/client";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const secret = (bytes = 32) => randomBytes(bytes).toString("base64url");

if (!existsSync(".env.local")) {
  let env = readFileSync(".env.example", "utf8");
  for (const [name, value] of [["APP_PASSWORD", secret(12)], ["SESSION_SECRET", secret()], ["TIMER_KEY", secret()], ["CRON_SECRET", secret()]]) {
    env = env.replace(new RegExp(`^${name}=$`, "m"), `${name}=${value}`);
  }
  writeFileSync(".env.local", env, { mode: 0o600 });
  console.log("Wrote .env.local. Your sign-in password is APP_PASSWORD in that file.");
}
process.loadEnvFile(".env.local");

const db = createClient({ url: process.env.DATABASE_URL || "file:studio-hours.db", authToken: process.env.DATABASE_AUTH_TOKEN || undefined });
await db.executeMultiple(readFileSync("db/schema.sql", "utf8"));
console.log("Database ready. Next: npm run dev");
