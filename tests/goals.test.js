const test = require("node:test");
const assert = require("node:assert/strict");
const { loadApp } = require("./load-app");

const app = loadApp();
const { document } = app;
const run = code => { const value = app.run(code); return value !== null && typeof value === "object" ? JSON.parse(JSON.stringify(value)) : value; };
const offset = days => run(`dateKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() + (${days}), 12))`);
const goal = (id, saved, target, extra = {}) => ({ id, name: id, saved, target, deadline: offset(100), created: offset(-100), ...extra });
const setGoals = (goals, opening = 100000) => run(`data = cleanData(${JSON.stringify({
  accounts: [{ id: "main", name: "Main account", kind: "bank", opening }], rule: { type: "off", amount: 20 },
  goals, transfers: goals.filter(g => g.saved).map(g => ({ id: `seed-${g.id}`, amount: g.saved, date: offset(-30), destination: `goal:${g.id}` }))
})}); syncCategories(); render();`);
const click = selector => document.querySelector(selector).click();
const submit = selector => document.querySelector(selector).dispatchEvent(new app.window.Event("submit", { cancelable: true }));
const savedOf = id => run(`data.goals.find(g => g.id === "${id}").saved`);

test("a goal card shows the journey, a status, the amount and a plan to arrive on time", () => {
  setGoals([goal("trip", 2000, 8000)]);
  const card = document.querySelector('#goalsGrid .journey-card[data-goal="trip"]');
  assert.ok(card.querySelector("svg.journey .journey-flag"), "the path ends at a flag");
  assert.match(card.querySelector(".goal-chip").textContent, /Catch up/, "halfway through the time with 25% saved is behind");
  assert.ok(card.querySelector(".journey-ghost"), "a marker shows where you would need to be today");
  assert.match(card.textContent, /2,000\.00 MAD/); assert.match(card.textContent, /of 8,000\.00 MAD · 25%/);
  assert.match(card.querySelector(".journey-plan").textContent, /a week to arrive on time · 100 days left/);
  setGoals([goal("trip", 5000, 8000)]);
  assert.match(document.querySelector(".goal-chip").textContent, /On track/);
  setGoals([goal("trip", 8000, 8000)]);
  assert.match(document.querySelector(".goal-chip").textContent, /Reached/);
  assert.equal(document.querySelector(".journey-ghost"), null, "no pace marker once the goal is reached");
});

test("the summary adds up all goals and names the next deadline", () => {
  setGoals([goal("trip", 1000, 4000, { deadline: offset(40) }), goal("laptop", 500, 6000, { deadline: offset(200) })]);
  const summary = document.querySelector("#goalsSummary").textContent;
  assert.match(summary, /1,500\.00 MAD/); assert.match(summary, /of 10,000\.00 MAD · 2 goals/); assert.match(summary, /Next: trip in 40 days/);
});

test("the goal sheet adds and takes out money, celebrates milestones, and can be undone", () => {
  setGoals([goal("trip", 450, 1000)]);
  const balance = run("allBalance()");
  click('[data-open-goal="trip"]');
  assert.ok(document.querySelector("#goalSheetModal").classList.contains("open"));
  assert.equal(document.querySelector("#goalSheetTitle").textContent, "trip");
  click('#goalSheetBody [data-goal-quick="100"]');
  assert.equal(savedOf("trip"), 550); assert.equal(run("allBalance()"), balance - 100);
  assert.match(document.querySelector("#toast").textContent, /Halfway there!/);
  document.querySelector("#goalQuickAmount").value = "50"; click("#goalTakeOut");
  assert.equal(savedOf("trip"), 500);
  assert.match(document.querySelector("#goalSheetBody .pot-history").textContent, /Taken out/);
  assert.equal(run(`data.transfers.filter(t => t.destination === "goal:trip").reduce((s, t) => s + t.amount, 0)`), 500, "history matches the amount saved");
  run("undoLast()"); assert.equal(savedOf("trip"), 550);
});

test("you can't add more than your balance or take out more than the goal holds", () => {
  setGoals([goal("trip", 0, 1000)], 80);
  click('[data-open-goal="trip"]'); click('#goalSheetBody [data-goal-quick="100"]');
  assert.equal(savedOf("trip"), 0);
  document.querySelector("#goalQuickAmount").value = "10"; click("#goalTakeOut");
  assert.equal(savedOf("trip"), 0);
});

test("goals can be edited: name, target, deadline, colour and icon", () => {
  setGoals([goal("trip", 100, 1000)]);
  click('[data-open-goal="trip"]'); click('#goalSheetBody .edit-goal');
  assert.equal(document.querySelector("#goalModal h2").textContent, "Edit goal");
  assert.equal(document.querySelector("#goalName").value, "trip");
  document.querySelector("#goalName").value = "Lisbon trip"; document.querySelector("#goalTarget").value = "1500";
  document.querySelector('#goalColorPicker input[value="orange"]').checked = true;
  document.querySelector('#goalIconPicker input[value="plane"]').checked = true;
  submit("#goalForm");
  assert.deepEqual(run(`(g => [g.name, g.target, g.color, g.icon, g.saved])(data.goals[0])`), ["Lisbon trip", 1500, "orange", "plane", 100]);
  assert.match(document.querySelector(".journey-card").getAttribute("style"), /--pot-orange/);
  assert.equal(run("data.goals.length"), 1, "editing doesn't create a second goal");
});

test("a new goal starts today with a colour and icon you choose", () => {
  setGoals([]);
  click("#addGoalBtn");
  assert.equal(document.querySelector("#goalModal h2").textContent, "New goal");
  document.querySelector("#goalName").value = "Laptop"; document.querySelector("#goalTarget").value = "9000"; document.querySelector("#goalDeadline").value = offset(180);
  document.querySelector('#goalIconPicker input[value="shopping"]').checked = true;
  submit("#goalForm");
  assert.deepEqual(run(`(g => [g.name, g.target, g.saved, g.created, g.icon])(data.goals[0])`), ["Laptop", 9000, 0, offset(0), "shopping"]);
});

test("deleting a goal from its sheet returns its money and closes the sheet", () => {
  setGoals([goal("trip", 300, 1000)]);
  const balance = run("allBalance()");
  click('[data-open-goal="trip"]'); click('#goalSheetBody .delete-goal');
  assert.equal(run("data.goals.length"), 0); assert.equal(run("allBalance()"), balance + 300);
  assert.equal(document.querySelector("#goalSheetModal").classList.contains("open"), false);
});

test("old goals without colour or icon get sensible defaults", () => {
  const g = run(`cleanData({ goals: [{ id: "x", name: "Old", target: 100, saved: 10, deadline: "2027-01-01", color: "magenta", icon: "nope" }] }).goals[0]`);
  assert.equal(g.color, "purple"); assert.equal(g.icon, "goals");
});
