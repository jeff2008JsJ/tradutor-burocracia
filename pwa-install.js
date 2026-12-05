export function setupInstall(browser, action, button, instructions) {
  const { navigator } = browser;
  const isAndroid = /Android/i.test(navigator.userAgent);
  const isIOS = /iPad|iPhone|iPod/i.test(navigator.userAgent)
    || (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const standalone = browser.matchMedia("(display-mode: standalone)");
  let installed = false;
  let installPrompt;

  function toggleInstructions(show) {
    instructions.hidden = !show;
    button.setAttribute("aria-expanded", String(show));
  }

  function render() {
    action.hidden = installed || standalone.matches || navigator.standalone === true
      || (!isIOS && !installPrompt);
    if (action.hidden && isIOS) toggleInstructions(false);
  }

  if (isIOS) {
    button.setAttribute("aria-controls", instructions.id);
    toggleInstructions(false);
  }
  if (isAndroid) {
    browser.addEventListener("beforeinstallprompt", (event) => {
      event.preventDefault();
      installPrompt = event;
      render();
    });
  }
  browser.addEventListener("appinstalled", () => {
    installed = true;
    installPrompt = undefined;
    render();
  });
  standalone.addEventListener("change", render);
  button.addEventListener("click", async () => {
    if (isIOS) {
      toggleInstructions(instructions.hidden);
    } else if (installPrompt) {
      const prompt = installPrompt;
      installPrompt = undefined;
      button.disabled = true;
      try {
        await prompt.prompt();
        await prompt.userChoice;
      } catch {
        // The prompt is single-use, even when it fails.
      } finally {
        button.disabled = false;
        render();
      }
    }
  });
  render();
}

export async function registerAppShell(base) {
  if (!("serviceWorker" in navigator)) return;
  try {
    const worker = new URL(`${base}sw.js`, location.href);
    const entries = document.querySelectorAll('script[type="module"][src], link[rel="stylesheet"], link[rel="modulepreload"]');
    for (const entry of entries) {
      const asset = new URL(entry.src || entry.href);
      if (asset.origin === worker.origin) worker.searchParams.append("entry", asset.href);
    }
    await navigator.serviceWorker.register(worker);
  } catch (error) {
    console.warn("Não foi possível preparar a instalação do Descomplica.", error);
  }
}
