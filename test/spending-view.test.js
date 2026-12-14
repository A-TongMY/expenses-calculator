import { test } from "node:test";
import assert from "node:assert/strict";
import { arrangeEntries, categoryChoices } from "../spending.js";
import { swipeDirection } from "../swipe.js";

const food = { id: "food", name: "Food", low: 1, high: 2, everyMonths: 1 };
const fuel = { id: "fuel", name: "Fuel", low: 1, high: 2, everyMonths: 1 };
const salon = { id: "salon", name: "Salon", low: 1, high: 2, everyMonths: 1 };
const entry = (id, date, categoryId, amount) => ({ id, date, categoryId, amount, description: id });
// Newest first, as spendingReport returns them.
const entries = [
  entry("c", "2026-10-02", "food", 5),
  entry("b", "2026-10-02", "fuel", 20),
  entry("a", "2026-10-01", "food", 50),
];
const ids = (rows) => rows.map((row) => (row.type === "group" ? `[${row.id}]` : row.id)).join(" ");

test("date sort groups by day with a subtotal, newest day first by default", () => {
  const rows = arrangeEntries(entries, [food, fuel]);
  assert.equal(ids(rows), "[date:2026-10-02] c b [date:2026-10-01] a");
  assert.equal(rows[0].total, 25);
  assert.equal(rows[0].count, 2);
  assert.equal(ids(arrangeEntries(entries, [food, fuel], { key: "date", direction: "asc" })), "[date:2026-10-01] a [date:2026-10-02] c b");
});

test("category sort groups by category name with subtotals", () => {
  const rows = arrangeEntries(entries, [fuel, food]);
  assert.equal(ids(arrangeEntries(entries, [fuel, food], { key: "category" })), "[category:food] c a [category:fuel] b");
  assert.equal(rows.length, 5);
  const food_ = arrangeEntries(entries, [fuel, food], { key: "category" })[0];
  assert.equal(food_.total, 55);
  assert.equal(ids(arrangeEntries(entries, [fuel, food], { key: "category", direction: "desc" })), "[category:fuel] b [category:food] c a");
});

test("amount sort is one flat list, largest first by default", () => {
  assert.equal(ids(arrangeEntries(entries, [food, fuel], { key: "amount" })), "a b c");
  assert.equal(ids(arrangeEntries(entries, [food, fuel], { key: "amount", direction: "asc" })), "c b a");
  assert.throws(() => arrangeEntries(entries, [food], { key: "nope" }), /Invalid Spending sort/);
});

test("the add sheet offers the most recently used category first, then Lifestyle order", () => {
  const state = { lifestyle: [food, fuel, salon], spending: [entry("x", "2026-09-01", "salon", 1), entry("y", "2026-08-01", "fuel", 1)] };
  assert.deepEqual(categoryChoices(state).map(({ id }) => id), ["salon", "fuel", "food"]);
  assert.deepEqual(categoryChoices({ lifestyle: [food, fuel], spending: [] }).map(({ id }) => id), ["food", "fuel"]);
});

test("only a clear, quick, mostly horizontal drag counts as a swipe", () => {
  assert.equal(swipeDirection({ dx: -90, dy: 5, ms: 200 }), 1);
  assert.equal(swipeDirection({ dx: 90, dy: -10, ms: 200 }), -1);
  assert.equal(swipeDirection({ dx: 40, dy: 0, ms: 200 }), 0);
  assert.equal(swipeDirection({ dx: 80, dy: 70, ms: 200 }), 0);
  assert.equal(swipeDirection({ dx: 120, dy: 0, ms: 1500 }), 0);
});
