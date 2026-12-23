import { randomBytes } from "crypto";
import { config } from "./config";
import { rows, run, type Statement } from "./db";
import { today } from "./format";
import { addDays, draftSummary, invoiceLines, parseDuration, type Line } from "./invoice-math";

/** Every query for time tracking and invoices. */

export type Project = { id: string; client_name: string; client_email: string | null; name: string; rate_cents: number };

export type TimeEntry = {
  id: string;
  project_id: string;
  worked_on: string;
  minutes: number;
  category: string;
  note: string;
  billable: number;
  rate_cents: number;
  invoice_id: string | null;
  started_at: string | null;
  project_name: string;
  client_name: string;
};

export type Unbilled = { project_id: string; project_name: string; client_name: string; minutes: number; amount_cents: number; first_on: string; last_on: string };

export type InvoiceStatus = "draft" | "sent" | "paid" | "void";
export type Invoice = {
  id: string;
  number: number;
  project_id: string;
  token: string;
  status: InvoiceStatus;
  description: string;
  summary: string;
  minutes: number;
  amount_cents: number;
  lines: string;
  issued_on: string | null;
  due_on: string | null;
  paid_on: string | null;
  reminders_sent: number;
  created_at: string;
  project_name: string;
  client_name: string;
  client_email: string | null;
};

export const invoiceLinesOf = (invoice: Pick<Invoice, "lines">) => JSON.parse(invoice.lines) as Line[];

const now = () => new Date().toISOString();

export function listProjects() {
  return rows<Project>(
    `SELECT id, client_name, client_email, name, COALESCE(rate_cents, ?) AS rate_cents
     FROM projects ORDER BY client_name COLLATE NOCASE, name COLLATE NOCASE`,
    [config.rateCents],
  );
}

const entrySelect = `SELECT t.*, p.name AS project_name, p.client_name
  FROM time_entries t JOIN projects p ON p.id = t.project_id`;

export function recentEntries(limit = 40) {
  return rows<TimeEntry>(`${entrySelect} WHERE t.started_at IS NULL ORDER BY t.worked_on DESC, t.created_at DESC LIMIT ?`, [limit]);
}

export async function runningEntry() {
  const [row] = await rows<TimeEntry>(`${entrySelect} WHERE t.started_at IS NOT NULL ORDER BY t.started_at DESC LIMIT 1`);
  return row ?? null;
}

export async function minutesSince(day: string) {
  const [row] = await rows<{ minutes: number }>(
    "SELECT COALESCE(SUM(minutes), 0) AS minutes FROM time_entries WHERE worked_on >= ?",
    [day],
  );
  return row?.minutes ?? 0;
}

/** Monday of this week. */
export function weekStart() {
  const day = today();
  return addDays(day, -((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7));
}

export function unbilled() {
  return rows<Unbilled>(
    `SELECT p.id AS project_id, p.name AS project_name, p.client_name,
       SUM(t.minutes) AS minutes,
       CAST(ROUND(SUM(t.minutes * t.rate_cents) / 60.0) AS INTEGER) AS amount_cents,
       MIN(t.worked_on) AS first_on, MAX(t.worked_on) AS last_on
     FROM time_entries t JOIN projects p ON p.id = t.project_id
     WHERE t.invoice_id IS NULL AND t.billable = 1 AND t.started_at IS NULL
     GROUP BY p.id ORDER BY amount_cents DESC`,
  );
}

async function rateFor(projectId: string) {
  const [row] = await rows<{ rate: number }>(
    "SELECT COALESCE(rate_cents, ?) AS rate FROM projects WHERE id = ?",
    [config.rateCents, projectId],
  );
  if (!row) throw new Error("That project was not found.");
  return row.rate;
}

export type NewEntry = {
  projectId: string;
  minutes: number;
  category?: string;
  note?: string;
  workedOn?: string;
  billable?: boolean;
  clientKey?: string;
};

export async function addEntry(entry: NewEntry) {
  const rate = await rateFor(entry.projectId);
  await run([
    {
      sql: `INSERT OR IGNORE INTO time_entries (id, project_id, worked_on, minutes, category, note, billable, rate_cents, client_key, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        crypto.randomUUID(),
        entry.projectId,
        /^\d{4}-\d{2}-\d{2}$/.test(entry.workedOn ?? "") ? entry.workedOn! : today(),
        entry.minutes,
        entry.category?.trim() || "General consulting",
        entry.note?.trim() ?? "",
        entry.billable === false ? 0 : 1,
        rate,
        entry.clientKey ?? null,
        now(),
      ],
    },
  ]);
}

/** Stop whatever is running: whole minutes, at least one. */
function stopStatement(): Statement {
  return {
    sql: `UPDATE time_entries
          SET minutes = MAX(1, CAST(ROUND((julianday(?) - julianday(started_at)) * 1440) AS INTEGER)), started_at = NULL
          WHERE started_at IS NOT NULL`,
    params: [now()],
  };
}

export async function stopTimer() {
  await run([stopStatement()]);
}

export async function startTimer(entry: Omit<NewEntry, "minutes">) {
  const rate = await rateFor(entry.projectId);
  const stamp = now();
  await run([
    stopStatement(),
    {
      sql: `INSERT INTO time_entries (id, project_id, worked_on, category, note, billable, rate_cents, started_at, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      params: [
        crypto.randomUUID(),
        entry.projectId,
        today(),
        entry.category?.trim() || "General consulting",
        entry.note?.trim() ?? "",
        entry.billable === false ? 0 : 1,
        rate,
        stamp,
        stamp,
      ],
    },
  ]);
}

export async function updateEntry(id: string, input: { duration: string; note: string; category: string; workedOn: string }) {
  const minutes = parseDuration(input.duration);
  if (!minutes) throw new Error("Time looks like 1.5, 1:30 or 45m.");
  await run([
    {
      sql: "UPDATE time_entries SET minutes = ?, note = ?, category = ?, worked_on = ? WHERE id = ? AND invoice_id IS NULL",
      params: [minutes, input.note.trim(), input.category.trim() || "General consulting", input.workedOn, id],
    },
  ]);
}

export async function deleteEntry(id: string) {
  await run([{ sql: "DELETE FROM time_entries WHERE id = ? AND invoice_id IS NULL", params: [id] }]);
}

export type ProjectInput = { client: string; email: string; name: string; rateCents: number | null };

/** Adds a project, or updates one when `id` is given. A new rate applies to time logged from now on. */
export async function saveProject(input: ProjectInput, id?: string) {
  const client = input.client.trim();
  const name = input.name.trim();
  if (!client || !name) throw new Error("A client and a project name are both needed.");
  const values = [client, input.email.trim() || null, name, input.rateCents];
  await run([
    id
      ? { sql: "UPDATE projects SET client_name = ?, client_email = ?, name = ?, rate_cents = ? WHERE id = ?", params: [...values, id] }
      : {
          sql: "INSERT INTO projects (client_name, client_email, name, rate_cents, id, created_at) VALUES (?, ?, ?, ?, ?, ?)",
          params: [...values, crypto.randomUUID(), now()],
        },
  ]);
}

// ---------- Invoices ----------

const invoiceSelect = `SELECT i.*, p.name AS project_name, p.client_name, p.client_email
  FROM invoices i JOIN projects p ON p.id = i.project_id`;

export function listInvoices() {
  return rows<Invoice>(`${invoiceSelect} ORDER BY i.number DESC LIMIT 100`);
}

export async function getInvoice(id: string) {
  const [row] = await rows<Invoice>(`${invoiceSelect} WHERE i.id = ?`, [id]);
  return row ?? null;
}

export async function invoiceByToken(token: string) {
  if (!/^[\w-]{40,50}$/.test(token)) return null;
  const [row] = await rows<Invoice>(`${invoiceSelect} WHERE i.token = ?`, [token]);
  return row ?? null;
}

export function awaitingPayment() {
  return rows<Invoice>(`${invoiceSelect} WHERE i.status = 'sent'`);
}

/** A draft from all of a project's unbilled time up to `through`. */
export async function createInvoice(projectId: string, through = today()) {
  const entries = await rows<TimeEntry>(
    `${entrySelect} WHERE t.project_id = ? AND t.invoice_id IS NULL AND t.billable = 1 AND t.started_at IS NULL AND t.worked_on <= ?
     ORDER BY t.worked_on`,
    [projectId, through],
  );
  if (!entries.length) throw new Error("There is no unbilled time on that project.");
  const lines = invoiceLines(entries);
  const id = crypto.randomUUID();
  const us = (iso: string) => `${iso.slice(5, 7)}/${iso.slice(8, 10)}/${iso.slice(0, 4)}`;
  const description = `${entries[0].client_name}: ${entries[0].project_name} (${us(entries[0].worked_on)} - ${us(entries.at(-1)!.worked_on)})`;
  await run([
    {
      sql: `INSERT INTO invoices (id, number, project_id, token, status, description, summary, minutes, amount_cents, lines, created_at)
            SELECT ?, COALESCE(MAX(number) + 1, ?), ?, ?, 'draft', ?, ?, ?, ?, ?, ? FROM invoices`,
      params: [
        id,
        config.firstInvoiceNumber,
        projectId,
        randomBytes(32).toString("base64url"),
        description,
        draftSummary(entries),
        lines.reduce((sum, line) => sum + line.minutes, 0),
        lines.reduce((sum, line) => sum + line.amount_cents, 0),
        JSON.stringify(lines),
        now(),
      ],
    },
    // Exactly the entries that were added up, so time saved in the meantime stays unbilled.
    ...chunks(entries.map((entry) => entry.id), 80).map((ids) => ({
      sql: `UPDATE time_entries SET invoice_id = ? WHERE invoice_id IS NULL AND id IN (${ids.map(() => "?").join(",")})`,
      params: [id, ...ids],
    })),
  ]);
  return id;
}

function chunks<T>(items: T[], size: number) {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));
}

export async function updateDraft(id: string, description: string, summary: string) {
  if (!description.trim()) throw new Error("The line needs a description.");
  await run([
    { sql: "UPDATE invoices SET description = ?, summary = ? WHERE id = ? AND status = 'draft'", params: [description.trim(), summary.trim(), id] },
  ]);
}

export async function markSent(invoice: Invoice) {
  const issued = today();
  await run([
    {
      sql: "UPDATE invoices SET status = 'sent', issued_on = ?, due_on = ? WHERE id = ? AND status = 'draft'",
      params: [issued, addDays(issued, config.dueDays), invoice.id],
    },
  ]);
}

export async function markPaid(invoice: Invoice) {
  await run([{ sql: "UPDATE invoices SET status = 'paid', paid_on = ? WHERE id = ? AND status = 'sent'", params: [today(), invoice.id] }]);
}

/** A draft is deleted; a sent invoice is kept as void. Either way its time is unbilled again. */
export async function cancelInvoice(invoice: Invoice) {
  if (invoice.status === "paid") throw new Error("A paid invoice cannot be cancelled.");
  await run([
    { sql: "UPDATE time_entries SET invoice_id = NULL WHERE invoice_id = ?", params: [invoice.id] },
    invoice.status === "draft"
      ? { sql: "DELETE FROM invoices WHERE id = ?", params: [invoice.id] }
      : { sql: "UPDATE invoices SET status = 'void' WHERE id = ?", params: [invoice.id] },
  ]);
}

/** Claim a reminder before sending, so two runs cannot both send it. */
export async function claimReminder(id: string, stage: number) {
  const [changed] = await run([
    { sql: "UPDATE invoices SET reminders_sent = ? WHERE id = ? AND status = 'sent' AND reminders_sent < ?", params: [stage, id, stage] },
  ]);
  return changed === 1;
}

export async function releaseReminder(id: string, previous: number) {
  await run([{ sql: "UPDATE invoices SET reminders_sent = ? WHERE id = ?", params: [previous, id] }]);
}
