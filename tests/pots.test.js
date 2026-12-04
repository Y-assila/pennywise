const test = require("node:test");
const assert = require("node:assert/strict");
const { loadApp } = require("./load-app");

const app = loadApp();
const { document } = app;
const run = code => { const value = app.run(code); return value !== null && typeof value === "object" ? JSON.parse(JSON.stringify(value)) : value; };
const offset = days => run(`dateKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() + (${days}), 12))`);
const pot = (id, saved, target, extra = {}) => ({ id, name: id, saved, target, color: "teal", ...extra });
// Pots are created through transfers, so the balance and each pot's history agree with `saved`.
const setPots = pots => run(`data = cleanData(${JSON.stringify({
  accounts: [{ id: "main", name: "Main account", kind: "bank", opening: 100000 }], rule: { type: "off", amount: 20 },
  pots, transfers: pots.filter(p => p.saved).map(p => ({ id: `seed-${p.id}`, amount: p.saved, date: offset(-30), destination: `pot:${p.id}` }))
})}); syncCategories(); render();`);
const saved = () => run("Object.fromEntries(data.pots.map(p => [p.id, p.saved]))");
const potTransfers = id => run(`data.transfers.filter(t => t.destination === "pot:${id}").reduce((s, t) => s + t.amount, 0)`);
const submit = selector => document.querySelector(selector).dispatchEvent(new app.window.Event("submit", { cancelable: true }));
const click = selector => document.querySelector(selector).click();
const openSheet = id => click(`[data-open-pot="${id}"]`);

test("money never moves between pots on its own", () => {
  setPots([pot("rent", 0, 1000, { due: offset(3) }), pot("gifts", 500, 500)]);
  run("unlocked = true; expandRecurringTransactions()");
  run(`refreshToday(new Date("${offset(1)}T08:00:00"))`);
  assert.deepEqual(saved(), { rent: 0, gifts: 500 });
  run("refreshToday(new Date()); unlocked = false");
});

test("the fill plan proposes the least important pots first and skips protected ones", () => {
  setPots([pot("emergency", 5000, 6000), pot("rent", 200, 1000), pot("safe", 900, 900, { locked: true }), pot("trip", 500, 2000), pot("gifts", 400, 500)]);
  assert.deepEqual(run(`fillPlan(data.pots[1]).map(p => [p.donor.id, p.amount])`), [["gifts", 400], ["trip", 400]]);
  assert.deepEqual(run(`fillPlan(data.pots[3]).map(p => p.donor.id)`), ["gifts"], "only pots below it are proposed");
  assert.equal(run(`fillPlan(data.pots[4]).length`), 0, "the least important pot has nothing below it");
});

test("you confirm the fill, can change amounts or untick a pot, and the balance stays the same", () => {
  setPots([pot("rent", 200, 1000), pot("trip", 500, 2000), pot("gifts", 400, 500)]);
  const balance = run("allBalance()");
  openSheet("rent"); click('.fill-pot[data-id="rent"]');
  assert.ok(document.querySelector("#fillModal").classList.contains("open"));
  assert.deepEqual(saved(), { rent: 200, trip: 500, gifts: 400 }, "opening the dialog moves nothing");
  document.querySelector('[data-amount="gifts"]').value = "150";
  document.querySelector('[data-donor="trip"]').checked = false;
  document.querySelector("#fillList").dispatchEvent(new app.window.Event("input", { bubbles: true }));
  assert.match(document.querySelector("#fillTotal").textContent, /Moving 150\.00 MAD · 650\.00 MAD still needed/);
  submit("#fillForm");
  assert.deepEqual(saved(), { rent: 350, trip: 500, gifts: 250 });
  assert.equal(run("allBalance()"), balance);
  for (const id of ["rent", "trip", "gifts"]) assert.equal(potTransfers(id), saved()[id], `${id}: history matches the amount saved`);
  run("renderSavingsLog()");
  const rows = [...document.querySelectorAll("#savingsLog .log-row.live")];
  assert.equal(rows.length, 1); assert.match(rows[0].textContent, /Moved from gifts to rent/);
  run("undoLast()");
  assert.deepEqual(saved(), { rent: 200, trip: 500, gifts: 400 });
});

test("a pot can never give more than it holds", () => {
  setPots([pot("rent", 0, 1000), pot("gifts", 100, 500)]);
  openSheet("rent"); click('.fill-pot[data-id="rent"]');
  document.querySelector('[data-amount="gifts"]').value = "999";
  submit("#fillForm");
  assert.deepEqual(saved(), { rent: 100, gifts: 0 });
});

test("the fill button only appears when a pot is short and a pot below it can give", () => {
  setPots([pot("full", 500, 500), pot("short", 0, 300), pot("empty", 0, 100), pot("locked", 400, 400, { locked: true })]);
  for (const id of ["full", "short", "empty", "locked"]) { openSheet(id); assert.equal(document.querySelectorAll("#potSheetBody .fill-pot").length, 0, id); }
  setPots([pot("short", 0, 300), pot("spare", 50, 100)]);
  openSheet("short"); assert.equal(document.querySelectorAll("#potSheetBody .fill-pot").length, 1);
  openSheet("spare"); assert.equal(document.querySelectorAll("#potSheetBody .fill-pot").length, 0, "nothing below the last pot");
});

test("you choose the order with the arrows, and it can be undone", () => {
  setPots([pot("trip", 600, 600), pot("rent", 0, 400)]);
  openSheet("rent"); click('.pot-move[data-id="rent"][data-dir="-1"]');
  assert.equal(document.querySelector("#potSheetRank").textContent, "#1", "the open sheet shows the new rank");
  assert.deepEqual(run("data.pots.map(p => p.id)"), ["rent", "trip"]);
  assert.deepEqual(saved(), { rent: 0, trip: 600 }, "changing the order moves no money");
  assert.equal(document.querySelector("#potsGrid .pot-rank").textContent, "#1");
  run("undoLast()");
  assert.deepEqual(run("data.pots.map(p => p.id)"), ["trip", "rent"]);
});

test("a due date is a reminder: the pot is highlighted when it is close and short", () => {
  setPots([pot("car", 100, 900, { due: offset(10) }), pot("later", 0, 900, { due: offset(90) }), pot("ready", 900, 900, { due: offset(5) })]);
  const cards = [...document.querySelectorAll("#potsGrid .pocket-card")];
  assert.deepEqual(cards.map(c => c.classList.contains("due-soon")), [true, false, false]);
  assert.match(cards[0].textContent, /800\.00 MAD needed in 10 days/);
  assert.match(cards[1].textContent, /a week to be ready on time/);
  assert.match(cards[2].textContent, /Full\. Well done!/);
});

test("editing a pot saves its date and protection", () => {
  setPots([pot("rent", 0, 300), pot("gifts", 500, 500)]);
  openSheet("rent"); click('.edit-pot[data-id="rent"]');
  assert.equal(document.querySelector("#potName").value, "rent");
  document.querySelector("#potDue").value = offset(7);
  document.querySelector("#potLocked").checked = true;
  submit("#potForm");
  assert.equal(run("data.pots[0].due"), offset(7));
  assert.equal(run("data.pots[0].locked"), true);
  assert.deepEqual(saved(), { rent: 0, gifts: 500 }, "saving a pot moves no money");
  const kept = run("cleanData(data)");
  assert.equal(kept.pots[0].due, offset(7)); assert.equal(kept.pots[0].locked, true);
});

test("deleting a pot returns exactly what it holds to the balance", () => {
  setPots([pot("rent", 0, 300), pot("gifts", 500, 500)]);
  run("movePotMoney(data.pots[1], data.pots[0], 300); render()");
  const balance = run("allBalance()");
  openSheet("rent"); click('.delete-pot[data-id="rent"]');
  assert.equal(run("allBalance()"), balance + 300);
  assert.equal(document.querySelector("#potSheetModal").classList.contains("open"), false, "the sheet closes with the pot");
  assert.equal(potTransfers("gifts"), 200);
});

test("a pocket card shows the amount, the share and one status line, and opens its sheet", () => {
  setPots([pot("trip", 1500, 3000)]);
  const card = document.querySelector('#potsGrid .pocket-card[data-pot="trip"]');
  assert.match(card.textContent, /1,500\.00 MAD/); assert.match(card.textContent, /of 3,000\.00 MAD · 50%/);
  assert.match(card.querySelector(".pocket-open").getAttribute("aria-label"), /^Open trip/);
  assert.equal(card.querySelector(".pocket-liquid").dataset.pct, "50");
  openSheet("trip");
  assert.ok(document.querySelector("#potSheetModal").classList.contains("open"));
  assert.equal(document.querySelector("#potSheetTitle").textContent, "trip");
  assert.deepEqual([...document.querySelectorAll("#potSheetBody .milestones li")].map(li => li.classList.contains("reached")), [true, true, false, false]);
});

test("quick add moves money from the balance into the pot, take out moves it back, and both can be undone", () => {
  setPots([pot("trip", 400, 1000)]);
  const balance = run("allBalance()");
  openSheet("trip"); click('#potSheetBody [data-quick="100"]');
  assert.deepEqual(saved(), { trip: 500 }); assert.equal(run("allBalance()"), balance - 100);
  assert.match(document.querySelector("#toast").textContent, /Halfway there!/, "crossing 50% is celebrated");
  document.querySelector("#potQuickAmount").value = "250"; click("#potTakeOut");
  assert.deepEqual(saved(), { trip: 250 }); assert.equal(run("allBalance()"), balance + 150);
  assert.equal(potTransfers("trip"), 250, "history matches the amount saved");
  assert.match(document.querySelector("#potSheetBody .pot-history").textContent, /Taken out/);
  run("undoLast()"); assert.deepEqual(saved(), { trip: 500 });
});

test("you can't add more than your balance or take out more than the pot holds", () => {
  run(`data = cleanData(${JSON.stringify({ accounts: [{ id: "main", name: "Main account", kind: "bank", opening: 300 }], rule: { type: "off", amount: 20 }, pots: [{ id: "trip", name: "trip", saved: 0, target: 1000, color: "teal" }] })}); syncCategories(); render();`);
  openSheet("trip"); click('#potSheetBody [data-quick="500"]');
  assert.deepEqual(saved(), { trip: 0 });
  document.querySelector("#potQuickAmount").value = "10"; click("#potTakeOut");
  assert.deepEqual(saved(), { trip: 0 });
});

test("pace: with recent savings the card says when it will be full", () => {
  run(`data = cleanData(${JSON.stringify({ accounts: [{ id: "main", name: "Main account", kind: "bank", opening: 10000 }], rule: { type: "off", amount: 20 }, pots: [{ id: "car", name: "car", saved: 600, target: 3000, color: "teal" }], transfers: [{ id: "a", amount: 300, date: offset(-70), destination: "pot:car" }, { id: "b", amount: 300, date: offset(-10), destination: "pot:car" }] })}); syncCategories(); render();`);
  assert.match(document.querySelector('.pocket-card[data-pot="car"] .pocket-status').textContent, /Full in about 12 months at your pace/);
});

test("one total: the banner shows the saved total, the overall share and each pot's part of it", () => {
  setPots([pot("trip", 300, 1000), pot("gifts", 100, 500)]);
  assert.equal(document.querySelector("#savedTotal").textContent, "400.00 MAD");
  assert.equal(document.querySelector("#savingsRing span").textContent, "27%");
  assert.match(document.querySelector("#emergencyProgress").textContent, /of 1,500\.00 MAD/);
  assert.ok(document.querySelector(".savings-hero #potsStrip"), "the colour bar lives in the banner");
  assert.equal(document.querySelectorAll("#potsStrip .strip-bar i").length, 2);
  assert.match(document.querySelector("#potsStrip .strip-legend").textContent, /trip ?75%.*gifts ?25%/);
});

test("each pot can have one of ten colours, an icon and a tag, shown on its pocket", () => {
  setPots([pot("trip", 300, 1000)]);
  openSheet("trip"); click('.edit-pot[data-id="trip"]');
  assert.equal(document.querySelectorAll('#potColorPicker input[name="potColor"]').length, 10);
  assert.ok(document.querySelectorAll('#potIconPicker input[name="potIcon"]').length >= 10);
  assert.ok(document.querySelectorAll("#potTagList option").length >= 5, "tag suggestions are offered");
  document.querySelector('#potColorPicker input[value="pink"]').checked = true;
  document.querySelector('#potIconPicker input[value="plane"]').checked = true;
  document.querySelector("#potTag").value = "Important";
  submit("#potForm");
  assert.deepEqual(run("[data.pots[0].color, data.pots[0].icon, data.pots[0].tag]"), ["pink", "plane", "Important"]);
  const card = document.querySelector('.pocket-card[data-pot="trip"]');
  assert.match(card.getAttribute("style"), /--pot-pink/);
  assert.equal(card.querySelector(".pocket-tag").textContent, "Important");
  assert.ok(card.querySelector(".pocket-icon svg path"), "the icon is drawn on the pocket");
});
