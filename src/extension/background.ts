import type { CapturedRequest, ExtensionMessage, ExtensionResponse, StoredRequest } from "./types";

const DB_NAME = "api-capture-extension";
const STORE_NAME = "requests";
const DB_VERSION = 1;

const openDb = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("createdAt", "createdAt");
        store.createIndex("requestUrl", "requestUrl");
        store.createIndex("method", "method");
        store.createIndex("status", "status");
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const transaction = async <T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) => {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, mode);
    const store = tx.objectStore(STORE_NAME);
    const request = run(store);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    tx.oncomplete = () => db.close();
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
};

const saveRequest = async (payload: CapturedRequest, sender: chrome.runtime.MessageSender, pageUrl: string) => {
  const { captureEnabled = true } = await chrome.storage.local.get({ captureEnabled: true });
  if (!captureEnabled) {
    return null;
  }

  const stored: StoredRequest = {
    ...payload,
    id: crypto.randomUUID(),
    tabId: sender.tab?.id ?? null,
    pageUrl
  };

  await transaction("readwrite", (store) => store.add(stored));
  return stored;
};

const getRequests = async () => {
  const rows = await transaction<StoredRequest[]>("readonly", (store) => store.getAll());
  return rows.sort((a, b) => b.createdAt - a.createdAt);
};

const clearRequests = async () => transaction("readwrite", (store) => store.clear());

const setCaptureEnabled = async (enabled: boolean) => {
  await chrome.storage.local.set({ captureEnabled: enabled });
  const tabs = await chrome.tabs.query({});
  await Promise.allSettled(
    tabs
      .filter((tab) => tab.id !== undefined)
      .map((tab) => chrome.tabs.sendMessage(tab.id as number, { type: "CAPTURE_ENABLED_CHANGED", enabled }))
  );
  return enabled;
};

chrome.runtime.onInstalled.addListener(() => {
  void chrome.storage.local.get({ captureEnabled: true }).then(({ captureEnabled }) => {
    void chrome.storage.local.set({ captureEnabled });
  });
});

chrome.action.onClicked.addListener(() => {
  void chrome.runtime.openOptionsPage();
});

chrome.runtime.onMessage.addListener((message: ExtensionMessage, sender, sendResponse) => {
  const respond = (promise: Promise<unknown>) => {
    void promise
      .then((data) => sendResponse({ ok: true, data } satisfies ExtensionResponse))
      .catch((error) =>
        sendResponse({
          ok: false,
          error: error instanceof Error ? error.message : String(error)
        } satisfies ExtensionResponse)
      );
  };

  if (message.type === "CAPTURE_REQUEST") {
    respond(saveRequest(message.payload, sender, message.pageUrl));
    return true;
  }

  if (message.type === "GET_REQUESTS") {
    respond(getRequests());
    return true;
  }

  if (message.type === "CLEAR_REQUESTS") {
    respond(clearRequests());
    return true;
  }

  if (message.type === "GET_CAPTURE_ENABLED") {
    respond(chrome.storage.local.get({ captureEnabled: true }).then(({ captureEnabled }) => captureEnabled));
    return true;
  }

  if (message.type === "SET_CAPTURE_ENABLED") {
    respond(setCaptureEnabled(message.enabled));
    return true;
  }

  return false;
});
