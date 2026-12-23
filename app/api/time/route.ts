import { bearer, secretMatches } from "@/lib/auth";
import { listProjects, addEntry, minutesSince, runningEntry, stopTimer, unbilled, weekStart } from "@/lib/data";
import { today } from "@/lib/format";
import { categories } from "@/lib/invoice-math";

export const dynamic = "force-dynamic";

/** The Mac timer app's only door: read projects and totals, save time, stop a web timer. */

const allowed = (request: Request) => secretMatches(bearer(request), process.env.TIMER_KEY);

const denied = () => Response.json({ error: "unauthorized" }, { status: 401 });

export async function GET(request: Request) {
  if (!allowed(request)) return denied();
  const [projects, todayMinutes, week, open, running] = await Promise.all([
    listProjects(),
    minutesSince(today()),
    minutesSince(weekStart()),
    unbilled(),
    runningEntry(),
  ]);
  return Response.json({
    projects: projects.map((p) => ({ id: p.id, name: `${p.client_name}: ${p.name}`, rateCents: p.rate_cents })),
    categories,
    todayMinutes,
    weekMinutes: week,
    unbilledCents: open.reduce((sum, row) => sum + row.amount_cents, 0),
    running: running
      ? { name: `${running.client_name}: ${running.project_name}`, note: running.note, startedAt: running.started_at }
      : null,
  });
}

export async function POST(request: Request) {
  if (!allowed(request)) return denied();
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (body?.action === "stop") {
    await stopTimer();
    return Response.json({ saved: true });
  }
  const minutes = Number(body?.minutes);
  const text = (key: string) => (typeof body?.[key] === "string" ? (body[key] as string) : "");
  // 400 means the entry itself is bad, so the app must not keep retrying it.
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440 || !text("projectId") || !text("clientKey")) {
    return Response.json({ error: "entry" }, { status: 400 });
  }
  await addEntry({
    projectId: text("projectId"),
    minutes,
    category: text("category").slice(0, 80),
    note: text("note").slice(0, 500),
    workedOn: text("workedOn"),
    billable: body?.billable !== false,
    clientKey: text("clientKey").slice(0, 80),
  });
  return Response.json({ saved: true });
}
