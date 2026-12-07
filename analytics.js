export function createAnalytics(browser, measurementId) {
  const id = measurementId?.trim();
  if (!id) return { setAllowed() {}, track() {} };

  const { document, location } = browser;
  const disabled = `ga-disable-${id}`;
  let allowed = false;
  let script;
  let ready = false;
  let configured = false;
  let pending = [];

  function gtag() {
    (browser.dataLayer ??= []).push(arguments);
  }

  function start() {
    if (!allowed || !ready) return;
    if (!configured) {
      configured = true;
      gtag("js", new Date());
      gtag("config", id, {
        send_page_view: false,
        page_location: location.origin + location.pathname,
        page_referrer: "",
        cookie_domain: "none",
        allow_google_signals: false,
        allow_ad_personalization_signals: false,
      });
      gtag("event", "page_view");
    }
    for (const event of pending) gtag("event", event);
    pending = [];
  }

  return {
    setAllowed(value) {
      allowed = value;
      browser[disabled] = !value;
      if (!value) {
        pending = [];
        const analyticsCookies = document.cookie.split(";").map((cookie) => cookie.split("=")[0].trim());
        for (const name of analyticsCookies) {
          if (/^_ga(?:_[A-Za-z0-9]+)?$/.test(name)) document.cookie = `${name}=; Max-Age=0; Path=/`;
        }
        return;
      }
      if (!script) {
        browser.dataLayer ??= [];
        script = document.createElement("script");
        script.async = true;
        script.referrerPolicy = "no-referrer";
        script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`;
        script.addEventListener("load", () => {
          ready = true;
          start();
        }, { once: true });
        script.addEventListener("error", () => {
          pending = [];
          script.remove();
          script = null;
        }, { once: true });
        document.head.append(script);
      }
      start();
    },
    track(event) {
      if (!allowed) return;
      if (ready) gtag("event", event);
      else if (script) pending.push(event);
    },
  };
}
