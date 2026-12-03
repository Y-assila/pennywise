const test = require("node:test");
const assert = require("node:assert/strict");
const { loadApp } = require("./load-app");

const app = loadApp();
const { document } = app;
const run = code => { const value = app.run(code); return value !== null && typeof value === "object" ? JSON.parse(JSON.stringify(value)) : value; };
const parse = text => run(`parseSms(${JSON.stringify(text)})`);
const year = run("today.getFullYear()");
const setData = obj => run(`data = cleanData(${JSON.stringify({ rule: { type: "off", amount: 20 }, ...obj })}); syncCategories(); render();`);

test("reads a French card payment: amount, shop, date and category", () => {
  run("syncCategories()");
  const item = parse("CIH BANK: Paiement par carte ***4521 de 1 250,00 MAD chez MARJANE HAY RIAD le 12/11/2026 a 14:32. Solde disponible: 8 430,15 MAD");
  assert.equal(item.type, "expense");
  assert.equal(item.amount, 1250, "the balance at the end is not the amount");
  assert.equal(item.notes, "MARJANE HAY RIAD");
  assert.equal(item.date, "2026-11-12");
  assert.equal(run(`guessCategory("expense", ${JSON.stringify(item.notes)}, "", "Other")`), "Food");
});

test("reads amounts written with DH before or after the number, and dots or commas", () => {
  assert.equal(parse("Achat TPE de DH 89.90 chez CAFE CLOCK le 03/10/2026").amount, 89.9);
  assert.equal(parse("Votre carte a été débitée de 45 DH au profit de PETIT TAXI").amount, 45);
  assert.equal(parse("Paiement e-commerce 2.499,00 MAD JUMIA le 01/09/2026").amount, 2499);
});

test("reads Arabic and English messages", () => {
  const ar = parse("تم أداء مبلغ 320,50 درهم بالبطاقة لدى AFRIQUIA بتاريخ 05/11/2026");
  assert.equal(ar.type, "expense"); assert.equal(ar.amount, 320.5); assert.equal(ar.notes, "AFRIQUIA"); assert.equal(ar.date, "2026-11-05");
  const en = parse("Card purchase of MAD 150.00 at NETFLIX.COM on 2026-11-02");
  assert.equal(en.type, "expense"); assert.equal(en.amount, 150); assert.equal(en.date, "2026-11-02");
});

test("money received is income, a transfer sent is an expense", () => {
  const salary = parse("Virement reçu de SOCIETE ATLAS d'un montant de 9 800,00 MAD le 28/11/2026. Nouveau solde 12 200,00 MAD");
  assert.equal(salary.type, "income"); assert.equal(salary.amount, 9800);
  const sent = parse("Virement émis de 500,00 MAD vers KARIM le 20/11/2026");
  assert.equal(sent.type, "expense");
});

test("withdrawals are recognised, and a date without a year uses the most recent one", () => {
  const item = parse("Retrait GAB de 1000 DH le 15/11 à 10:05 avec votre carte ***7788");
  assert.equal(item.kind, "withdrawal"); assert.equal(item.amount, 1000);
  assert.match(item.date, /^\d{4}-11-15$/); assert.ok(item.date <= run("todayKey()"));
  assert.match(item.notes, /Cash withdrawal/);
});

test("codes, balance alerts and ads are not taken as transactions", () => {
  assert.equal(parse("Votre code de vérification est 482913 pour le paiement de 250 MAD"), null);
  assert.equal(parse("Le solde de votre compte est de 4 300,00 MAD"), null);
  assert.equal(parse("Profitez de -20% sur votre prochain voyage avec notre carte !"), null);
  assert.equal(parse("Bonjour, votre rendez-vous est confirmé demain à 10h"), null);
});

test("several messages pasted together are split one per transaction", () => {
  const text = "Paiement de 50,00 MAD chez BIM le 01/11/2026\nPaiement de 120,00 MAD chez ZARA le 02/11/2026\nRetrait GAB de 300 DH le 03/11/2026";
  assert.equal(run(`splitSms(${JSON.stringify(text)}).length`), 3);
  const blocks = "Paiement de 50,00 MAD\nchez BIM le 01/11/2026\n\nVirement reçu de 2000 MAD le 02/11/2026";
  assert.equal(run(`splitSms(${JSON.stringify(blocks)}).length`), 2, "blank lines separate messages that span several lines");
});

test("the dialog shows what it understood, skips duplicates, and adds what you confirm", () => {
  setData({ accounts: [{ id: "main", name: "Main account", kind: "bank", opening: 5000 }, { id: "cash", name: "Cash", kind: "cash", opening: 0 }],
    transactions: [{ id: "x", type: "expense", amount: 50, date: `${year}-11-01`, category: "Food", notes: "BIM" }] });
  run("openSms()");
  assert.ok(document.querySelector("#smsModal").classList.contains("open"));
  document.querySelector("#smsText").value = [
    `Paiement de 50,00 MAD chez BIM le 01/11/${year}`,
    `Paiement de 120,00 MAD chez ZARA le 02/11/${year}`,
    `Retrait GAB de 300 DH le 03/11/${year}`,
    "Votre code est 123456"
  ].join("\n");
  run("readSmsText()");
  const rows = [...document.querySelectorAll("#smsReview .sms-row")];
  assert.equal(rows.length, 3);
  assert.ok(rows[0].classList.contains("off"), "the BIM payment already exists, so it starts unticked");
  assert.match(rows[0].textContent, /Already added/);
  assert.match(rows[2].textContent, /To Cash/, "a withdrawal becomes a move to the cash account");
  assert.match(document.querySelector("#smsReview").textContent, /1 message not understood/);
  assert.equal(document.querySelector("#smsAdd").textContent, "Add 2 transactions");
  document.querySelector('[data-sms-category="1"]').value = "Shopping";
  document.querySelector("#smsReview").dispatchEvent(new app.window.Event("change", { bubbles: true }));
  document.querySelector('[data-sms-category="1"]').dispatchEvent(new app.window.Event("change", { bubbles: true }));
  document.querySelector("#smsAdd").click();
  const zara = run(`data.transactions.find(t => t.notes === "ZARA")`);
  assert.equal(zara.amount, 120); assert.equal(zara.category, "Shopping"); assert.deepEqual(zara.tags, ["sms"]); assert.equal(zara.account, "main");
  assert.equal(run("data.transactions.length"), 2, "the duplicate was not added again");
  const move = run("data.accountTransfers[0]");
  assert.equal(move.amount, 300); assert.equal(move.from, "main"); assert.equal(move.to, "cash");
  assert.equal(run("allBalance()"), 5000 - 50 - 120, "a withdrawal moves money between accounts without changing the total");
  run("undoLast()");
  assert.equal(run("data.transactions.length"), 1); assert.equal(run("data.accountTransfers.length"), 0);
});

test("without a cash account, a withdrawal is added as an expense", () => {
  setData({ accounts: [{ id: "main", name: "Main account", kind: "bank", opening: 1000 }], transactions: [] });
  run("openSms()");
  document.querySelector("#smsText").value = `Retrait GAB de 200 DH le 03/11/${year}`;
  run("readSmsText()"); document.querySelector("#smsAdd").click();
  assert.equal(run("data.transactions[0].type"), "expense");
  assert.equal(run("data.transactions[0].amount"), 200);
});

test("text shared from another app opens the dialog once the app is unlocked", () => {
  setData({ transactions: [] });
  run(`sharedSms = "Paiement de 75,00 MAD chez PHARMACIE ATLAS le 04/11/${year}"; unlocked = true; openSharedSms()`);
  assert.ok(document.querySelector("#smsModal").classList.contains("open"));
  assert.equal(document.querySelectorAll("#smsReview .sms-row").length, 1);
  assert.equal(run("sharedSms"), "", "it is used only once");
  run("unlocked = false; closeModals()");
});

test("CIH instant transfer: \"en faveur de\" is money out to the named recipient", () => {
  run("syncCategories()");
  const item = parse("Le virement instantané d'un montant de 300 MAD en faveur de SAVINGS SARA a bien été traité.");
  assert.equal(item.type, "expense");
  assert.equal(item.amount, 300);
  assert.equal(item.notes, "SAVINGS SARA", "the name stops before \"a bien été traité\"");
  assert.equal(item.date, run("todayKey()"), "no date in the text means today");
  const ok = parse("Virement reçu en votre faveur de 1 500,00 MAD de AHMED le 02/11/2026");
  assert.equal(ok.type, "income", "\"en votre faveur\" is still money in");
});

test("a transfer to one of your own accounts becomes a move, not spending", () => {
  setData({ accounts: [{ id: "main", name: "Main account", kind: "bank", opening: 5000 }, { id: "sav", name: "Savings", kind: "bank", opening: 0 }], transactions: [] });
  run("openSms()");
  document.querySelector("#smsText").value = "Le virement instantané d'un montant de 300 MAD en faveur de SAVINGS SARA a bien été traité.";
  run("readSmsText()");
  assert.equal(document.querySelector('[data-sms-category="0"]').value, "account:sav", "the Savings account is picked from the recipient's name");
  document.querySelector("#smsAdd").click();
  assert.equal(run("data.transactions.length"), 0);
  assert.deepEqual(run("data.accountTransfers.map(t => [t.from, t.to, t.amount])"), [["main", "sav", 300]]);
  assert.equal(run("allBalance()"), 5000, "moving money to savings doesn't change the total");
});

test("you can turn any money-out line into a move to your account, or back", () => {
  setData({ accounts: [{ id: "main", name: "Main account", kind: "bank", opening: 5000 }, { id: "bmce", name: "BMCE", kind: "bank", opening: 0 }], transactions: [] });
  run("openSms()");
  document.querySelector("#smsText").value = "Le virement instantané d'un montant de 300 MAD en faveur de KARIM a bien été traité.\nVotre code est 123456";
  run("readSmsText()");
  const select = () => document.querySelector('[data-sms-category="0"]');
  assert.equal(select().value, "Other", "a person's name is spending until you say otherwise");
  select().value = "account:bmce"; select().dispatchEvent(new app.window.Event("change", { bubbles: true }));
  assert.equal(select().value, "account:bmce");
  assert.match(document.querySelector("#smsReview").textContent, /Not understood \(1\)/, "the not-understood list stays after a change");
  select().value = "Bills"; select().dispatchEvent(new app.window.Event("change", { bubbles: true }));
  document.querySelector("#smsAdd").click();
  assert.equal(run("data.transactions[0].category"), "Bills");
  assert.equal(run("data.accountTransfers.length"), 0);
});
