const preferenceKey = "descomplica-analytics-consent";

function readPreference(value) {
  return value === "accepted" || value === "rejected" ? value : null;
}

export function setupCookieConsent(browser, analytics) {
  const { document } = browser;
  const banner = document.getElementById("cookie-banner");
  const heading = document.getElementById("cookie-title");
  const status = document.getElementById("cookie-status");
  const preferences = document.getElementById("cookie-preferences");
  let preference = null;
  let openedFromFooter = false;
  try {
    preference = readPreference(browser.localStorage.getItem(preferenceKey));
  } catch {
    // The choice still applies until this page closes.
  }

  function showBanner(visible) {
    banner.hidden = !visible;
    preferences.setAttribute("aria-expanded", String(visible));
    status.hidden = !preference;
    status.textContent = preference === "accepted" ? "Medição permitida." : "Medição recusada.";
  }

  function choose(value) {
    preference = value;
    try {
      browser.localStorage.setItem(preferenceKey, value);
    } catch {
      // Keep the choice in memory when storage is unavailable.
    }
    analytics.setAllowed(value === "accepted");
    showBanner(false);
    (openedFromFooter ? preferences : document.getElementById("title")).focus();
    openedFromFooter = false;
  }

  showBanner(!preference);
  preferences.hidden = false;
  if (preference) analytics.setAllowed(preference === "accepted");

  document.getElementById("cookie-accept").addEventListener("click", () => choose("accepted"));
  document.getElementById("cookie-reject").addEventListener("click", () => choose("rejected"));
  preferences.addEventListener("click", () => {
    openedFromFooter = true;
    showBanner(true);
    heading.focus();
  });
  browser.addEventListener("storage", (event) => {
    if (event.storageArea !== browser.localStorage || (event.key !== preferenceKey && event.key !== null)) return;
    preference = readPreference(event.newValue);
    analytics.setAllowed(preference === "accepted");
    showBanner(!preference || openedFromFooter);
  });
}
