import type { CapturedRequest, ExtensionResponse } from "./types";

const SOURCE = "api-capture-extension";

const injectScript = () => {
  const script = document.createElement("script");
  script.src = chrome.runtime.getURL("injected.js");
  script.async = false;
  script.onload = () => script.remove();
  const mount = () => {
    const target = document.documentElement || document.head || document.body;
    if (target) {
      target.appendChild(script);
      return;
    }
    window.setTimeout(mount, 0);
  };
  mount();
};

window.addEventListener("message", (event: MessageEvent) => {
  if (event.source !== window || event.data?.source !== SOURCE || event.data?.kind !== "captured-request") {
    return;
  }

  const payload = event.data.payload as CapturedRequest;
  chrome.runtime.sendMessage(
    {
      type: "CAPTURE_REQUEST",
      payload,
      pageUrl: window.location.href
    },
    (response?: ExtensionResponse) => {
      if (chrome.runtime.lastError || response?.ok === false) {
        return;
      }
    }
  );
});

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === "CAPTURE_ENABLED_CHANGED") {
    try {
      window.localStorage.setItem("api-capture-enabled", message.enabled ? "true" : "false");
    } catch {
      return;
    }
  }
});

void chrome.storage.local.get({ captureEnabled: true }).then(({ captureEnabled }) => {
  try {
    window.localStorage.setItem("api-capture-enabled", captureEnabled ? "true" : "false");
  } catch {
    // Some pages lock localStorage; injected script will fall back to enabled.
  }
  injectScript();
});
