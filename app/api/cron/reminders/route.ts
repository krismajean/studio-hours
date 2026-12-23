import { bearer, secretMatches } from "@/lib/auth";
import { config } from "@/lib/config";
import { awaitingPayment, claimReminder, releaseReminder } from "@/lib/data";
import { emailConfigured, emailReminder } from "@/lib/email";
import { today } from "@/lib/format";
import { reminderStage } from "@/lib/invoice-math";

export const dynamic = "force-dynamic";

/** Run once a day. Vercel Cron calls with GET; netlify/functions/reminders.mjs does too. */
export async function GET(request: Request) {
  if (!secretMatches(bearer(request), process.env.CRON_SECRET)) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (!emailConfigured()) return Response.json({ sent: [], note: "Email is not set up." });
  const sent: number[] = [];
  const failed: number[] = [];
  for (const invoice of await awaitingPayment()) {
    const stage = reminderStage(invoice.issued_on!, today(), config.reminderDays);
    if (stage <= invoice.reminders_sent || !invoice.client_email) continue;
    if (!(await claimReminder(invoice.id, stage))) continue;
    if (await emailReminder(invoice)) sent.push(invoice.number);
    else {
      await releaseReminder(invoice.id, invoice.reminders_sent);
      failed.push(invoice.number);
    }
  }
  return Response.json({ sent, failed });
}
