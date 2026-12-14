import { test } from "node:test";
import assert from "node:assert/strict";
import { projection } from "../calc.js";
import { periodLabel, repeatLabel } from "../format.js";
import { isOneTime, isValidCommitment, isValidLifestyle } from "../rules.js";

const holiday = { id: "c1", name: "Holiday", amount: 3000, everyMonths: 1, startMonth: "2027-03", endMonth: "2027-03" };

test("an expense that starts and ends in the same month is one-time", () => {
  assert.equal(isOneTime(holiday), true);
  assert.equal(isOneTime({ ...holiday, endMonth: "2027-04" }), false);
  assert.equal(isOneTime({ ...holiday, everyMonths: 12 }), false);
  assert.equal(isOneTime({ id: "c2", name: "Rent", amount: 1, everyMonths: 1 }), false);
});

test("a one-time commitment and lifestyle item are valid", () => {
  assert.equal(isValidCommitment(holiday), true);
  assert.equal(isValidLifestyle({ id: "l1", name: "Trip", low: 100, high: 200, everyMonths: 1, startMonth: "2027-03", endMonth: "2027-03" }), true);
});

test("a one-time expense counts in full in its month only", () => {
  const months = projection({ income: 5000, commitments: [holiday], lifestyle: [] }, "2027-01");
  const commitmentsByMonth = Object.fromEntries(months.map((m) => [m.month, m.commitments]));
  assert.equal(commitmentsByMonth["2027-02"], 0);
  assert.equal(commitmentsByMonth["2027-03"], 3000);
  assert.equal(commitmentsByMonth["2027-04"], 0);
});

test("labels say one-time and show the single month", () => {
  assert.equal(repeatLabel(holiday), "one-time");
  assert.equal(repeatLabel({ everyMonths: 1 }), "monthly");
  assert.equal(periodLabel(holiday), "Mar 2027");
});
