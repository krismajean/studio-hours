import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { amountCents, draftSummary, invoiceLines, parseDuration, reminderStage } from "./invoice-math.ts";

const entry = (minutes: number, category: string, note = "", rate_cents = 15000) => ({
  worked_on: "2026-12-01",
  minutes,
  category,
  note,
  rate_cents,
});

describe("parseDuration", () => {
  it("reads the ways people type time", () => {
    assert.deepEqual(["1.5", "1:30", "90m", "2h", "2h 15m", ".25"].map(parseDuration), [90, 90, 90, 120, 135, 15]);
  });
  it("rejects what is not a duration", () => {
    assert.deepEqual(["", "abc", "0", "-1", "25h", "1:75"].map(parseDuration), [null, null, null, null, null, null]);
  });
});

describe("amounts", () => {
  it("handles fractional minutes", () => assert.equal(amountCents(3350.4, 15000), 837600));
  it("bills the hours as shown", () => assert.equal(amountCents(10, 15000), 2550));
  it("makes one line per rate", () => {
    const lines = invoiceLines([entry(60, "Design"), entry(30, "Design"), entry(60, "Website", "", 10000)]);
    assert.deepEqual(lines.map((line) => line.amount_cents), [22500, 10000]);
  });
});

describe("draftSummary", () => {
  it("groups by category, largest first, without repeating notes", () => {
    const text = draftSummary([entry(30, "Website", "Privacy page."), entry(90, "Pitch deck", "Draft"), entry(30, "Website", "Privacy page")]);
    assert.equal(text, "> Pitch deck: 1.50 hrs. Draft.\n> Website: 1.00 hrs. Privacy page.");
  });
});

describe("reminderStage", () => {
  it("counts each reminder day once, then stops", () => {
    const days = ["2026-12-07", "2026-12-08", "2026-12-14", "2026-12-15", "2027-03-01"];
    assert.deepEqual(days.map((day) => reminderStage("2026-12-01", day, [7, 14])), [0, 1, 1, 2, 2]);
  });
});
