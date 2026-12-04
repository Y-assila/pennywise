/* Pennywise — savings pots ranked by importance.
   You choose the order: the first pot is the most important. A pot can have a "needed by" date as a reminder.
   Money never moves on its own. A pot that is short offers "Fill from less important pots": you see what
   each pot below it could give (least important first), adjust or untick, and confirm. Protected pots never give. */

const dueSoonDays = 30;
const round2 = value => Math.round(value * 100) / 100;
const daysUntil = key => Math.round((dateAtNoon(key) - dateAtNoon(todayKey())) / 86400000);
const potShort = pot => round2(Math.max(0, pot.target - pot.saved));
const potDueSoon = pot => { if (!pot.due || potShort(pot) <= 0) return false; const days = daysUntil(pot.due); return days >= 0 && days <= dueSoonDays; };

// What the less important pots could give, least important first, without overfilling the pot.
function fillPlan(pot) {
  const index = data.pots.indexOf(pot); let need = potShort(pot); const plan = [];
  for (let j = data.pots.length - 1; j > index && need > 0; j -= 1) {
    const donor = data.pots[j];
    if (donor.locked || donor.saved <= 0) continue;
    const amount = round2(Math.min(need, donor.saved)); need = round2(need - amount);
    plan.push({ donor, amount });
  }
  return plan;
}

// Moves money from one pot to another as a linked pair of transfers, so the balance never changes.
function movePotMoney(from, to, amount) {
  amount = round2(Math.min(amount, from.saved)); if (!(amount > 0)) return 0;
  from.saved = round2(from.saved - amount); to.saved = round2(to.saved + amount);
  const group = `move-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, date = todayKey();
  data.transfers.push({ id: `${group}-out`, amount: -amount, date, destination: `pot:${from.id}`, group });
  data.transfers.push({ id: `${group}-in`, amount, date, destination: `pot:${to.id}`, group });
  return amount;
}

// Money this pot received from other pots in the last 7 days.
function recentTopUps(pot) {
  return data.transfers.filter(t => t.group && t.amount > 0 && t.destination === `pot:${pot.id}` && daysUntil(t.date) >= -7).reduce((sum, t) => sum + t.amount, 0);
}

/* ---------- Pockets: each pot is a stitched pocket that fills up (the logo's idea) ---------- */
const potColor = pot => ({ teal: "var(--teal)", coral: "var(--coral)", purple: "var(--purple)", yellow: "var(--yellow)" })[pot.color] || `var(--pot-${pot.color || "teal"})`;
const potColorNames = { teal: "Teal", green: "Green", blue: "Blue", indigo: "Indigo", purple: "Purple", pink: "Pink", coral: "Coral", orange: "Orange", yellow: "Yellow", slate: "Slate" };
const potIcons = { savings: "Savings", shield: "Emergency", home: "Home", transport: "Car", plane: "Travel", gift: "Gift", health: "Health", heart: "Family", book: "Education", shopping: "Shopping", paw: "Pet", sparkles: "Dream" };
const potTagSuggestions = ["Essential", "Important", "Nice to have", "Emergency", "Bills", "Travel", "Gift", "Big purchase", "Education"];
const potPct = pot => Math.max(0, Math.min(100, Math.round(pot.saved / pot.target * 100)));
const potMilestones = [25, 50, 75, 100];
const motionOK = () => !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const pocketLevels = {}; // last fill shown for each pot, so a change animates from where it was

// Average money added per month over the last 90 days (top-ups from other pots included).
function potPace(pot) {
  const added = data.transfers.filter(t => t.destination === `pot:${pot.id}` && t.amount > 0 && daysUntil(t.date) >= -90 && daysUntil(t.date) <= 0).reduce((sum, t) => sum + t.amount, 0);
  return added / 3;
}

// One line that says where the pot stands and what would get it there.
function potStatus(pot) {
  const short = potShort(pot), days = pot.due ? daysUntil(pot.due) : null, pace = potPace(pot);
  if (short <= 0) return { text: tr("Full. Well done!"), tone: "done" };
  if (days !== null && days < 0) return { text: tr("Was due {d}", { d: dateAtNoon(pot.due).toLocaleDateString(locale(), { month: "short", day: "numeric" }) }), tone: "late" };
  if (days === 0) return { text: tr("Needed today · {m} short", { m: money(short) }), tone: "soon" };
  if (days !== null && days <= dueSoonDays) return { text: tr("{m} needed in {n} days", { m: money(short), n: days }), tone: "soon", plan: tr("About {m} a day", { m: money(Math.ceil(short / days)) }) };
  if (days !== null) { const weeks = Math.max(1, Math.round(days / 7)); return { text: tr("{m} a week to be ready on time", { m: money(Math.ceil(short / weeks)) }), tone: "plan" }; }
  if (pace > 0) { const months = Math.max(1, Math.ceil(short / pace)); return { text: tr(months === 1 ? "Full in about a month at your pace" : "Full in about {n} months at your pace", { n: months }), tone: "pace" }; }
  return { text: tr("{m} to go", { m: money(short) }), tone: "" };
}

function pocketSVG(pot, size = "card") {
  const pct = potPct(pot), id = `pk-${size}-${String(pot.id).replace(/[^\w-]/g, "")}`, from = pocketLevels[`${size}:${pot.id}`] ?? 0;
  // Fill by area, not height: the pocket narrows to a point, so equal heights hold unequal amounts.
  const width = 92, top = 30, waist = 92, tip = 122, vArea = width * (tip - waist) / 2, total = width * (waist - top) + vArea;
  const level = p => { const area = p / 100 * total; return area <= vArea ? tip - Math.sqrt(area * 2 * (tip - waist) / width) : waist - (area - vArea) / width; };
  const pocket = "M14 30H106V92c0 4-2 7-5.5 9L64 122a8 8 0 0 1-8 0L19.5 101C16 99 14 96 14 92Z";
  const ticks = [25, 50, 75].map(m => `<line x1="96" x2="104" y1="${level(m)}" y2="${level(m)}" class="pocket-tick${pct >= m ? " reached" : ""}"/>`).join("");
  return `<svg class="pocket pocket-at-${size}" viewBox="0 0 120 132" aria-hidden="true" focusable="false">
    <defs><clipPath id="${id}"><path d="${pocket}"/></clipPath></defs>
    <g class="pocket-coin${pct > 0 ? " show" : ""}"><circle cx="60" cy="22" r="14"/><circle cx="60" cy="22" r="8" class="pocket-coin-ring"/></g>
    <path d="${pocket}" class="pocket-bg"/>
    <g clip-path="url(#${id})"><g class="pocket-liquid" data-key="${size}:${h(pot.id)}" data-from="${level(from) - 6}" data-to="${level(pct) - 6}" data-pct="${pct}" style="transform:translateY(${level(from) - 6}px)">
      <path class="pocket-wave" d="M-60 6Q-45 0-30 6T0 6T30 6T60 6T90 6T120 6T150 6T180 6V140H-60Z"/></g></g>
    <path d="M30 44v46l30 17 30-17V44" class="pocket-stitch"/>${ticks}
    <path d="${pocket}" class="pocket-edge"/>
    <g class="pocket-icon"><circle cx="60" cy="62" r="15"/><svg x="50" y="52" width="20" height="20" viewBox="0 0 24 24">${pennywiseIconPaths[pot.icon] || pennywiseIconPaths.savings}</svg></g>
  </svg>`;
}

function potCardMarkup(pot, index) {
  const pct = potPct(pot), status = potStatus(pot), soon = potDueSoon(pot);
  return `<article class="pocket-card${pct >= 100 ? " full" : ""}${soon ? " due-soon" : ""}" style="--c:${potColor(pot)}" data-pot="${h(pot.id)}">
    <button type="button" class="pocket-open" data-open-pot="${h(pot.id)}" aria-label="${h(tr("Open {n}", { n: pot.name }))}, ${h(money(pot.saved))} ${h(tr("of {m}", { m: money(pot.target) }))}"></button>
    <div class="pocket-top"><span class="pot-rank" title="${h(tr("Importance"))}">#${index + 1}</span>${pot.tag ? `<span class="pocket-tag">${h(tr(pot.tag))}</span>` : ""}<span class="pocket-flags">${pot.locked ? `<span class="pocket-shield" role="img" aria-label="${h(tr("Protected"))}" title="${h(tr("Protected"))}">${iconMarkup("shield")}</span>` : ""}${soon ? `<span class="pocket-soon" aria-hidden="true"></span>` : ""}</span></div>
    ${pocketSVG(pot)}
    <h3 class="pocket-name">${h(pot.name)}</h3>
    <p class="pocket-amount"><strong>${money(pot.saved)}</strong><span>${h(tr("of {m}", { m: money(pot.target) }))} · ${pct}%</span></p>
    <p class="pocket-status ${status.tone}">${h(status.text)}</p>
    <button type="button" class="pocket-add" data-add-pot="${h(pot.id)}">＋ ${h(tr("Add"))}</button>
  </article>`;
}

// The strip above the pockets: where your saved money sits, one colour per pot.
function renderPotsStrip() {
  const box = $("#potsStrip"); if (!box) return;
  const total = data.pots.reduce((sum, p) => sum + p.saved, 0);
  if (!data.pots.length) { box.innerHTML = ""; return; }
  const segments = data.pots.filter(p => p.saved > 0).map(p => `<i style="--c:${potColor(p)};flex-grow:${p.saved}" title="${h(p.name)} · ${h(money(p.saved))}"></i>`).join("");
  box.innerHTML = `<div class="strip-bar" role="img" aria-label="${h(data.pots.map(p => `${p.name} ${money(p.saved)}`).join(", "))}">${segments || "<i class=\"empty\"></i>"}</div>
    <div class="strip-legend">${data.pots.map(p => `<span><i style="--c:${potColor(p)}"></i>${h(p.name)} <b>${total ? Math.round(p.saved / total * 100) : 0}%</b></span>`).join("")}</div>`;
}

// Fill levels rise smoothly from where they were to where they are now.
function animatePockets(root = document) {
  root.querySelectorAll(".pocket-liquid").forEach(g => {
    const to = Number(g.dataset.to), key = g.dataset.key;
    if (!motionOK()) { g.style.transform = `translateY(${to}px)`; pocketLevels[key] = Number(g.dataset.pct); return; }
    const frame = typeof requestAnimationFrame === "function" ? requestAnimationFrame : fn => setTimeout(fn, 16);
    frame(() => frame(() => { g.style.transform = `translateY(${to}px)`; })); // two frames: the start level is drawn first, then it rises
    pocketLevels[key] = Number(g.dataset.pct);
  });
}

/* ---------- The pot sheet: everything about one pot ---------- */
let sheetPotId = null;
function potHistory(pot) {
  return data.transfers.filter(t => t.destination === `pot:${pot.id}`).sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.id).localeCompare(String(a.id))).slice(0, 6).map(t => {
    const other = t.group ? data.transfers.find(x => x.group === t.group && x !== t) : null, otherPot = other ? data.pots.find(p => `pot:${p.id}` === other.destination) : null;
    const label = t.automatic || String(t.id).startsWith("rule-") ? tr("Savings rule") : other ? tr(t.amount > 0 ? "From {n}" : "To {n}", { n: otherPot ? otherPot.name : tr("Deleted") }) : tr(t.amount > 0 ? "Added" : "Taken out");
    return `<li><span>${h(dateAtNoon(t.date).toLocaleDateString(locale(), { month: "short", day: "numeric" }))}</span><span>${h(label)}</span><strong class="${t.amount > 0 ? "in" : "out"}"><bdi dir="ltr">${t.amount > 0 ? "+" : "−"}${h(money(Math.abs(t.amount)))}</bdi></strong></li>`;
  }).join("");
}

function renderPotSheet() {
  const pot = data.pots.find(p => p.id === sheetPotId), box = $("#potSheetBody");
  if (!pot) { if ($("#potSheetModal").classList.contains("open")) closeModals(); return; }
  const index = data.pots.indexOf(pot), pct = potPct(pot), status = potStatus(pot), canFill = potShort(pot) > 0 && fillPlan(pot).length > 0, history = potHistory(pot);
  $("#potSheetTitle").textContent = pot.name; $("#potSheetRank").textContent = `#${index + 1}`;
  $("#potSheetLock").className = pot.locked || pot.tag ? "sheet-tags" : ""; $("#potSheetLock").innerHTML = `${pot.tag ? `<span class="pocket-tag">${h(tr(pot.tag))}</span>` : ""}${pot.locked ? `<span class="pocket-lock">${h(tr("Protected"))}</span>` : ""}`;
  $("#potSheetModal .modal").style.setProperty("--c", potColor(pot));
  box.innerHTML = `<div class="sheet-hero">${pocketSVG(pot, "sheet")}<div><p class="sheet-amount">${money(pot.saved)}</p><p class="muted">${h(tr("of {m}", { m: money(pot.target) }))}</p>
      <ol class="milestones" aria-label="${h(tr("Milestones"))}">${potMilestones.map(m => `<li class="${pct >= m ? "reached" : ""}">${m}%</li>`).join("")}</ol></div></div>
    <p class="pocket-status ${status.tone}">${h(status.text)}${status.plan ? ` · ${h(status.plan)}` : ""}</p>
    <div class="sheet-add"><div class="chips">${[50, 100, 500].map(v => `<button type="button" class="chip" data-quick="${v}">+${h(money(v).replace(/[.,]00(?=\D*$)/, ""))}</button>`).join("")}</div>
      <form id="potQuickForm" class="quick-form"><input type="number" id="potQuickAmount" min="0.01" step="0.01" inputmode="decimal" placeholder="${h(tr("Other amount"))}" aria-label="${h(tr("Amount"))}"><button class="primary-btn" type="submit">${h(tr("Add"))}</button><button class="text-btn" type="button" id="potTakeOut">${h(tr("Take out"))}</button></form>
      ${canFill ? `<button type="button" class="${potDueSoon(pot) ? "secondary-btn" : "text-btn"} fill-pot" data-id="${h(pot.id)}">${h(tr("Fill from less important pots"))}</button>` : ""}</div>
    ${history ? `<h3 class="sheet-sub">${h(tr("Recent"))}</h3><ul class="pot-history">${history}</ul>` : ""}
    <div class="sheet-actions"><button type="button" class="text-btn pot-move" data-dir="-1" data-id="${h(pot.id)}" ${index === 0 ? "disabled" : ""}>↑ ${h(tr("More important"))}</button><button type="button" class="text-btn pot-move" data-dir="1" data-id="${h(pot.id)}" ${index === data.pots.length - 1 ? "disabled" : ""}>↓ ${h(tr("Less important"))}</button><button type="button" class="text-btn edit-pot" data-id="${h(pot.id)}">${h(tr("Edit"))}</button><button type="button" class="text-btn delete-pot" data-id="${h(pot.id)}">${h(tr("Delete"))}</button></div>`;
  animatePockets(box);
}

function openPotSheet(pot, focusAdd) {
  sheetPotId = pot.id; renderPotSheet(); openOnly("#potSheetModal");
  if (focusAdd) setTimeout(() => $("#potQuickAmount")?.focus(), 60);
}

// Small celebrations: a coin drops into the pocket; crossing 50, 75 or 100% gets a burst and a word.
function celebrate(before, after, sheet = $("#potSheetBody"), coinSelector = ".pocket-at-sheet .pocket-coin") {
  if (motionOK()) {
    const coin = sheet?.querySelector(coinSelector);
    if (coin) { coin.classList.remove("drop"); void coin.getBoundingClientRect(); coin.classList.add("drop"); }
  }
  const crossed = [50, 75, 100].filter(m => before < m && after >= m).pop();
  if (!crossed) return null;
  if (motionOK() && sheet) {
    const burst = document.createElement("div"); burst.className = "burst"; burst.setAttribute("aria-hidden", "true");
    burst.innerHTML = Array.from({ length: 14 }, (_, i) => `<i style="--a:${i * 360 / 14}deg;--d:${50 + (i % 3) * 14}px"></i>`).join("");
    (sheet.querySelector(".sheet-hero") || sheet).appendChild(burst); setTimeout(() => burst.remove(), 1100);
  }
  return crossed === 100 ? (sheet?.id === "goalSheetBody" ? "Goal reached! Well done." : "Pot full! Well done.") : crossed === 75 ? "75%: almost there!" : "Halfway there!";
}

// Adds money from your available balance to the pot (or takes it back out).
function changePot(pot, amount, takeOut) {
  amount = round2(amount);
  if (!(amount > 0)) return toast("Enter a valid amount.");
  if (takeOut && amount > pot.saved) return toast("You can't withdraw more than is saved there.");
  if (!takeOut && amount > allBalance()) return toast("Transfer amount exceeds your available balance.");
  const before = potPct(pot);
  pushUndo(); pot.saved = round2(pot.saved + (takeOut ? -amount : amount));
  data.transfers.push({ id: `transfer-${Date.now()}`, amount: takeOut ? -amount : amount, date: todayKey(), destination: `pot:${pot.id}` });
  save(); render();
  const word = takeOut ? null : celebrate(before, potPct(pot));
  toast(word || (takeOut ? tr("{m} back in your balance.", { m: money(amount) }) : tr("{m} added to {n}.", { m: money(amount), n: pot.name })), "success", { undo: true });
}

document.addEventListener("click", event => {
  const open = event.target.closest("[data-open-pot], [data-add-pot]");
  if (open) { const pot = data.pots.find(p => String(p.id) === (open.dataset.openPot || open.dataset.addPot)); if (pot) openPotSheet(pot, Boolean(open.dataset.addPot)); return; }
  const quick = event.target.closest("[data-quick]");
  if (quick) { const pot = data.pots.find(p => p.id === sheetPotId); if (pot) changePot(pot, Number(quick.dataset.quick)); return; }
  if (event.target.closest("#potTakeOut")) { const pot = data.pots.find(p => p.id === sheetPotId), amount = number($("#potQuickAmount").value); if (!pot) return; if (!amount) { toast("Enter an amount to take out."); $("#potQuickAmount").focus(); return; } changePot(pot, amount, true); }
});
document.addEventListener("submit", event => {
  if (event.target.id !== "potQuickForm") return;
  event.preventDefault(); const pot = data.pots.find(p => p.id === sheetPotId); if (pot) changePot(pot, number($("#potQuickAmount").value));
});

// Called after the pots grid is drawn.
function afterPotsRender() {
  renderPotsStrip(); animatePockets($("#potsGrid"));
  if ($("#potSheetModal")?.classList.contains("open")) renderPotSheet();
}

/* ---------- Fill from less important pots (you confirm every move) ---------- */
let fillingPotId = null;
function openFill(pot) {
  fillingPotId = pot.id;
  $("#fillTitle").textContent = tr("Fill {n}", { n: pot.name });
  $("#fillIntro").textContent = tr("{n} needs {m}. Choose what each less important pot gives.", { n: pot.name, m: money(potShort(pot)) });
  $("#fillList").innerHTML = fillPlan(pot).map(({ donor, amount }) => `<div class="fill-row"><label class="check-row"><input type="checkbox" checked data-donor="${h(donor.id)}"> <span><strong>${h(donor.name)}</strong> <small class="muted">#${data.pots.indexOf(donor) + 1} · ${h(tr("{m} saved", { m: money(donor.saved) }))}</small></span></label><input type="number" min="0" step="0.01" max="${donor.saved}" value="${amount}" data-amount="${h(donor.id)}" aria-label="${h(tr("Amount from {n}", { n: donor.name }))}"></div>`).join("");
  updateFillTotal(); openOnly("#fillModal");
}
function fillChoices() {
  return $$("#fillList .fill-row").map(row => {
    const id = row.querySelector("[data-donor]").dataset.donor, donor = data.pots.find(p => String(p.id) === id);
    return { donor, amount: row.querySelector("[data-donor]").checked ? round2(Math.max(0, number(row.querySelector("[data-amount]").value))) : 0 };
  }).filter(c => c.donor && c.amount > 0);
}
function updateFillTotal() {
  const pot = data.pots.find(p => p.id === fillingPotId); if (!pot) return;
  const total = fillChoices().reduce((sum, c) => sum + Math.min(c.amount, c.donor.saved), 0);
  $("#fillTotal").textContent = tr("Moving {m} · {r} still needed", { m: money(total), r: money(Math.max(0, potShort(pot) - total)) });
  $("#fillConfirm").disabled = total <= 0;
}
$("#fillList").addEventListener("input", updateFillTotal);
$("#fillList").addEventListener("change", updateFillTotal);
$("#fillForm").onsubmit = event => {
  event.preventDefault();
  const pot = data.pots.find(p => p.id === fillingPotId), choices = fillChoices(); if (!pot || !choices.length) return;
  pushUndo(); const moved = choices.reduce((sum, c) => sum + movePotMoney(c.donor, pot, c.amount), 0);
  save(); render(); closeModals(); fillingPotId = null;
  toast(tr("Moved {m} to {n}.", { m: money(moved), n: pot.name }), "success", { undo: true });
};

/* ---------- Create and edit ---------- */
let editingPotId = null;
function openPotForm(pot) {
  editingPotId = pot ? pot.id : null;
  $("#potForm").reset();
  $("#potModalTitle").textContent = tr(pot ? "Edit savings pot" : "New savings pot");
  $("#potSubmit").textContent = tr(pot ? "Save pot" : "Create pot");
  const color = pot?.color || potColors[data.pots.length % potColors.length], icon = pot?.icon || "savings";
  $("#potColorPicker").innerHTML = `<legend>${h(tr("Color"))}</legend>` + potColors.map(c => `<label class="swatch" style="--c:${potColor({ color: c })}" title="${h(tr(potColorNames[c]))}"><input type="radio" name="potColor" value="${c}" ${c === color ? "checked" : ""} aria-label="${h(tr(potColorNames[c]))}"><span></span></label>`).join("");
  $("#potIconPicker").innerHTML = `<legend>${h(tr("Icon"))}</legend>` + Object.keys(potIcons).map(k => `<label class="icon-choice" title="${h(tr(potIcons[k]))}"><input type="radio" name="potIcon" value="${k}" ${k === icon ? "checked" : ""} aria-label="${h(tr(potIcons[k]))}"><span>${iconMarkup(k)}</span></label>`).join("");
  $("#potTagList").innerHTML = potTagSuggestions.map(t => `<option value="${h(tr(t))}"></option>`).join("");
  $("#potTag").value = pot?.tag ? tr(pot.tag) : "";
  if (pot) { $("#potName").value = pot.name; $("#potTarget").value = pot.target; $("#potDue").value = pot.due || ""; $("#potLocked").checked = pot.locked; }
  openOnly("#potModal");
}
$("#addPotBtn").onclick = () => openPotForm(null);
$("#potForm").onsubmit = event => {
  event.preventDefault();
  const target = number($("#potTarget").value), name = $("#potName").value.trim().slice(0, 80), due = $("#potDue").value || null;
  if (!(target > 0) || !name) return toast("Enter a valid pot name and target.");
  pushUndo();
  const fields = { name, target, color: $('input[name="potColor"]:checked')?.value || "teal", icon: $('input[name="potIcon"]:checked')?.value || "savings", tag: (t => potTagSuggestions.find(k => tr(k) === t) || t)($("#potTag").value.trim().slice(0, 18)), due, locked: $("#potLocked").checked };
  const existing = data.pots.find(p => p.id === editingPotId);
  if (existing) Object.assign(existing, fields); else data.pots.push({ id: `pot-${Date.now()}`, saved: 0, ...fields });
  save(); render(); closeModals(); editingPotId = null;
  toast(existing ? "Pot saved." : "Savings pot created.", "success", { undo: true });
};

document.addEventListener("click", event => {
  const fill = event.target.closest(".fill-pot");
  if (fill) { const pot = data.pots.find(p => String(p.id) === fill.dataset.id); if (pot) openFill(pot); return; }
  const edit = event.target.closest(".edit-pot");
  if (edit) { const pot = data.pots.find(p => String(p.id) === edit.dataset.id); if (pot) openPotForm(pot); return; }
  const move = event.target.closest(".pot-move");
  if (move) {
    const index = data.pots.findIndex(p => String(p.id) === move.dataset.id), next = index + Number(move.dataset.dir);
    if (index < 0 || next < 0 || next >= data.pots.length) return;
    pushUndo(); [data.pots[index], data.pots[next]] = [data.pots[next], data.pots[index]];
    save(); render(); toast("Order saved.", "success", { undo: true });
    $$(".pot-move").find(b => b.dataset.id === move.dataset.id && b.dataset.dir === move.dataset.dir && !b.disabled)?.focus(); // keep focus on the pot that moved
  }
});
