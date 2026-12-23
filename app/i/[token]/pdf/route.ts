import { buildInvoicePdf, invoiceFilename } from "@/lib/pdf";
import { invoiceByToken } from "@/lib/data";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const invoice = await invoiceByToken((await params).token);
  if (!invoice || invoice.status === "void") return new Response("Not found", { status: 404 });
  return new Response(Buffer.from(await buildInvoicePdf(invoice)), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${invoiceFilename(invoice)}"`,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
