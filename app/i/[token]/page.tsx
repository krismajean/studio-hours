import { notFound } from "next/navigation";
import { config } from "@/lib/config";
import { invoiceByToken, invoiceLinesOf } from "@/lib/data";
import { formatMoney, usDate } from "@/lib/format";
import { hours } from "@/lib/invoice-math";

export const dynamic = "force-dynamic";

/** The client's view. The long random link is the only key. */
export default async function ClientInvoice({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invoice = await invoiceByToken(token);
  if (!invoice || invoice.status === "void") notFound();
  const paid = invoice.status === "paid";

  return (
    <>
      <p className="muted">{config.businessName}</p>
      <h1>Invoice {invoice.number}</h1>
      <p style={{ fontSize: "1.75rem", margin: 0 }}>{formatMoney(invoice.amount_cents)}</p>
      <p>{paid ? `Paid ${usDate(invoice.paid_on!)}. Thank you.` : invoice.due_on ? `Due ${usDate(invoice.due_on)}` : "Draft, not yet sent"}</p>
      {paid || !config.paymentInstructions ? null : <p className="box">{config.paymentInstructions}</p>}
      <p><a className="button primary" href={`/i/${token}/pdf`}>Download PDF</a></p>
      <p className="muted">For {invoice.client_name}{invoice.issued_on ? ` · Issued ${usDate(invoice.issued_on)}` : ""}</p>
      <ul>
        {invoiceLinesOf(invoice).map((line) => (
          <li key={line.rate_cents} className="between">
            <span>{invoice.description}</span>
            <span>{hours(line.minutes)} hrs × {formatMoney(line.rate_cents)} = {formatMoney(line.amount_cents)}</span>
          </li>
        ))}
      </ul>
      {invoice.summary ? (
        <>
          <h2>Summary of work</h2>
          <p className="pre">{invoice.summary.replace(/^> /gm, "")}</p>
        </>
      ) : null}
    </>
  );
}
