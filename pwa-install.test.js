import { test } from "node:test";
import assert from "node:assert/strict";
import { setupInstall } from "./pwa-install.js";

function setup(navigator, matches = false) {
  const browser = new EventTarget();
  const standalone = Object.assign(new EventTarget(), { matches });
  Object.assign(browser, { navigator, matchMedia: () => standalone });
  const action = { hidden: true };
  const attributes = new Map();
  const button = Object.assign(new EventTarget(), { setAttribute: attributes.set.bind(attributes) });
  const instructions = { id: "install-instructions", hidden: true };
  setupInstall(browser, action, button, instructions);
  return { browser, standalone, action, button, attributes, instructions };
}

test("Android waits for the native install event and prompts only once per event", async () => {
  const { browser, action, button } = setup({ userAgent: "Linux; Android 14" });
  assert.equal(action.hidden, true);
  let calls = 0;
  const prompt = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
    prompt: async () => { calls += 1; },
    userChoice: Promise.resolve({ outcome: "dismissed" }),
  });
  browser.dispatchEvent(prompt);
  assert.equal(prompt.defaultPrevented, true);
  assert.equal(action.hidden, false);
  button.dispatchEvent(new Event("click"));
  button.dispatchEvent(new Event("click"));
  await new Promise(setImmediate);
  assert.equal(calls, 1);
  assert.equal(action.hidden, true);
});

test("handles the native prompt for Android tablets using a desktop Linux user agent", async () => {
  const { browser, action, button } = setup({ userAgent: "Mozilla/5.0 (X11; Linux x86_64) Chrome/130.0.0.0" });
  assert.equal(action.hidden, true);
  let prompted = false;
  const prompt = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
    prompt: async () => { prompted = true; },
    userChoice: Promise.resolve({ outcome: "accepted" }),
  });
  browser.dispatchEvent(prompt);
  assert.equal(prompt.defaultPrevented, true);
  assert.equal(action.hidden, false);
  button.dispatchEvent(new Event("click"));
  await new Promise(setImmediate);
  assert.equal(prompted, true);
});

test("iPhone and iPad in desktop mode can toggle Safari instructions", () => {
  for (const device of [{ userAgent: "iPhone" }, { userAgent: "Macintosh", maxTouchPoints: 5 }]) {
    const { action, button, attributes, instructions } = setup(device);
    assert.equal(action.hidden, false);
    assert.equal(instructions.hidden, true);
    assert.equal(attributes.get("aria-expanded"), "false");
    assert.equal(attributes.get("aria-controls"), instructions.id);
    button.dispatchEvent(new Event("click"));
    assert.equal(instructions.hidden, false);
    assert.equal(attributes.get("aria-expanded"), "true");
    button.dispatchEvent(new Event("click"));
    assert.equal(instructions.hidden, true);
  }
});

test("hides install controls without a prompt on desktop and in standalone mode", () => {
  assert.equal(setup({ userAgent: "Macintosh", maxTouchPoints: 0 }).action.hidden, true);
  assert.equal(setup({ userAgent: "iPhone", standalone: true }).action.hidden, true);
  assert.equal(setup({ userAgent: "iPad" }, true).action.hidden, true);

  const { browser, standalone, action } = setup({ userAgent: "iPhone" });
  standalone.matches = true;
  standalone.dispatchEvent(new Event("change"));
  assert.equal(action.hidden, true);
  standalone.matches = false;
  standalone.dispatchEvent(new Event("change"));
  assert.equal(action.hidden, false);
  browser.dispatchEvent(new Event("appinstalled"));
  assert.equal(action.hidden, true);
});
