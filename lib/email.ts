import { config, invoiceUrl } from "./config";
import type { Invoice } from "./data";
import { formatMoney, usDate } from "./format";
import { buildInvoicePdf, invoiceFilename } from "./pdf";

export const emailConfigured = () => Boolean(process.env.RESEND_API_KEY?.trim() && process.env.EMAIL_FROM?.trim());

/** Sends through Resend. The owner is copied on everything a client gets. Never throws. */
async function send(invoice: Invoice, subject: string, body: string, attach = true) {
  if (!emailConfigured() || !invoice.client_email) return false;
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM,
        to: [invoice.client_email],
        ...(config.businessEmail ? { reply_to: config.businessEmail, bcc: [config.businessEmail] } : {}),
        subject,
        text: `Hello ${invoice.client_name},\n\n${body}\n\nThank you,\n${config.businessName}`,
        ...(attach
          ? { attachments: [{ filename: invoiceFilename(invoice), content: Buffer.from(await buildInvoicePdf(invoice)).toString("base64") }] }
          : {}),
      }),
    });
    return response.ok;
  } catch {
    return false;
  }
}

const pay = (invoice: Invoice) => `${config.paymentInstructions}\nView the invoice: ${invoiceUrl(invoice.token)}`;

export const emailInvoice = (invoice: Invoice) =>
  send(
    invoice,
    `Invoice ${invoice.number} from ${config.businessName}: ${formatMoney(invoice.amount_cents)}`,
    `Attached is invoice ${invoice.number} for ${formatMoney(invoice.amount_cents)}, due ${usDate(invoice.due_on!)}.\n\n${pay(invoice)}`,
  );

export const emailReminder = (invoice: Invoice) =>
  send(
    invoice,
    `Reminder: invoice ${invoice.number} from ${config.businessName}`,
    `A quick reminder that invoice ${invoice.number} for ${formatMoney(invoice.amount_cents)} is due ${usDate(invoice.due_on!)}. If you have already paid, thank you, and please ignore this.\n\n${pay(invoice)}`,
  );

export const emailReceipt = (invoice: Invoice) =>
  send(invoice, `Payment received for invoice ${invoice.number}`, `I received your payment of ${formatMoney(invoice.amount_cents)} for invoice ${invoice.number}.`, false);
