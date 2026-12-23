// Adds made-up projects and time so you can try invoicing. Run on an empty database only.
import { createClient } from "@libsql/client";
import { randomUUID } from "node:crypto";

const db = createClient({ url: process.env.DATABASE_URL || "file:studio-hours.db", authToken: process.env.DATABASE_AUTH_TOKEN || undefined });
const { rows } = await db.execute("SELECT COUNT(*) AS n FROM projects");
if (Number(rows[0].n)) {
  console.error("This database already has projects, so no demo data was added.");
  process.exit(1);
}
const now = new Date().toISOString();
const day = (back) => new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10);
const demo = [
  ["Northwind Bakery", "owner@example.com", "Website", [[90, "Design", "Menu page layout", 1], [150, "Website", "Online order form", 2], [45, "Strategy calls & advisory", "Launch planning call", 3]]],
  ["Juniper Clinic", "admin@example.com", "Monthly marketing", [[120, "Marketing", "Newsletter and ads", 1], [30, "General consulting", "Report review", 4]]],
];
for (const [client, email, project, entries] of demo) {
  const id = randomUUID();
  await db.execute({ sql: "INSERT INTO projects (id, client_name, client_email, name, created_at) VALUES (?, ?, ?, ?, ?)", args: [id, client, email, project, now] });
  for (const [minutes, category, note, back] of entries) {
    await db.execute({
      sql: "INSERT INTO time_entries (id, project_id, worked_on, minutes, category, note, rate_cents, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      args: [randomUUID(), id, day(back), minutes, category, note, Number(process.env.HOURLY_RATE || 150) * 100, now],
    });
  }
}
console.log("Demo data added.");
