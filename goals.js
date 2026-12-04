/* Pennywise — goals as journeys.
   A goal is a path from the day you started to a flag on its deadline. A coin marks how far your savings
   have come; a faint marker shows where you would need to be today to arrive on time. Tap a goal for its
   sheet: quick adds, take out, history, edit and delete. Uses the pockets' colours, icons and celebrations. */

const goalColor = goal => potColor({ color: goal.color || "purple" });
const goalPct = goal => Math.max(0, Math.min(100, Math.round(goal.saved / goal.target * 100)));
const journeyLevels = {}; // last position shown for each goal, so a change animates from where it was

// Share of the time between start and deadline that has passed (0–1).
function goalElapsed(goal) {
  const start = dateAtNoon(goal.created || todayKey()), end = dateAtNoon(goal.deadline);
  const total = Math.max(1, (end - start) / 86400000);
  return Math.min(1, Math.max(0, (dateAtNoon(todayKey()) - start) / 86400000 / total));
}

function goalInfo(goal) {
  const s = goalStatus(goal), short = round2(Math.max(0, goal.target - goal.saved)), days = daysUntil(goal.deadline);
  const chip = { Complete: ["Reached", "done"], "Past due": ["Past due", "late"], "On track": ["On track", "good"], "Catch up": ["Catch up", "behind"] }[s.status];
  let plan;
  if (short <= 0) plan = tr("Reached. Well done!");
  else if (days < 0) plan = tr("Deadline passed · {m} to go", { m: money(short) });
  else if (days === 0) plan = tr("Due today · {m} to go", { m: money(short) });
  else plan = tr(days === 1 ? "{m} a week to arrive on time · {n} day left" : "{m} a week to arrive on time · {n} days left", { m: money(Math.ceil(short / Math.max(1, Math.ceil(days / 7)))), n: days });
  const expected = round2(goal.target * goalElapsed(goal));
  return { chip: tr(chip[0]), tone: chip[1], plan, short, days, expected };
}

// The path: a gentle wave from start (left) to the flag (right). Positions are computed, so markers sit on it.
function journeySVG(goal, size = "card") {
  const pct = goalPct(goal), ghost = Math.round(goalElapsed(goal) * 100), key = `${size}:${goal.id}`, from = journeyLevels[key] ?? 0;
  const x0 = 16, x1 = 268, y = x => 42 - 9 * Math.sin((x - x0) / (x1 - x0) * Math.PI * 1.15);
  const at = p => { const x = x0 + (x1 - x0) * p / 100; return [round2(x), round2(y(x))]; };
  const line = p => { const pts = []; for (let i = 0; i <= 40; i += 1) { const [x, yy] = at(p * i / 40); pts.push(`${i ? "L" : "M"}${x} ${yy}`); } return pts.join(""); };
  const [cx, cy] = at(pct), [fx, fy] = at(from), [gx, gy] = at(ghost), [ex, ey] = at(100);
  const dots = [25, 50, 75].map(m => { const [x, yy] = at(m); return `<circle cx="${x}" cy="${yy}" r="3.2" class="journey-dot${pct >= m ? " reached" : ""}"/>`; }).join("");
  const length = 300; // the progress line is drawn with a dash that grows from the last position to the new one
  return `<svg class="journey journey-at-${size}" viewBox="0 0 300 70" aria-hidden="true" focusable="false">
    <path d="${line(100)}" class="journey-track"/>
    <path d="${line(100)}" class="journey-progress" pathLength="${length}" stroke-dasharray="${length}" data-key="${h(key)}" data-from="${length - length * from / 100}" data-to="${length - length * pct / 100}" data-pct="${pct}" style="stroke-dashoffset:${length - length * from / 100}"/>
    ${dots}
    ${pct < 100 && ghost > 0 && ghost < 100 ? `<g class="journey-ghost" transform="translate(${gx} ${gy})"><circle r="6"/></g>` : ""}
    <circle cx="${x0}" cy="${round2(y(x0))}" r="4" class="journey-start"/>
    <g class="journey-flag" transform="translate(${ex} ${ey})"><path d="M0 0V-26"/><path d="M0-26h16l-4 5 4 5H0z" class="journey-flag-cloth"/></g>
    <g class="journey-coin-wrap" data-from="${fx},${fy}" data-to="${cx},${cy}" style="transform:translate(${fx}px,${fy}px)"><g class="journey-coin"><circle r="9"/><circle r="5" class="journey-coin-ring"/></g></g>
  </svg>`;
}

function goalCardMarkup(goal) {
  const pct = goalPct(goal), info = goalInfo(goal);
  const deadline = dateAtNoon(goal.deadline).toLocaleDateString(locale(), { month: "short", day: "numeric", year: "numeric" });
  return `<article class="journey-card${pct >= 100 ? " done" : ""}" style="--c:${goalColor(goal)}" data-goal="${h(goal.id)}">
    <button type="button" class="journey-open" data-open-goal="${h(goal.id)}" aria-label="${h(tr("Open {n}", { n: goal.name }))}, ${h(money(goal.saved))} ${h(tr("of {m}", { m: money(goal.target) }))}, ${h(info.chip)}"></button>
    <div class="journey-head"><span class="journey-icon">${iconMarkup(goal.icon || "goals")}</span><h3>${h(goal.name)}</h3><span class="goal-chip ${info.tone}">${h(info.chip)}</span></div>
    ${journeySVG(goal)}
    <p class="journey-amount"><strong>${money(goal.saved)}</strong><span>${h(tr("of {m}", { m: money(goal.target) }))} · ${pct}%</span></p>
    <p class="journey-plan">${h(info.plan)}</p>
    <div class="journey-foot"><span>${iconMarkup("bell")}${h(deadline)}</span><button type="button" class="journey-add" data-add-goal="${h(goal.id)}">＋ ${h(tr("Add"))}</button></div>
  </article>`;
}

function renderGoalsSummary() {
  const box = $("#goalsSummary"); if (!box) return;
  if (!data.goals.length) { box.innerHTML = ""; return; }
  const saved = data.goals.reduce((sum, g) => sum + g.saved, 0), target = data.goals.reduce((sum, g) => sum + g.target, 0);
  const next = data.goals.filter(g => g.saved < g.target && daysUntil(g.deadline) >= 0).sort((a, b) => a.deadline.localeCompare(b.deadline))[0];
  box.innerHTML = `<div><strong>${h(money(saved))}</strong><span>${h(tr("of {m}", { m: money(target) }))} · ${h(tr(data.goals.length === 1 ? "{n} goal" : "{n} goals", { n: data.goals.length }))}</span></div>
    ${next ? `<p>${iconMarkup("bell")}<span>${h(tr("Next: {n} in {d} days", { n: next.name, d: daysUntil(next.deadline) }))}</span></p>` : ""}`;
}

// Progress lines grow and coins travel from where they were to where they are now.
function animateJourneys(root = document) {
  const frame = typeof requestAnimationFrame === "function" ? requestAnimationFrame : fn => setTimeout(fn, 16);
  root.querySelectorAll(".journey-progress").forEach(path => {
    journeyLevels[path.dataset.key] = Number(path.dataset.pct);
    if (!motionOK()) { path.style.strokeDashoffset = path.dataset.to; return; }
    frame(() => frame(() => { path.style.strokeDashoffset = path.dataset.to; }));
  });
  root.querySelectorAll(".journey-coin-wrap").forEach(coin => {
    const [x, y] = coin.dataset.to.split(",");
    if (!motionOK()) { coin.style.transform = `translate(${x}px,${y}px)`; return; }
    frame(() => frame(() => { coin.style.transform = `translate(${x}px,${y}px)`; }));
  });
}

/* ---------- The goal sheet ---------- */
let sheetGoalId = null;
function goalHistory(goal) {
  return data.transfers.filter(t => t.destination === `goal:${goal.id}`).sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.id).localeCompare(String(a.id))).slice(0, 6)
    .map(t => `<li><span>${h(dateAtNoon(t.date).toLocaleDateString(locale(), { month: "short", day: "numeric" }))}</span><span>${h(tr(t.amount > 0 ? "Added" : "Taken out"))}</span><strong class="${t.amount > 0 ? "in" : "out"}"><bdi dir="ltr">${t.amount > 0 ? "+" : "−"}${h(money(Math.abs(t.amount)))}</bdi></strong></li>`).join("");
}

function renderGoalSheet() {
  const goal = data.goals.find(g => g.id === sheetGoalId), box = $("#goalSheetBody");
  if (!goal) { if ($("#goalSheetModal").classList.contains("open")) closeModals(); return; }
  const pct = goalPct(goal), info = goalInfo(goal), history = goalHistory(goal);
  $("#goalSheetTitle").textContent = goal.name;
  $("#goalSheetChip").className = `goal-chip ${info.tone}`; $("#goalSheetChip").textContent = info.chip;
  $("#goalSheetModal .modal").style.setProperty("--c", goalColor(goal));
  box.innerHTML = `${journeySVG(goal, "sheet")}
    <div class="journey-sheet-amount"><p class="sheet-amount">${money(goal.saved)}</p><p class="muted">${h(tr("of {m}", { m: money(goal.target) }))} · ${pct}%</p></div>
    <ol class="milestones" aria-label="${h(tr("Milestones"))}">${potMilestones.map(m => `<li class="${pct >= m ? "reached" : ""}">${m}%</li>`).join("")}</ol>
    <p class="journey-plan">${h(info.plan)}</p>
    ${info.short > 0 && info.days > 0 ? `<p class="journey-where">${h(tr(goal.saved >= info.expected ? "To arrive on time you'd need {m} by today, and you have {s}. Keep going!" : "To arrive on time you'd need {m} by today; you have {s}.", { m: money(info.expected), s: money(goal.saved) }))}</p>` : ""}
    <div class="sheet-add"><div class="chips">${[50, 100, 500].map(v => `<button type="button" class="chip" data-goal-quick="${v}">+${h(money(v).replace(/[.,]00(?=\D*$)/, ""))}</button>`).join("")}</div>
      <form id="goalQuickForm" class="quick-form"><input type="number" id="goalQuickAmount" min="0.01" step="0.01" inputmode="decimal" placeholder="${h(tr("Other amount"))}" aria-label="${h(tr("Amount"))}"><button class="primary-btn" type="submit">${h(tr("Add"))}</button><button class="text-btn" type="button" id="goalTakeOut">${h(tr("Take out"))}</button></form></div>
    ${history ? `<h3 class="sheet-sub">${h(tr("Recent"))}</h3><ul class="pot-history">${history}</ul>` : ""}
    <div class="sheet-actions"><button type="button" class="text-btn edit-goal" data-id="${h(goal.id)}">${h(tr("Edit"))}</button><button type="button" class="text-btn delete-goal" data-id="${h(goal.id)}">${h(tr("Delete"))}</button></div>`;
  animateJourneys(box);
}

function openGoalSheet(goal, focusAdd) {
  sheetGoalId = goal.id; renderGoalSheet(); openOnly("#goalSheetModal");
  if (focusAdd) setTimeout(() => $("#goalQuickAmount")?.focus(), 60);
}

function changeGoal(goal, amount, takeOut) {
  amount = round2(amount);
  if (!(amount > 0)) return toast("Enter a valid amount.");
  if (takeOut && amount > goal.saved) return toast("You can't withdraw more than is saved there.");
  if (!takeOut && amount > allBalance()) return toast("Transfer amount exceeds your available balance.");
  const before = goalPct(goal);
  pushUndo(); goal.saved = round2(goal.saved + (takeOut ? -amount : amount));
  data.transfers.push({ id: `transfer-${Date.now()}`, amount: takeOut ? -amount : amount, date: todayKey(), destination: `goal:${goal.id}` });
  save(); render();
  const word = takeOut ? null : celebrate(before, goalPct(goal), $("#goalSheetBody"), ".journey-at-sheet .journey-coin");
  toast(word || (takeOut ? tr("{m} back in your balance.", { m: money(amount) }) : tr("{m} added to {n}.", { m: money(amount), n: goal.name })), "success", { undo: true });
}

/* ---------- Create and edit ---------- */
let editingGoalId = null;
function openGoalForm(goal) {
  editingGoalId = goal ? goal.id : null;
  $("#goalForm").reset();
  $("#goalModal h2").textContent = tr(goal ? "Edit goal" : "New goal");
  $("#goalSubmit").textContent = tr(goal ? "Save goal" : "Create goal");
  const color = goal?.color || ["purple", "blue", "pink", "green", "orange", "indigo"][data.goals.length % 6], icon = goal?.icon || "goals";
  $("#goalColorPicker").innerHTML = `<legend>${h(tr("Color"))}</legend>` + potColors.map(c => `<label class="swatch" style="--c:${potColor({ color: c })}" title="${h(tr(potColorNames[c]))}"><input type="radio" name="goalColor" value="${c}" ${c === color ? "checked" : ""} aria-label="${h(tr(potColorNames[c]))}"><span></span></label>`).join("");
  const icons = { goals: "Goal", ...potIcons };
  $("#goalIconPicker").innerHTML = `<legend>${h(tr("Icon"))}</legend>` + Object.keys(icons).map(k => `<label class="icon-choice" title="${h(tr(icons[k]))}"><input type="radio" name="goalIcon" value="${k}" ${k === icon ? "checked" : ""} aria-label="${h(tr(icons[k]))}"><span>${iconMarkup(k)}</span></label>`).join("");
  if (goal) { $("#goalName").value = goal.name; $("#goalTarget").value = goal.target; $("#goalDeadline").value = goal.deadline; }
  openOnly("#goalModal");
}
$("#addGoalBtn").onclick = () => openGoalForm(null);
$("#goalForm").onsubmit = event => {
  event.preventDefault();
  const target = number($("#goalTarget").value), name = $("#goalName").value.trim().slice(0, 80), deadline = $("#goalDeadline").value;
  if (!(target > 0) || !deadline || !name) return toast("Enter a valid target and deadline.");
  pushUndo();
  const fields = { name, target, deadline, color: $('input[name="goalColor"]:checked')?.value || "purple", icon: $('input[name="goalIcon"]:checked')?.value || "goals" };
  const existing = data.goals.find(g => g.id === editingGoalId);
  if (existing) Object.assign(existing, fields); else data.goals.push({ id: `goal-${Date.now()}`, saved: 0, created: todayKey(), ...fields });
  save(); render(); closeModals(); editingGoalId = null;
  toast(existing ? "Goal saved." : "Goal created. You’ve got this!", "success", { undo: true });
};

document.addEventListener("click", event => {
  const open = event.target.closest("[data-open-goal], [data-add-goal]");
  if (open) { const goal = data.goals.find(g => String(g.id) === (open.dataset.openGoal || open.dataset.addGoal)); if (goal) openGoalSheet(goal, Boolean(open.dataset.addGoal)); return; }
  const quick = event.target.closest("[data-goal-quick]");
  if (quick) { const goal = data.goals.find(g => g.id === sheetGoalId); if (goal) changeGoal(goal, Number(quick.dataset.goalQuick)); return; }
  const edit = event.target.closest(".edit-goal");
  if (edit) { const goal = data.goals.find(g => String(g.id) === edit.dataset.id); if (goal) openGoalForm(goal); return; }
  if (event.target.closest("#goalTakeOut")) { const goal = data.goals.find(g => g.id === sheetGoalId), amount = number($("#goalQuickAmount").value); if (!goal) return; if (!amount) { toast("Enter an amount to take out."); $("#goalQuickAmount").focus(); return; } changeGoal(goal, amount, true); }
});
document.addEventListener("submit", event => {
  if (event.target.id !== "goalQuickForm") return;
  event.preventDefault(); const goal = data.goals.find(g => g.id === sheetGoalId); if (goal) changeGoal(goal, number($("#goalQuickAmount").value));
});

// Called after the goals grid is drawn.
function afterGoalsRender() {
  renderGoalsSummary(); animateJourneys($("#goalsGrid"));
  if ($("#goalSheetModal")?.classList.contains("open")) renderGoalSheet();
}
