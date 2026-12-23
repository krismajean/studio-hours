import Link from "next/link";
import { notFound } from "next/navigation";
import { cancelInvoiceAction, markPaidAction, resendInvoiceAction, sendInvoiceAction, updateDraftAction } from "@/app/actions";
import { requireOwner } from "@/lib/auth";
import { config, invoiceUrl } from "@/lib/config";
import { getInvoice } from "@/lib/data";
import { emailConfigured } from "@/lib/email";
import { formatMoney, usDate } from "@/lib/format";
import { hours } from "@/lib/invoice-math";

export const dynamic = "force-dynamic";

export default async function InvoicePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ emailed?: string; emailFailed?: string }>;
}) {
  await requireOwner();
  const invoice = await getInvoice((await params).id);
  if (!invoice) notFound();
  const { emailed, emailFailed } = await searchParams;
  const hidden = <input type="hidden" name="id" value={invoice.id} />;
  const canEmail = emailConfigured() && Boolean(invoice.client_email);

  return (
    <>
      <Link href="/">← Time and invoices</Link>
      <h1>Invoice {invoice.number}</h1>
      <p>
        {invoice.client_name}: {invoice.project_name} · <strong>{formatMoney(invoice.amount_cents)}</strong> · {hours(invoice.minutes)} hrs ·{" "}
        {invoice.status}
        {invoice.issued_on ? ` · sent ${usDate(invoice.issued_on)}, due ${usDate(invoice.due_on!)}` : ""}
        {invoice.paid_on ? ` · paid ${usDate(invoice.paid_on)}` : ""}
        {invoice.status === "sent" ? ` · ${invoice.reminders_sent} of ${config.reminderDays.length} reminders sent` : ""}
      </p>
      {emailed ? <p>Emailed to {invoice.client_email}.</p> : null}
      {emailFailed ? <p className="error">The email did not send. Try “Email again”, or send the client link yourself.</p> : null}
      {invoice.status === "void" ? null : (
        <p>
          <a href={`/i/${invoice.token}/pdf`}>PDF</a> · <a href={`/i/${invoice.token}`}>Client page</a> ·{" "}
          <span className="muted">{invoiceUrl(invoice.token)}</span>
        </p>
      )}

      {invoice.status === "draft" ? (
        <>
          <h2>Check the wording</h2>
          <form action={updateDraftAction} className="grid">
            {hidden}
            <label className="wide">Line description<input name="description" required defaultValue={invoice.description} /></label>
            <label className="wide">Summary of work<textarea name="summary" rows={8} defaultValue={invoice.summary} /></label>
            <div><button>Save wording</button></div>
          </form>
          <h2>Send</h2>
          <p className="muted">Due {config.dueDays} days from today. Reminders on day {config.reminderDays.join(" and day ")}.</p>
          <form action={sendInvoiceAction} className="row">
            {hidden}
            {canEmail ? (
              <button className="primary" name="intent" value="email">Email to {invoice.client_email}</button>
            ) : (
              <span className="muted">{invoice.client_email ? "Email is not set up." : "This client has no email address."}</span>
            )}
            <button name="intent" value="mark">Mark as sent without emailing</button>
          </form>
        </>
      ) : null}

      {invoice.status === "sent" ? (
        <>
          <h2>Payment</h2>
          <form action={markPaidAction} className="row">
            {hidden}
            {canEmail ? <label className="check"><input type="checkbox" name="receipt" defaultChecked /> Email a thank-you</label> : null}
            <button className="primary">Mark paid</button>
          </form>
          {canEmail ? (
            <form action={resendInvoiceAction} style={{ marginTop: "0.75rem" }}>
              {hidden}
              <button>Email again</button>
            </form>
          ) : null}
        </>
      ) : null}

      {invoice.status === "draft" || invoice.status === "sent" ? (
        <form action={cancelInvoiceAction} style={{ marginTop: "2.5rem" }}>
          {hidden}
          <button>{invoice.status === "draft" ? "Delete draft" : "Void invoice"}</button>
          <span className="muted"> Its time goes back to unbilled.</span>
        </form>
      ) : null}
    </>
  );
}
