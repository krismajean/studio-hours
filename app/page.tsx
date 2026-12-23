import Link from "next/link";
import {
  createInvoiceAction, deleteEntryAction, logTimeAction, saveProjectAction, signOutAction, stopTimerAction, updateEntryAction,
} from "@/app/actions";
import { requireOwner } from "@/lib/auth";
import { config } from "@/lib/config";
import { listInvoices, listProjects, minutesSince, recentEntries, runningEntry, unbilled, weekStart, type Project } from "@/lib/data";
import { clockTime, formatMoney, today, usDate } from "@/lib/format";
import { categories, hours } from "@/lib/invoice-math";

export const dynamic = "force-dynamic";

function ProjectForm({ project }: { project?: Project }) {
  return (
    <form action={saveProjectAction} className="grid">
      <input type="hidden" name="id" value={project?.id ?? ""} />
      <label>Client<input name="client" required defaultValue={project?.client_name} /></label>
      <label>Client email<input name="email" type="email" defaultValue={project?.client_email ?? ""} /></label>
      <label>Project<input name="name" required defaultValue={project?.name} /></label>
      <label>
        Hourly rate (blank for {formatMoney(config.rateCents)})
        <input name="rate" inputMode="decimal" defaultValue={project && project.rate_cents !== config.rateCents ? project.rate_cents / 100 : ""} />
      </label>
      <div><button>{project ? "Save" : "Add project"}</button></div>
    </form>
  );
}

function CategorySelect({ value }: { value?: string }) {
  return (
    <label>
      Type of work
      <select name="category" defaultValue={value ?? categories[0]}>
        {categories.map((category) => <option key={category}>{category}</option>)}
      </select>
    </label>
  );
}

export default async function TimePage({ searchParams }: { searchParams: Promise<{ badTime?: string }> }) {
  await requireOwner();
  const { badTime } = await searchParams;
  const [projects, running, entries, open, invoices, dayMinutes, weekMinutes] = await Promise.all([
    listProjects(), runningEntry(), recentEntries(), unbilled(), listInvoices(), minutesSince(today()), minutesSince(weekStart()),
  ]);
  const owed = invoices.filter((i) => i.status === "sent").reduce((sum, i) => sum + i.amount_cents, 0);

  return (
    <>
      <div className="between">
        <span className="muted">{config.businessName}</span>
        <form action={signOutAction}><button>Sign out</button></form>
      </div>
      <h1>Time and invoices</h1>
      <p className="muted">
        Today {hours(dayMinutes)} hrs · This week {hours(weekMinutes)} hrs · Unbilled{" "}
        {formatMoney(open.reduce((sum, row) => sum + row.amount_cents, 0))} · Awaiting payment {formatMoney(owed)}
      </p>

      {running ? (
        <div className="box between">
          <span>
            Timing <strong>{running.client_name}: {running.project_name}</strong>
            {running.note ? `, ${running.note}` : ""} since {clockTime(running.started_at!)}
          </span>
          <form action={stopTimerAction}><button className="primary">Stop</button></form>
        </div>
      ) : null}

      <h2>Log time</h2>
      {badTime ? <p role="alert" className="error">Nothing added. Type the time as 1.5, 1:30 or 45m, or press Start timer.</p> : null}
      {projects.length ? (
        <form action={logTimeAction} className="grid">
          <label>
            Project
            <select name="project_id" defaultValue={entries[0]?.project_id}>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.client_name}: {p.name}</option>)}
            </select>
          </label>
          <CategorySelect value={entries[0]?.category} />
          <label className="wide">What you did<input name="note" /></label>
          <label>Time (1.5, 1:30, 45m)<input name="duration" /></label>
          <label>Date<input type="date" name="worked_on" defaultValue={today()} /></label>
          <div className="row wide">
            <button className="primary" name="intent" value="add">Add time</button>
            <button name="intent" value="start">Start timer</button>
            <label className="check"><input type="checkbox" name="unbillable" /> Not billable</label>
          </div>
        </form>
      ) : (
        <p className="muted">Add your first project below.</p>
      )}

      <h2>Ready to invoice</h2>
      {open.length ? (
        <ul>
          {open.map((row) => (
            <li key={row.project_id} className="between">
              <span>
                {row.client_name}: {row.project_name}
                <span className="muted"> · {hours(row.minutes)} hrs · {usDate(row.first_on)} to {usDate(row.last_on)}</span>
              </span>
              <form action={createInvoiceAction} className="between">
                <strong>{formatMoney(row.amount_cents)}</strong>
                <input type="hidden" name="project_id" value={row.project_id} />
                <button>Draft invoice</button>
              </form>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">No unbilled time.</p>
      )}

      <h2>Invoices</h2>
      {invoices.length ? (
        <ul>
          {invoices.map((i) => (
            <li key={i.id} className="between">
              <Link href={`/invoices/${i.id}`}>{i.number} · {i.client_name}</Link>
              <span>
                {formatMoney(i.amount_cents)} · {i.status === "sent" ? `${i.due_on! < today() ? "Overdue since" : "Due"} ${usDate(i.due_on!)}` : i.status}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">No invoices yet. The first one will be number {config.firstInvoiceNumber}.</p>
      )}

      <h2>Recent time</h2>
      {entries.length ? (
        <ul>
          {entries.map((entry) => (
            <li key={entry.id}>
              <details>
                <summary className="between">
                  <span>
                    {usDate(entry.worked_on)} · {entry.client_name}: {entry.project_name}
                    <span className="muted"> · {entry.note || entry.category}</span>
                  </span>
                  <span>{hours(entry.minutes)} hrs{entry.invoice_id ? " · invoiced" : entry.billable ? "" : " · not billable"}</span>
                </summary>
                {entry.invoice_id ? (
                  <p className="muted">This time is on an invoice, so it is locked.</p>
                ) : (
                  <>
                    <form action={updateEntryAction} className="grid">
                      <input type="hidden" name="id" value={entry.id} />
                      <label>Time<input name="duration" defaultValue={hours(entry.minutes)} /></label>
                      <label>Date<input type="date" name="worked_on" defaultValue={entry.worked_on} /></label>
                      <CategorySelect value={entry.category} />
                      <label>Note<input name="note" defaultValue={entry.note} /></label>
                      <div><button>Save</button></div>
                    </form>
                    <form action={deleteEntryAction}>
                      <input type="hidden" name="id" value={entry.id} />
                      <button>Delete</button>
                    </form>
                  </>
                )}
              </details>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">Nothing logged yet.</p>
      )}

      <h2>Projects</h2>
      <ul>
        {projects.map((project) => (
          <li key={project.id}>
            <details>
              <summary>{project.client_name}: {project.name} <span className="muted">· {formatMoney(project.rate_cents)}/hr</span></summary>
              <ProjectForm project={project} />
            </details>
          </li>
        ))}
      </ul>
      <details open={!projects.length}>
        <summary className="box">New project</summary>
        <ProjectForm />
      </details>
    </>
  );
}
