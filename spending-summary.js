import { meterBar } from "./charts.js";
import { money } from "./format.js";
import { el } from "./ui.js";

// compact keeps the figures on one line and tucks the category bars behind a toggle (the Spending page).
export function renderSpendingSummary(root, report, { compact = false } = {}) {
  const stats = el("dl", "stats");
  for (const [label, value] of [
    ["Recorded", money.format(report.total)],
    ["Entries", String(report.count)],
    ["Per day", money.format(report.average)],
  ]) {
    const tile = el("div", "stat");
    tile.append(el("dt", "", label), el("dd", "", value));
    stats.append(tile);
  }
  // Open by default where the summary has its own column; otherwise tucked away until asked for.
  const wasOpen = root.querySelector("details.by-category")?.open ?? matchMedia("(min-width: 60rem)").matches;
  const chart = el(compact ? "details" : "section", compact ? "by-category" : "card");
  chart.setAttribute("aria-label", "Spending by category");
  if (compact) {
    chart.open = wasOpen;
    chart.append(el("summary", "", "By category"));
  } else chart.append(el("h3", "", "By category"));
  if (report.categories.length === 0) {
    chart.append(el("p", "empty", "No spending this month"));
  } else {
    const rows = el("div", "bar-rows");
    const largest = report.categories[0].amount;
    for (const category of report.categories) {
      const row = el("div", "bar-row");
      row.append(
        el("span", "label", category.name),
        el("span", "value", money.format(category.amount)),
        meterBar(largest > 0 ? category.amount / largest : 0, "s2"),
      );
      rows.append(row);
    }
    chart.append(rows);
  }
  root.replaceChildren(stats, chart);
}
