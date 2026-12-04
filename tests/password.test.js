const test = require("node:test");
const assert = require("node:assert/strict");
const { loadApp } = require("./load-app");

const app = loadApp();
const { document } = app;
const run = code => app.run(code);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const waitFor = async (check, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { if (check()) return true; await wait(25); } return false; };
const fill = (values) => { for (const [id, value] of Object.entries(values)) document.querySelector(`#${id}`).value = value; };
const submit = () => document.querySelector("#passwordForm").dispatchEvent(new app.window.Event("submit", { cancelable: true }));
const error = () => document.querySelector("#pwError").textContent;
const matches = password => run(`passwordMatches(${JSON.stringify(password)}, activeProfile.password)`);

test.before(async () => {
  await run(`(async () => { activeProfile = { username: "sara", name: "Sara", password: await passwordRecord("old-password-1"), data: cleanData(seed) }; unlocked = true; })()`);
});

test("Change password opens a form with hidden fields, not browser pop-ups", () => {
  document.querySelector("#changePasswordBtn").click();
  assert.ok(document.querySelector("#passwordModal").classList.contains("open"));
  for (const id of ["pwCurrent", "pwNew", "pwConfirm"]) assert.equal(document.querySelector(`#${id}`).type, "password", id);
  assert.equal(document.querySelector("#pwNew").getAttribute("autocomplete"), "new-password", "password managers can suggest and save a new one");
  assert.equal(document.querySelector("#pwUser").value, "sara");
});

test("Show reveals a field and Hide covers it again", () => {
  const toggle = document.querySelector('[data-pw-toggle="pwNew"]');
  toggle.click();
  assert.equal(document.querySelector("#pwNew").type, "text"); assert.equal(toggle.textContent, "Hide"); assert.equal(toggle.getAttribute("aria-pressed"), "true");
  toggle.click();
  assert.equal(document.querySelector("#pwNew").type, "password"); assert.equal(toggle.textContent, "Show");
});

test("the strength meter reacts as you type", () => {
  const input = document.querySelector("#pwNew"), type = value => { input.value = value; input.dispatchEvent(new app.window.Event("input", { bubbles: true })); };
  type("abc"); assert.match(document.querySelector("#pwStrength").textContent, /Too short: 5 more characters/);
  type("abcdefgh"); assert.equal(document.querySelector("#pwStrength").textContent, "Weak");
  type("my cat likes mint tea"); assert.equal(document.querySelector("#pwStrength").textContent, "Good");
  assert.equal(document.querySelectorAll("#pwMeter i.on").length, 3);
  type("My-cat-likes-mint-tea-7"); assert.equal(document.querySelector("#pwStrength").textContent, "Strong");
});

test("mistakes are explained next to the form and nothing changes", async () => {
  fill({ pwCurrent: "", pwNew: "new-password-2", pwConfirm: "new-password-2" }); submit();
  assert.equal(error(), "Enter your current password."); assert.equal(document.querySelector("#pwCurrent").getAttribute("aria-invalid"), "true");
  fill({ pwCurrent: "old-password-1", pwNew: "short", pwConfirm: "short" }); submit();
  assert.equal(error(), "The new password needs at least 8 characters.");
  fill({ pwCurrent: "old-password-1", pwNew: "old-password-1", pwConfirm: "old-password-1" }); submit();
  assert.equal(error(), "Choose a new password that's different from the current one.");
  fill({ pwCurrent: "old-password-1", pwNew: "new-password-2", pwConfirm: "new-password-3" }); submit();
  assert.equal(error(), "The two new passwords don't match.");
  fill({ pwCurrent: "wrong-password", pwNew: "new-password-2", pwConfirm: "new-password-2" }); submit();
  assert.ok(await waitFor(() => error() === "That's not your current password."));
  assert.equal(document.querySelector("#pwSubmit").disabled, false, "the button is usable again");
  assert.equal(await matches("old-password-1"), true, "the password is unchanged");
});

test("with the right current password, the new one replaces it", async () => {
  fill({ pwCurrent: "old-password-1", pwNew: "new-password-2", pwConfirm: "new-password-2" }); submit();
  assert.ok(await waitFor(() => !document.querySelector("#passwordModal").classList.contains("open")), "the form closes");
  assert.equal(await matches("new-password-2"), true);
  assert.equal(await matches("old-password-1"), false);
  assert.match(document.querySelector("#toast").textContent, /Password changed/);
});
