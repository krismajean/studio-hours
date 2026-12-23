"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { requireOwner, signIn, signOut } from "@/lib/auth";
import {
  addEntry, cancelInvoice, createInvoice, deleteEntry, getInvoice, markPaid, markSent, saveProject,
  startTimer, stopTimer, updateDraft, updateEntry,
} from "@/lib/data";
import { emailInvoice, emailReceipt } from "@/lib/email";
import { parseDuration } from "@/lib/invoice-math";

const field = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

export async function signInAction(form: FormData) {
  redirect((await signIn(field(form, "password"))) ? "/" : "/login?wrong=1");
}

export async function signOutAction() {
  await signOut();
  redirect("/login");
}

/** One form, two buttons: add the time typed in, or start the timer. */
export async function logTimeAction(form: FormData) {
  await requireOwner();
  const entry = {
    projectId: field(form, "project_id"),
    category: field(form, "category"),
    note: field(form, "note"),
    billable: form.get("unbillable") !== "on",
  };
  if (form.get("intent") === "start") {
    await startTimer(entry);
    refresh();
    return;
  }
  const minutes = parseDuration(field(form, "duration"));
  if (!minutes) redirect("/?badTime=1");
  await addEntry({ ...entry, minutes, workedOn: field(form, "worked_on") });
  redirect("/");
}

export async function stopTimerAction() {
  await requireOwner();
  await stopTimer();
  refresh();
}

export async function updateEntryAction(form: FormData) {
  await requireOwner();
  await updateEntry(field(form, "id"), {
    duration: field(form, "duration"),
    note: field(form, "note"),
    category: field(form, "category"),
    workedOn: field(form, "worked_on"),
  });
  refresh();
}

export async function deleteEntryAction(form: FormData) {
  await requireOwner();
  await deleteEntry(field(form, "id"));
  refresh();
}

export async function saveProjectAction(form: FormData) {
  await requireOwner();
  const rate = Number(field(form, "rate").replace(/[$,]/g, ""));
  await saveProject(
    { client: field(form, "client"), email: field(form, "email"), name: field(form, "name"), rateCents: rate > 0 ? Math.round(rate * 100) : null },
    field(form, "id") || undefined,
  );
  refresh();
}

export async function createInvoiceAction(form: FormData) {
  await requireOwner();
  redirect(`/invoices/${await createInvoice(field(form, "project_id"))}`);
}

async function load(form: FormData) {
  await requireOwner();
  const invoice = await getInvoice(field(form, "id"));
  if (!invoice) throw new Error("That invoice was not found.");
  return invoice;
}

export async function updateDraftAction(form: FormData) {
  const invoice = await load(form);
  await updateDraft(invoice.id, field(form, "description"), field(form, "summary"));
  refresh();
}

/** Email it to the client, or just mark it sent when you are sending the link yourself. */
export async function sendInvoiceAction(form: FormData) {
  const invoice = await load(form);
  await markSent(invoice);
  if (form.get("intent") === "email" && !(await emailInvoice((await getInvoice(invoice.id))!))) {
    redirect(`/invoices/${invoice.id}?emailFailed=1`);
  }
  refresh();
}

export async function resendInvoiceAction(form: FormData) {
  const invoice = await load(form);
  const ok = invoice.status === "sent" && (await emailInvoice(invoice));
  redirect(`/invoices/${invoice.id}?${ok ? "emailed" : "emailFailed"}=1`);
}

export async function markPaidAction(form: FormData) {
  const invoice = await load(form);
  await markPaid(invoice);
  if (form.get("receipt") === "on") await emailReceipt(invoice);
  refresh();
}

export async function cancelInvoiceAction(form: FormData) {
  const invoice = await load(form);
  await cancelInvoice(invoice);
  if (invoice.status === "draft") redirect("/");
  refresh();
}
