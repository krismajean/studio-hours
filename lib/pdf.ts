import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { config } from "./config";
import { invoiceLinesOf, type Invoice } from "./data";
import { formatMoney, usDate } from "./format";
import { hours } from "./invoice-math";

const INK = rgb(0.08, 0.08, 0.1);
const MUTED = rgb(0.42, 0.42, 0.46);
const RULE = rgb(0.82, 0.82, 0.85);

export const invoiceFilename = (invoice: Invoice) => `Invoice-${invoice.number}.pdf`;

async function logoBytes() {
  if (!config.logoUrl) return null;
  try {
    const response = await fetch(config.logoUrl, { signal: AbortSignal.timeout(4000) });
    return response.ok ? await response.arrayBuffer() : null;
  } catch {
    return null;
  }
}

export async function buildInvoicePdf(invoice: Invoice) {
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const supported = new Set(regular.getCharacterSet());
  const clean = (value: string) =>
    Array.from(value.replace(/→/g, "->").replace(/[\t\r]/g, " "))
      .map((char) => (supported.has(char.codePointAt(0)!) ? char : "?"))
      .join("");

  let page = doc.addPage([612, 792]);
  let y = 736;
  const text = (value: string, x: number, at: number, { font = regular as PDFFont, size = 10, color = INK } = {}) =>
    page.drawText(clean(value), { x, y: at, size, font, color });
  const right = (value: string, edge: number, at: number, options: { font?: PDFFont; size?: number; color?: typeof INK } = {}) =>
    text(value, edge - (options.font ?? regular).widthOfTextAtSize(clean(value), options.size ?? 10), at, options);
  const rule = (at: number) => page.drawLine({ start: { x: 56, y: at }, end: { x: 556, y: at }, thickness: 0.8, color: RULE });

  const logo = await logoBytes();
  if (logo) {
    const image = await doc.embedPng(logo).catch(() => null);
    if (image) {
      const scale = Math.min(190 / image.width, 70 / image.height);
      page.drawImage(image, { x: 56, y: y - image.height * scale + 10, width: image.width * scale, height: image.height * scale });
    }
  }
  [config.businessName, ...config.businessDetails, config.businessEmail].filter(Boolean).forEach((line, i) => right(line, 556, y - i * 14, { font: i ? regular : bold }));

  y = 620;
  text("INVOICE FOR", 56, y, { size: 8, color: MUTED });
  const billTo = [invoice.client_name, invoice.client_email ?? ""].filter(Boolean);
  billTo.forEach((line, i) => text(line, 56, y - 16 - i * 14, { font: i ? regular : bold }));
  const facts = [
    ["Invoice", String(invoice.number)],
    ["Issued", invoice.issued_on ? usDate(invoice.issued_on) : "Draft"],
    ["Due", invoice.due_on ? usDate(invoice.due_on) : `${config.dueDays} days after issue`],
  ];
  facts.forEach(([label, value], i) => {
    text(label, 380, y - i * 16, { color: MUTED });
    right(value, 556, y - i * 16);
  });

  const wrap = (value: string, width: number, font = regular, size = 10) => {
    const out: string[] = [];
    // Split on line breaks first: clean() would turn them into "?".
    for (const paragraph of value.split("\n").map(clean)) {
      let current = "";
      for (const word of paragraph.split(" ")) {
        const next = current ? `${current} ${word}` : word;
        if (current && font.widthOfTextAtSize(next, size) > width) {
          out.push(current);
          current = word;
        } else current = next;
      }
      out.push(current);
    }
    return out;
  };

  y = 530;
  text("DESCRIPTION", 56, y, { size: 8, color: MUTED });
  right("HOURS", 390, y, { size: 8, color: MUTED });
  right("RATE", 470, y, { size: 8, color: MUTED });
  right("AMOUNT", 556, y, { size: 8, color: MUTED });
  y -= 10;
  rule(y);
  y -= 18;
  for (const line of invoiceLinesOf(invoice)) {
    const described = wrap(invoice.description, 270);
    described.forEach((part, i) => text(part, 56, y - i * 14));
    right(hours(line.minutes), 390, y);
    right(formatMoney(line.rate_cents), 470, y);
    right(formatMoney(line.amount_cents), 556, y);
    y -= described.length * 14 + 8;
  }
  rule(y);
  y -= 28;
  right("Amount due", 450, y, { font: bold, size: 12 });
  right(formatMoney(invoice.amount_cents), 556, y, { font: bold, size: 16 });

  const block = (title: string, body: string) => {
    if (!body) return;
    y -= 34;
    if (y < 100) {
      page = doc.addPage([612, 792]);
      y = 736;
    }
    text(title, 56, y, { font: bold, size: 9 });
    y -= 6;
    for (const line of wrap(body, 500, regular, 9.5)) {
      y -= 13;
      if (y < 56) {
        page = doc.addPage([612, 792]);
        y = 736;
      }
      text(line, 56, y, { size: 9.5 });
    }
  };
  block("How to pay", `${config.paymentInstructions} Due within ${config.dueDays} days of the invoice date.`.trim());
  block("Summary of work", invoice.summary);

  return doc.save();
}
