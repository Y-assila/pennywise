/* Pennywise — add transactions by pasting bank SMS messages.
   Banks send a text for each card payment, withdrawal or transfer. Paste one or many: Pennywise reads the
   amount, direction, shop and date, shows what it understood, and adds what you confirm. Everything happens
   on the device. On Android, an installed Pennywise also appears in the share menu, so a text can be sent
   straight from the Messages app. */

const smsCurrency = () => {
  const extra = { EUR: "EUR|€|euros?", USD: "USD|\\$|dollars?", GBP: "GBP|£" }[data.settings.currency] || "";
  return `MAD|DHS?|Dhs?|dhs?|dirhams?|درهم|دراهم${extra ? "|" + extra : ""}`;
};
const smsNumber = "\\d{1,3}(?:[ \\u00a0\\u202f.,]\\d{3})*(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?";
// Amounts that describe the account, not the transaction.
const smsBalanceWords = /(solde|disponible|balance|available|plafond|limit|reste|الرصيد|رصيد|المتاح)[^\d]{0,24}$/i;
const smsSkipWords = /(\bcode\b|\botp\b|mot de passe|password|v[ée]rification|verification|\bpin\b|رمز|كلمة السر)/i;
const smsIncomeWords = /(en votre faveur|re[çc]u|cr[ée]dit[ée]|credited|received|deposit|versement|vers[ée]|salaire|virement entrant|إيداع|تحويل وارد|توصلتم|استلمتم|تم إيداع|لفائدتكم)/i;
const smsWithdrawWords = /(retrait|\bgab\b|\bdab\b|\batm\b|withdrawal|cash ?out|سحب)/i;
const smsExpenseWords = /(paiement|payement|achat|d[ée]bit|pr[ée]l[èe]vement|purchase|payment|paid|spent|virement [ée]mis|virement vers|en faveur de|au profit de|b[ée]n[ée]ficiaire|transfer to|sent to|transaction|\btpe\b|e-?commerce|أداء|شراء|دفع|خصم|اقتطاع)/i;
const smsNotMerchant = new Set(["MAD", "DH", "DHS", "CB", "TPE", "GAB", "DAB", "ATM", "OTP", "SMS", "CIH", "BMCE", "BOA", "BANK", "BANQUE", "BP", "CDM", "SG", "AWB", "CFG", "BCP", "CAM", "ATTIJARIWAFA", "BARID", "POPULAIRE", "CARTE", "VISA", "MASTERCARD", "LE", "LA", "DE", "DU", "AU", "EUR", "USD"]);

// Splits pasted text into messages: blank lines separate messages; without them, each line with an amount is one.
function splitSms(text) {
  const clean = String(text || "").replace(/\r/g, "").trim(); if (!clean) return [];
  const blocks = clean.split(/\n\s*\n/).map(b => b.trim()).filter(Boolean);
  if (blocks.length > 1) return blocks;
  const lines = clean.split("\n").map(l => l.trim()).filter(Boolean);
  const amountLine = new RegExp(`(${smsNumber})\\s*(${smsCurrency()})|(${smsCurrency()})\\s*(${smsNumber})`, "i");
  if (lines.length < 2) return [clean];
  // One message per line when several lines have amounts, or when every line stands alone (a payment, a code…).
  if (lines.filter(l => amountLine.test(l)).length > 1 || lines.every(l => smsSkipWords.test(l) || parseSms(l))) return lines;
  return [clean.replace(/\n/g, " ")];
}

function smsAmount(text) {
  const pattern = new RegExp(`(?:(${smsCurrency()})\\s*(${smsNumber}))|(?:(${smsNumber})\\s*(${smsCurrency()}))(?![a-z])`, "gi");
  for (const match of text.matchAll(pattern)) {
    if (smsBalanceWords.test(text.slice(Math.max(0, match.index - 30), match.index))) continue;
    if (/\*\s*$/.test(text.slice(0, match.index))) continue; // a masked card number such as ***1234
    const value = parseAmount(match[2] || match[3]);
    if (Number.isFinite(value) && Math.abs(value) > 0) return Math.round(Math.abs(value) * 100) / 100;
  }
  return 0;
}

function smsDate(text) {
  const valid = (y, m, d) => { const date = new Date(y, m - 1, d, 12); return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d ? dateKey(date) : null; };
  for (const m of text.matchAll(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g)) { const key = valid(+m[1], +m[2], +m[3]); if (key) return key; }
  for (const m of text.matchAll(/\b(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2}|\d{4})\b/g)) {
    const year = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]); const key = valid(year, +m[2], +m[1]); if (key) return key;
  }
  for (const m of text.matchAll(/\b(\d{1,2})\/(\d{1,2})\b(?![\/\d])/g)) { // day/month without a year: the most recent one
    let key = valid(today.getFullYear(), +m[2], +m[1]); if (key && key > todayKey()) key = valid(today.getFullYear() - 1, +m[2], +m[1]); if (key) return key;
  }
  return todayKey();
}

function smsMerchant(text) {
  const stop = "(?=\\s+(?:le|on|du|en date|par|via|avec|pour|a bien|a [ée]t[ée]|est|sera|has been|was|بتاريخ|يوم|في)(?:\\s|$)|\\s+\\d{1,2}[\\/.\\-]\\d|[,;.!\\n(]|\\s*$)";
  const after = new RegExp(`(?:\\ben faveur de\\b|\\bau profit de\\b|\\bb[ée]n[ée]ficiaire\\s*:?|\\bvers\\b|\\bto\\b|\\bchez\\b|\\baupr[èe]s de\\b|\\bat\\b|\\bà\\b|\\bmarchand\\b|\\bcommer[çc]ant\\b|لدى|عند|لفائدة)\\s*:?\\s+([^\\n,;]{2,40}?)${stop}`, "i");
  const found = text.match(after);
  if (found && !/^\d/.test(found[1].trim())) return found[1].trim();
  const caps = (text.match(/\b[A-Z][A-Z0-9&'\-]{1,}(?:\s+[A-Z0-9&'\-]{2,}){0,3}\b/g) || []).map(s => s.split(/\s+/).filter(w => !smsNotMerchant.has(w) && !/^\d+$/.test(w)).join(" ")).filter(s => s.length > 1);
  return caps[0] || "";
}

// Reads one message. Returns null when it is not a transaction (a code, an ad, a balance alert without movement).
function parseSms(message) {
  const text = String(message || "").replace(/\s+/g, " ").trim();
  if (!text || smsSkipWords.test(text)) return null;
  const amount = smsAmount(text); if (!amount) return null;
  let kind = smsWithdrawWords.test(text) ? "withdrawal" : smsIncomeWords.test(text) && !/virement [ée]mis|virement vers/i.test(text) ? "income" : smsExpenseWords.test(text) ? "expense" : null;
  if (!kind) return null;
  const merchant = smsMerchant(text);
  const type = kind === "income" ? "income" : "expense";
  const notes = kind === "withdrawal" ? [tr("Cash withdrawal"), merchant].filter(Boolean).join(" · ") : merchant || tr(type === "income" ? "Money received" : "Card payment");
  return { kind, type, amount, date: smsDate(text), notes: notes.slice(0, 240), text };
}

/* ---------- Review dialog ---------- */
let smsItems = [], smsUnread = [];
const cashAccount = from => data.accounts.find(a => a.kind === "cash" && a.id !== from);
// One of your own accounts named in the message ("en faveur de SAVINGS …"): the money moved, it wasn't spent.
const smsGenericWords = new Set(["account", "compte", "main", "my", "mon", "ma", "the", "bank", "banque", "card", "carte"]);
function ownAccountIn(text, from) {
  const lower = String(text || "").toLowerCase();
  return data.accounts.find(a => a.id !== from && tr(a.name).toLowerCase().split(/[^\p{L}\d]+/u).concat(a.name.toLowerCase().split(/[^\p{L}\d]+/u))
    .some(word => word.length >= 3 && !smsGenericWords.has(word) && new RegExp(`(^|[^\\p{L}])${word}([^\\p{L}]|$)`, "u").test(lower)));
}

function readSmsText() {
  const account = $("#smsAccount").value || data.accounts[0].id, cash = cashAccount(account);
  const existing = new Set(data.transactions.map(t => `${t.date}|${t.type}|${t.amount.toFixed(2)}`));
  const existingTransfers = new Set(data.accountTransfers.map(t => `${t.date}|${t.amount.toFixed(2)}|${t.from}|${t.to}`));
  smsUnread = [];
  smsItems = splitSms($("#smsText").value).map(message => {
    const item = parseSms(message); if (!item) { smsUnread.push(message); return null; }
    item.category = guessCategory(item.type, `${item.notes} ${item.text}`, "", "Other");
    const own = item.type === "expense" && (item.kind === "withdrawal" ? cash : ownAccountIn(item.notes, account));
    if (own) { item.transfer = { from: account, to: own.id }; item.duplicate = existingTransfers.has(`${item.date}|${item.amount.toFixed(2)}|${account}|${own.id}`); }
    else item.duplicate = existing.has(`${item.date}|${item.type}|${item.amount.toFixed(2)}`);
    item.include = !item.duplicate;
    return item;
  }).filter(Boolean);
  renderSmsReview();
}

function renderSmsReview() {
  const box = $("#smsReview"), unread = smsUnread, from = $("#smsAccount").value || data.accounts[0].id;
  if (!smsItems.length && !unread.length) { box.innerHTML = ""; $("#smsAdd").disabled = true; return; }
  // Money out can also be a move to one of your own accounts (savings, cash…), which is not spending.
  const options = item => (item.type === "income" ? incomeCategories : expenseCategories).map(c => `<option value="${h(c)}"${!item.transfer && c === item.category ? " selected" : ""}>${h(tr(c))}</option>`).join("")
    + (item.type === "expense" && data.accounts.length > 1 ? `<optgroup label="${h(tr("Move to your account"))}">${data.accounts.filter(a => a.id !== from).map(a => `<option value="account:${h(a.id)}"${item.transfer?.to === a.id ? " selected" : ""}>${h(tr("To {a}", { a: tr(a.name) }))}</option>`).join("")}</optgroup>` : "");
  const rows = smsItems.map((item, i) => `<div class="sms-row${item.include ? "" : " off"}">
      <input type="checkbox" data-sms-include="${i}" ${item.include ? "checked" : ""} aria-label="${h(tr("Add this one"))}">
      <span class="sms-date">${h(dateAtNoon(item.date).toLocaleDateString(locale(), { day: "numeric", month: "short" }))}</span>
      <input class="sms-notes" data-sms-notes="${i}" value="${h(item.notes)}" aria-label="${h(tr("Description"))}">
      <select data-sms-category="${i}" aria-label="${h(tr("Category"))}">${options(item)}</select>
      <strong class="transaction-amount ${item.transfer ? "" : item.type}"><bdi dir="ltr">${h((item.transfer ? "" : item.type === "income" ? "+" : "−") + money(item.amount))}</bdi></strong>
      ${item.duplicate ? `<small class="sms-dup">${h(tr("Already added"))}</small>` : ""}
    </div>`).join("");
  const count = smsItems.filter(i => i.include).length;
  box.innerHTML = `${smsItems.length ? `<p class="csv-summary"><strong>${h(tr(count === 1 ? "{n} transaction to add" : "{n} transactions to add", { n: count }))}</strong>${unread.length ? ` · ${h(tr(unread.length === 1 ? "{n} message not understood" : "{n} messages not understood", { n: unread.length }))}` : ""}</p><div class="sms-list">${rows}</div>` : ""}
    ${unread.length ? `<details class="sms-unread"${smsItems.length ? "" : " open"}><summary>${h(tr("Not understood"))} (${unread.length})</summary>${unread.map(m => `<p>${h(m.slice(0, 220))}</p>`).join("")}<p class="muted">${h(tr("These don't look like a payment, a withdrawal or money received. Add them by hand if they are."))}</p></details>` : ""}`;
  $("#smsAdd").disabled = count === 0;
  $("#smsAdd").textContent = count ? tr(count === 1 ? "Add {n} transaction" : "Add {n} transactions", { n: count }) : tr("Add transactions");
}

function openSms(prefill = "") {
  $("#smsText").value = prefill; smsItems = [];
  const select = $("#smsAccount");
  select.innerHTML = data.accounts.map(a => `<option value="${h(a.id)}">${h(tr(a.name))}</option>`).join("");
  select.value = (data.accounts.find(a => a.kind === "card") || data.accounts.find(a => a.kind === "bank") || data.accounts[0]).id;
  $("#smsAccountLabel").hidden = data.accounts.length < 2;
  renderSmsReview(); openOnly("#smsModal");
  if (prefill) readSmsText(); else setTimeout(() => $("#smsText").focus(), 50);
}

let smsTimer;
$("#smsText").addEventListener("input", () => { clearTimeout(smsTimer); smsTimer = setTimeout(readSmsText, 250); });
$("#smsAccount").onchange = readSmsText;
$("#smsPaste").onclick = async () => {
  try { const text = await navigator.clipboard.readText(); if (text) { $("#smsText").value = $("#smsText").value ? `${$("#smsText").value}\n\n${text}` : text; readSmsText(); } }
  catch (error) { toast("Paste with a long press in the box (or Ctrl+V)."); $("#smsText").focus(); }
};
$("#smsReview").addEventListener("change", event => {
  const t = event.target, include = t.dataset.smsInclude, category = t.dataset.smsCategory;
  if (include !== undefined) { smsItems[include].include = t.checked; renderSmsReview(); }
  if (category !== undefined) {
    const item = smsItems[category], from = $("#smsAccount").value || data.accounts[0].id;
    if (t.value.startsWith("account:")) item.transfer = { from, to: t.value.slice(8) };
    else { delete item.transfer; item.category = t.value; }
    renderSmsReview();
  }
});
$("#smsReview").addEventListener("input", event => { const i = event.target.dataset.smsNotes; if (i !== undefined) smsItems[i].notes = event.target.value.slice(0, 240); });
$("#smsAdd").onclick = () => {
  const chosen = smsItems.filter(i => i.include); if (!chosen.length) return;
  const account = $("#smsAccount").value || data.accounts[0].id, stamp = Date.now();
  pushUndo();
  chosen.forEach((item, i) => {
    if (item.transfer) { data.accountTransfers.push({ id: `sms-at-${stamp}-${i}`, from: item.transfer.from, to: item.transfer.to, amount: item.amount, date: item.date, note: item.notes.slice(0, 120) }); return; }
    const record = { id: `sms-${stamp}-${i}`, account, type: item.type, amount: item.amount, date: item.date, category: item.category, payment: item.type === "income" ? "Bank transfer" : "Card", frequency: "One-time", notes: item.notes.trim().slice(0, 240), tags: ["sms"], generated: false, sourceId: null, occurrence: null, splitId: null, paused: false, resumeFrom: null, endDate: null };
    data.transactions.push(record); if (record.type === "income") applySavingsRule(record);
  });
  save(); render(); closeModals();
  toast(tr(chosen.length === 1 ? "{n} transaction added from SMS." : "{n} transactions added from SMS.", { n: chosen.length }), "success", { undo: true });
};
$("#openSmsBtn").onclick = () => openSms();
$("#smsFromForm").onclick = () => openSms();

// Text shared from another app (Android share menu) arrives as ?sms=…; it waits until the app is unlocked.
let sharedSms = "";
try { const params = new URLSearchParams(location.search); sharedSms = [params.get("sms_title"), params.get("sms")].filter(Boolean).join(" ").slice(0, 20000); if (sharedSms) history.replaceState(null, "", location.pathname); } catch (error) { /* no URL access */ }
function openSharedSms() { if (sharedSms && unlocked) { const text = sharedSms; sharedSms = ""; openSms(text); } }
