import { currentDate, currentMonth, money, monthLabel } from "./format.js";
import { isActiveIn, monthAt, monthIndex, roundToSen } from "./calc.js";
import { MAX_AMOUNT, MAX_DESCRIPTION_LENGTH, isDate, isMonth } from "./rules.js";
import {
  DEFAULT_DIRECTION, SORT_KEYS, arrangeEntries, categoryChoices,
  deleteSpendingEntry, saveSpendingEntry, spendingReport,
} from "./spending.js";
import { renderSpendingSummary } from "./spending-summary.js";
import { onSwipe } from "./swipe.js";
import {
  discardForm, el, focusAction, formSnapshot, iconButton, syncSelectOptions,
} from "./ui.js";

// The chosen sort is a view preference, kept apart from the saved data so backups never carry it.
const SORT_STORAGE_KEY = "expenses-calculator:spending-sort";

function loadSort() {
  try {
    const saved = JSON.parse(localStorage.getItem(SORT_STORAGE_KEY));
    if (SORT_KEYS.includes(saved?.key) && (saved.direction === "asc" || saved.direction === "desc")) return saved;
  } catch {
    // Storage blocked or unreadable: fall back to newest first.
  }
  return { key: "date", direction: DEFAULT_DIRECTION.date };
}

function saveSort(sort) {
  try {
    localStorage.setItem(SORT_STORAGE_KEY, JSON.stringify(sort));
  } catch {
    // Storage blocked: the sort simply resets on reload.
  }
}

// The list always shows one month (named in the header), so dates drop the year: "Thu 24 Dec".
const dayFormat = new Intl.DateTimeFormat("en-MY", { weekday: "short", day: "numeric", month: "short" });
const shortDay = (date) => {
  const [year, month, day] = date.split("-").map(Number);
  return dayFormat.format(new Date(year, month - 1, day)).replace(",", "");
};
function dayHeading(date) {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const pad = (value) => String(value).padStart(2, "0");
  const yesterdayDate = `${yesterday.getFullYear()}-${pad(yesterday.getMonth() + 1)}-${pad(yesterday.getDate())}`;
  if (date === currentDate()) return `Today · ${shortDay(date)}`;
  if (date === yesterdayDate) return `Yesterday · ${shortDay(date)}`;
  return shortDay(date);
}

export function setupSpending({ getState, commit, newId }) {
  const byId = (id) => document.getElementById(id);
  const page = byId("page-spending");
  const shell = byId("spending-shell");
  const scroller = byId("spending-scroll");
  const dialog = byId("spending-dialog");
  const form = byId("spending-form");
  const field = (name) => form.elements.namedItem(name);
  const month = byId("spending-month");
  const categoryFilter = byId("spending-category-filter");
  const list = byId("spending-list");
  const message = byId("spending-message");
  const formMessage = byId("spending-form-message");
  const addButton = byId("spending-add");
  const chipBox = byId("spending-categories");
  const sheetMonth = byId("spending-sheet-month");
  let editingId = null;
  let baseline = "";
  let chipOrder = [];
  let lastCategory = null;
  let lastMonth = currentMonth();
  let sort = loadSort();
  month.value = lastMonth;
  field("amount").max = MAX_AMOUNT;
  field("description").maxLength = MAX_DESCRIPTION_LENGTH;

  const chips = () => [...chipBox.querySelectorAll('input[name="categoryId"]')];
  const selectedCategory = () => chips().find((chip) => chip.checked)?.value ?? "";
  const categoryName = (id) => getState().lifestyle.find((category) => category.id === id)?.name ?? "";

  function clearValidity() {
    for (const control of form.elements) control.setCustomValidity("");
  }

  // ---- layout: the list is the only thing that scrolls, so the summary never leaves the screen ----

  function fit() {
    if (page.getClientRects().length === 0) return;
    const top = shell.getBoundingClientRect().top + window.scrollY;
    shell.style.setProperty("--spending-top", `${Math.round(top)}px`);
  }

  // ---- category chips in the add sheet ----

  function syncChips() {
    const state = getState();
    const entryMonth = field("date").value.slice(0, 7);
    const checked = selectedCategory();
    const rank = (id) => (chipOrder.includes(id) ? chipOrder.indexOf(id) : chipOrder.length);
    const choices = [...state.lifestyle].sort((left, right) => rank(left.id) - rank(right.id));
    const inactive = (category) => isMonth(entryMonth) && !isActiveIn(category, entryMonth);
    const signature = JSON.stringify(choices.map((category) => [category.id, category.name, inactive(category)]));
    if (chipBox.dataset.signature !== signature) {
      chipBox.replaceChildren(...choices.map((category) => {
        const label = el("label", "chip-choice");
        const input = el("input");
        input.type = "radio";
        input.name = "categoryId";
        input.value = category.id;
        input.disabled = inactive(category);
        label.append(input, el("span", "", category.name));
        return label;
      }));
      chipBox.dataset.signature = signature;
      const keep = chips().find((chip) => chip.value === checked && !chip.disabled);
      if (keep) keep.checked = true;
    }
  }

  function syncSheetMonth() {
    const entryMonth = field("date").value.slice(0, 7);
    sheetMonth.textContent = isMonth(entryMonth) ? monthLabel(entryMonth) : "";
  }

  function afterDateChange() {
    clearValidity();
    syncChips();
    syncSheetMonth();
  }

  // Moves the entry's date by whole months, keeping the day where the month is long enough.
  function shiftEntryMonth(delta) {
    const value = isDate(field("date").value) ? field("date").value : currentDate();
    const day = Number(value.slice(8));
    const target = monthAt(monthIndex(value.slice(0, 7)) + delta);
    if (!isMonth(target)) return;
    const [targetYear, targetMonth] = target.split("-").map(Number);
    const lastDay = new Date(targetYear, targetMonth, 0).getDate();
    field("date").value = `${target}-${String(Math.min(day, lastDay)).padStart(2, "0")}`;
    afterDateChange();
  }

  function setEntryDate(offsetDays) {
    const date = new Date();
    date.setDate(date.getDate() + offsetDays);
    const pad = (value) => String(value).padStart(2, "0");
    field("date").value = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    afterDateChange();
  }

  // ---- the add / edit sheet ----

  function defaultDate() {
    return isMonth(month.value) && month.value !== currentMonth() ? `${month.value}-01` : currentDate();
  }

  function openSheet(entry = null) {
    if (dialog.open) return;
    const state = getState();
    if (state.lifestyle.length === 0) return;
    editingId = entry?.id ?? null;
    form.reset();
    clearValidity();
    formMessage.textContent = "";
    chipOrder = categoryChoices(state).map(({ id }) => id);
    field("date").value = entry?.date ?? defaultDate();
    chipBox.dataset.signature = "";
    syncChips();
    if (entry) {
      field("amount").value = entry.amount;
      field("description").value = entry.description;
      const own = chips().find((chip) => chip.value === entry.categoryId);
      if (own) own.checked = true;
    } else {
      const pick = chips().find((chip) => chip.value === lastCategory && !chip.disabled) ??
        chips().find((chip) => !chip.disabled);
      if (pick) pick.checked = true;
    }
    byId("spending-sheet-title").textContent = entry ? "Edit spending" : "New spending";
    const submit = byId("spending-submit");
    submit.textContent = entry ? "Save" : "Add";
    submit.setAttribute("aria-label", submit.textContent);
    byId("spending-again").hidden = Boolean(entry);
    syncSheetMonth();
    baseline = formSnapshot(form);
    dialog.showModal();
  }

  function closeSheet() {
    baseline = formSnapshot(form);
    if (dialog.open) dialog.close();
  }

  function requestClose() {
    if (discardForm(form, baseline)) closeSheet();
  }

  function returnFocus(id) {
    const row = id && [...list.children].find((node) => node.dataset.id === id);
    focusAction(row?.querySelector("button") ?? addButton);
  }

  dialog.addEventListener("close", () => {
    const id = editingId;
    editingId = null;
    returnFocus(id);
  });
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    requestClose();
  });
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) requestClose();
  });
  byId("spending-cancel").addEventListener("click", requestClose);
  addButton.addEventListener("click", () => openSheet());
  byId("spending-sheet-prev").addEventListener("click", () => shiftEntryMonth(-1));
  byId("spending-sheet-next").addEventListener("click", () => shiftEntryMonth(1));
  for (const button of form.querySelectorAll("[data-date-offset]")) {
    button.addEventListener("click", () => setEntryDate(Number(button.dataset.dateOffset)));
  }
  form.addEventListener("input", (event) => {
    clearValidity();
    formMessage.textContent = "";
    if (event.target === field("date")) {
      syncChips();
      syncSheetMonth();
    }
  });
  // Swiping the add sheet changes the month; editing a saved entry never does.
  onSwipe(dialog, shiftEntryMonth, { enabled: () => dialog.open && editingId === null });

  function save(again) {
    clearValidity();
    const state = getState();
    const category = state.lifestyle.find(({ id }) => id === selectedCategory());
    const date = field("date").value;
    if (!isDate(date)) field("date").setCustomValidity("Choose a valid date.");
    else if (category && !isActiveIn(category, date.slice(0, 7))) {
      field("date").setCustomValidity("This category is not active in that month.");
    }
    if (!category) chips()[0]?.setCustomValidity("Choose a category.");
    if (!form.reportValidity()) return;
    const entry = {
      id: editingId ?? newId(),
      date,
      categoryId: category.id,
      amount: roundToSen(Number(field("amount").value)),
      description: field("description").value.trim() || category.name,
    };
    let next;
    try {
      next = saveSpendingEntry(state, entry);
    } catch (error) {
      formMessage.textContent = error.message;
      return;
    }
    const outside = entry.date.slice(0, 7) !== month.value ||
      (categoryFilter.value && categoryFilter.value !== entry.categoryId);
    const text = `${editingId ? "Entry updated in your changes" : "Entry added to your changes"}${outside ? " outside these filters." : "."}`;
    lastCategory = category.id;
    message.textContent = text;
    if (again && !editingId) {
      field("amount").value = "";
      field("description").value = "";
      formMessage.textContent = text;
      baseline = formSnapshot(form);
      commit(next);
      field("amount").focus({ preventScroll: true });
      return;
    }
    const savedId = editingId;
    closeSheet();
    commit(next);
    returnFocus(savedId);
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    save(event.submitter?.value === "again");
  });

  // ---- the list ----

  function remove(entry) {
    if (!confirm(`Delete "${entry.description}"?`)) return;
    let next;
    try {
      next = deleteSpendingEntry(getState(), entry.id);
    } catch (error) {
      message.textContent = error.message;
      return;
    }
    message.textContent = "Entry removed from your changes.";
    commit(next);
    focusAction(list.querySelector("button") ?? list);
  }

  function buildRow(item) {
    const row = el("li");
    row.dataset.id = item.id;
    if (item.type === "group") {
      row.className = "group-row";
      const label = sort.key === "date" ? dayHeading(item.key) : categoryName(item.key);
      row.append(
        el("span", "label", label),
        el("span", "count", item.count === 1 ? "1 entry" : `${item.count} entries`),
        el("span", "total", money.format(item.total)),
      );
      return row;
    }
    const { entry } = item;
    const actions = el("div", "actions");
    actions.append(
      iconButton({ name: "edit", label: `Edit ${entry.description}`, onClick: () => openSheet(entry) }),
      iconButton({ name: "trash", label: `Delete ${entry.description}`, className: "danger", onClick: () => remove(entry) }),
    );
    const detail = {
      date: categoryName(entry.categoryId),
      category: shortDay(entry.date),
      amount: `${shortDay(entry.date)} · ${categoryName(entry.categoryId)}`,
    }[sort.key];
    row.append(
      el("div", "name", entry.description),
      el("div", "cost", money.format(entry.amount)),
      el("div", "detail", detail),
      actions,
    );
    return row;
  }

  function syncSortButtons() {
    for (const button of page.querySelectorAll(".sort-btn")) {
      const active = button.dataset.sort === sort.key;
      button.setAttribute("aria-pressed", String(active));
      if (active) button.dataset.direction = sort.direction;
      else delete button.dataset.direction;
      button.setAttribute(
        "aria-label",
        active ? `${button.textContent}, ${sort.direction === "asc" ? "ascending" : "descending"}` : button.textContent,
      );
    }
  }

  for (const button of page.querySelectorAll(".sort-btn")) {
    button.addEventListener("click", () => {
      const key = button.dataset.sort;
      sort = key === sort.key
        ? { key, direction: sort.direction === "asc" ? "desc" : "asc" }
        : { key, direction: DEFAULT_DIRECTION[key] };
      saveSort(sort);
      render();
      scroller.scrollTop = 0;
    });
  }

  // ---- months ----

  function slide(delta) {
    scroller.classList.remove("slide-next", "slide-prev");
    void scroller.offsetWidth;
    scroller.classList.add(delta > 0 ? "slide-next" : "slide-prev");
  }

  function shiftMonth(delta) {
    if (!isMonth(month.value)) return;
    const target = monthAt(monthIndex(month.value) + delta);
    if (!isMonth(target)) return;
    month.value = target;
    message.textContent = "";
    slide(delta);
    render();
    scroller.scrollTop = 0;
  }

  byId("spending-prev").addEventListener("click", () => shiftMonth(-1));
  byId("spending-next").addEventListener("click", () => shiftMonth(1));
  onSwipe(shell, shiftMonth, { enabled: () => !dialog.open });
  for (const filter of [month, categoryFilter]) {
    filter.addEventListener("change", () => {
      message.textContent = "";
      render();
      scroller.scrollTop = 0;
    });
  }

  document.addEventListener("keydown", (event) => {
    if (event.key.toLowerCase() !== "n" || event.ctrlKey || event.metaKey || event.altKey) return;
    if (page.getClientRects().length === 0 || dialog.open || addButton.hidden) return;
    if (event.target.closest?.("input, select, textarea, [contenteditable]")) return;
    event.preventDefault();
    openSheet();
  });
  window.addEventListener("resize", fit);

  // ---- render ----

  function render() {
    const state = getState();
    const nowMonth = currentMonth();
    if (!dialog.open && month.value === lastMonth && nowMonth !== lastMonth) month.value = nowMonth;
    lastMonth = nowMonth;
    syncSelectOptions(categoryFilter, [
      { value: "", label: "All categories" },
      ...state.lifestyle.map(({ id, name }) => ({ value: id, label: name })),
    ]);
    byId("spending-no-categories").hidden = state.lifestyle.length > 0;
    addButton.hidden = state.lifestyle.length === 0;
    if (dialog.open) {
      if (editingId && !state.spending.some(({ id }) => id === editingId)) closeSheet();
      else syncChips();
    }
    for (const control of [byId("spending-prev"), byId("spending-next")]) control.disabled = !isMonth(month.value);
    if (!isMonth(month.value)) {
      month.setCustomValidity("Choose a valid month.");
      byId("spending-summary").replaceChildren();
      list.replaceChildren();
      byId("spending-empty").hidden = true;
      message.textContent = "Choose a valid month.";
      fit();
      return;
    }
    month.setCustomValidity("");
    const report = spendingReport(state, month.value, categoryFilter.value || null);
    renderSpendingSummary(byId("spending-summary"), report, { compact: true });
    list.replaceChildren(...arrangeEntries(report.entries, state.lifestyle, sort).map(buildRow));
    syncSortButtons();
    byId("spending-empty").hidden = report.count > 0;
    fit();
  }

  function reset() {
    if (dialog.open) closeSheet();
    editingId = null;
    form.reset();
    clearValidity();
    formMessage.textContent = "";
    message.textContent = "";
  }

  return { render, reset };
}
