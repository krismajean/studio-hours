-- Money is whole cents, time is whole minutes, dates are YYYY-MM-DD in TIMEZONE.

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  client_name TEXT NOT NULL,
  client_email TEXT,
  name TEXT NOT NULL,
  rate_cents INTEGER,            -- NULL means HOURLY_RATE
  created_at TEXT NOT NULL
);

-- status: draft, sent, paid, void
CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  number INTEGER NOT NULL UNIQUE,
  project_id TEXT NOT NULL REFERENCES projects(id),
  token TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'draft',
  description TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  minutes INTEGER NOT NULL,
  amount_cents INTEGER NOT NULL,
  lines TEXT NOT NULL,
  issued_on TEXT,
  due_on TEXT,
  paid_on TEXT,
  reminders_sent INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

-- started_at is set only while a web timer runs.
-- client_key makes a retried save from the Mac app count once.
CREATE TABLE IF NOT EXISTS time_entries (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  worked_on TEXT NOT NULL,
  minutes INTEGER NOT NULL DEFAULT 0,
  category TEXT NOT NULL DEFAULT 'General consulting',
  note TEXT NOT NULL DEFAULT '',
  billable INTEGER NOT NULL DEFAULT 1,
  rate_cents INTEGER NOT NULL,
  invoice_id TEXT REFERENCES invoices(id),
  started_at TEXT,
  client_key TEXT UNIQUE,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_time_unbilled ON time_entries(invoice_id, project_id, worked_on);
