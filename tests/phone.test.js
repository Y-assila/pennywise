const test = require("node:test");
const assert = require("node:assert/strict");
const { loadApp } = require("./load-app");

const app = loadApp();
const { document } = app;
const run = code => { const value = app.run(code); return value !== null && typeof value === "object" ? JSON.parse(JSON.stringify(value)) : value; };
const day = n => run(`dateKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() - ${n}, 12))`);
const setData = obj => run(`data = cleanData(${JSON.stringify({ rule: { type: "off", amount: 20 }, ...obj })}); syncCategories(); render();`);
const tx = (id, extra) => ({ id, type: "expense", amount: 40, category: "Food", notes: id, date: day(1), ...extra });

test("an existing transaction opens as \"Edit transaction\" with a Delete button; a new one doesn't", () => {
  setData({ transactions: [tx("lunch")] });
  run("startTransaction()");
  assert.equal(document.querySelector("#transactionModal h2").textContent, "New transaction");
  assert.equal(document.querySelector("#deleteTransactionBtn").hidden, true);
  run("closeModals()");
  document.querySelector('.edit-transaction[data-id="lunch"]').click();
  assert.equal(document.querySelector("#transactionModal h2").textContent, "Edit transaction");
  assert.equal(document.querySelector("#deleteTransactionBtn").hidden, false);
});

test("Delete in the edit dialog removes the transaction, and Undo brings it back", () => {
  setData({ transactions: [tx("lunch"), tx("taxi", { category: "Transport" })] });
  document.querySelector('.edit-transaction[data-id="taxi"]').click();
  document.querySelector("#deleteTransactionBtn").click();
  assert.deepEqual(run("data.transactions.map(t => t.id)"), ["lunch"]);
  assert.equal(document.querySelector("#transactionModal").classList.contains("open"), false);
  run("undoLast()");
  assert.equal(run("data.transactions.length"), 2);
});

test("each Edit button says which transaction it opens, for screen readers", () => {
  setData({ transactions: [tx("lunch", { amount: 85 })] });
  const label = document.querySelector('#transactionTable .edit-transaction[data-id="lunch"]').getAttribute("aria-label");
  assert.match(label, /^Edit: Food −85\.00 MAD$/);
});

test("the Filters button folds the extra filters out and shows how many are active", () => {
  setData({ transactions: [tx("lunch"), tx("taxi", { category: "Transport" })] });
  const toggle = document.querySelector("#filtersToggle");
  assert.equal(toggle.textContent, "Filters");
  toggle.click();
  assert.equal(toggle.getAttribute("aria-expanded"), "true");
  assert.ok(document.querySelector("#filterExtra").classList.contains("open"));
  document.querySelector("#filterCategory").value = "Food";
  document.querySelector("#filterCategory").dispatchEvent(new app.window.Event("change"));
  assert.equal(toggle.textContent, "Filters (1)");
  assert.equal(run("document.querySelectorAll('#transactionTable .table-row').length"), 1);
  document.querySelector("#clearFilters").click();
  assert.equal(toggle.textContent, "Filters");
});

test("report table cells carry their column name, so tables can stack on phones", () => {
  setData({ transactions: [tx("lunch", { date: day(0) }), tx("salary", { type: "income", category: "Salary", amount: 9000, date: day(0) })] });
  run("renderReports()");
  const cell = document.querySelector("#reportBody .rp-table tbody td:nth-child(2)");
  assert.ok(cell, "a report table is drawn");
  assert.equal(cell.dataset.label, "Amount");
  assert.ok([...document.querySelectorAll("#reportBody .rp-table td")].every(td => "label" in td.dataset));
});
