import { test } from "node:test";
import assert from "node:assert/strict";
import { createAnalytics } from "./analytics.js";
import { setupCookieConsent } from "./cookie-consent.js";

const id = "G-EXAMPLE123";
const preferenceKey = "descomplica-analytics-consent";
const disabled = `ga-disable-${id}`;
const interactions = ["translation_completed", "pix_opened", "whatsapp_click"];

function setup({ stored = new Map(), measurementId = id } = {}) {
  const elements = new Map();
  const scripts = [];
  const deletedCookies = [];
  const document = {
    head: { append: (script) => scripts.push(script) },
    createElement: () => new EventTarget(),
    getElementById(name) {
      if (!elements.has(name)) {
        const attributes = new Map();
        elements.set(name, Object.assign(new EventTarget(), {
          hidden: true,
          focus: () => { document.activeElement = elements.get(name); },
          setAttribute: attributes.set.bind(attributes),
          getAttribute: attributes.get.bind(attributes),
        }));
      }
      return elements.get(name);
    },
    get cookie() { return "_ga=client; _ga_EXAMPLE123=session; another=keep"; },
    set cookie(value) { deletedCookies.push(value); },
  };
  const browser = Object.assign(new EventTarget(), {
    document,
    location: new URL("https://example.test/?private=1#private"),
    localStorage: { getItem: (key) => stored.get(key), setItem: (key, value) => stored.set(key, value) },
  });
  const analytics = createAnalytics(browser, measurementId);
  setupCookieConsent(browser, analytics);
  const element = (name) => document.getElementById(`cookie-${name}`);
  const click = (name) => element(name).dispatchEvent(new Event("click"));
  const events = () => (browser.dataLayer ?? []).filter(([command]) => command === "event").map((args) => [...args]);
  return { analytics, browser, stored, scripts, deletedCookies, element, click, events };
}

test("does not load Google or collect interactions without a choice or after rejection", () => {
  const { analytics, browser, stored, scripts, element, click, events } = setup();
  assert.equal(element("banner").hidden, false);
  assert.equal(element("preferences").hidden, false);
  for (const name of interactions) analytics.track(name);
  assert.equal(browser.dataLayer, undefined);
  assert.equal(scripts.length, 0);

  click("reject");
  assert.equal(stored.get(preferenceKey), "rejected");
  assert.equal(element("banner").hidden, true);
  assert.equal(browser[disabled], true);
  for (const name of interactions) analytics.track(name);
  assert.equal(scripts.length, 0);
  assert.deepEqual(events(), []);

  const reload = setup({ stored });
  assert.equal(reload.element("banner").hidden, true);
  assert.equal(reload.scripts.length, 0);
});

test("acceptance activates one visit and sends only event names for subsequent interactions", () => {
  const { analytics, browser, stored, scripts, element, click, events } = setup();
  analytics.track("translation_completed");
  click("accept");
  assert.equal(stored.get(preferenceKey), "accepted");
  assert.equal(browser[disabled], false);
  assert.equal(element("banner").hidden, true);
  assert.equal(scripts.length, 1);
  assert.equal(scripts[0].src, `https://www.googletagmanager.com/gtag/js?id=${id}`);
  analytics.track("translation_completed");
  assert.deepEqual(events(), []);
  scripts[0].dispatchEvent(new Event("load"));
  analytics.track("pix_opened");
  analytics.track("whatsapp_click");
  assert.deepEqual(events(), ["page_view", ...interactions].map((name) => ["event", name]));
  const config = [...browser.dataLayer.find(([command]) => command === "config")];
  assert.equal(config[1], id);
  assert.equal(config[2].send_page_view, false);
  assert.equal(config[2].page_location, "https://example.test/");
  assert.equal(config[2].page_referrer, "");
});

test("stored acceptance persists and can be changed at any time from the footer", () => {
  const stored = new Map([[preferenceKey, "accepted"]]);
  const { analytics, browser, scripts, deletedCookies, element, click, events } = setup({ stored });
  assert.equal(element("banner").hidden, true);
  assert.equal(scripts.length, 1);
  scripts[0].dispatchEvent(new Event("load"));
  click("preferences");
  assert.equal(element("banner").hidden, false);
  assert.equal(element("preferences").getAttribute("aria-expanded"), "true");
  assert.equal(browser.document.activeElement, element("title"));
  assert.equal(element("status").textContent, "Medição permitida.");

  click("reject");
  assert.equal(browser.document.activeElement, element("preferences"));
  assert.equal(element("preferences").getAttribute("aria-expanded"), "false");
  assert.equal(stored.get(preferenceKey), "rejected");
  assert.equal(browser[disabled], true);
  assert.deepEqual(deletedCookies, ["_ga=; Max-Age=0; Path=/", "_ga_EXAMPLE123=; Max-Age=0; Path=/"]);
  for (const name of interactions) analytics.track(name);
  assert.deepEqual(events(), [["event", "page_view"]]);

  click("preferences");
  assert.equal(element("status").textContent, "Medição recusada.");
  click("accept");
  analytics.track("pix_opened");
  assert.equal(scripts.length, 1);
  assert.deepEqual(events(), [["event", "page_view"], ["event", "pix_opened"]]);
});

test("revocation in another tab discards events even while the Google script is loading", () => {
  const { analytics, browser, scripts, events, element, click } = setup();
  click("accept");
  analytics.track("translation_completed");
  browser.dispatchEvent(Object.assign(new Event("storage"), {
    key: preferenceKey, newValue: "rejected", storageArea: browser.localStorage,
  }));
  analytics.track("pix_opened");
  scripts[0].dispatchEvent(new Event("load"));
  assert.deepEqual(events(), []);
  assert.equal(browser[disabled], true);
  assert.equal(element("banner").hidden, true);

  click("preferences");
  click("accept");
  assert.deepEqual(events(), [["event", "page_view"]]);
});

test("an unset measurement ID leaves working preferences but never loads analytics", () => {
  const { analytics, browser, stored, scripts, element, click } = setup({ measurementId: "" });
  click("accept");
  assert.equal(stored.get(preferenceKey), "accepted");
  for (const name of interactions) analytics.track(name);
  assert.equal(element("banner").hidden, true);
  assert.equal(browser.dataLayer, undefined);
  assert.equal(scripts.length, 0);
});
