import { lookup, openTitle, services } from "./context.js";

const SCRIPTS = ["ui.js", "tables.js", "card.js", "textfocus.js"];

// Clicking the toolbar button (or Alt+Shift+F) turns Text Focus on or off in the current tab.
chrome.action.onClicked.addListener(async (tab) => {
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: SCRIPTS });
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => window.__textFocus.toggle() });
  } catch {
    // Chrome does not let extensions run on its own pages or on the Web Store. Offer a text to try it on instead.
    chrome.tabs.create({ url: chrome.runtime.getURL("welcome.html#blocked") });
  }
});

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === "install") chrome.tabs.create({ url: chrome.runtime.getURL("welcome.html") });
  chrome.storage.local.remove("apiKey");   // left by versions with AI features, which are out for now
});

chrome.runtime.onMessage.addListener((msg) => { if (msg.openSettings) chrome.runtime.openOptionsPage(); });

// "What is this?" asks over a port. Closing the card closes the port, which cancels the request.
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "context") return;
  const cancel = new AbortController();
  port.onDisconnect.addListener(() => cancel.abort());
  port.onMessage.addListener(async (msg) => {
    try {
      port.postMessage({ result: await context(msg, cancel.signal) });
    } catch (err) {
      if (!cancel.signal.aborted) port.postMessage({ error: err.message });
    }
  });
});

const kept = new Map();   // answers of the services, while the worker runs

async function fetchJson(url, signal) {
  if (kept.has(url)) return kept.get(url);
  const name = new URL(url).hostname.endsWith("wikidata.org") ? "Wikidata" : "Wikipedia";
  const reply = await fetch(url, { signal, credentials: "omit" }).catch((err) => { throw signal.aborted ? err : new Error(`Could not reach ${name}. Check your connection and try again.`); });
  if (reply.status === 429) throw new Error(`${name} is getting too many requests right now. Wait a moment and try again.`);
  if (!reply.ok) throw new Error(`${name} did not answer (${reply.status}). Try again later.`);
  const data = await reply.json();
  if (data.error) throw new Error(`${name} could not answer: ${data.error.info || data.error}`);
  if (kept.size > 200) kept.clear();
  kept.set(url, data);
  return data;
}

async function context(msg, signal) {
  const api = services((url) => fetchJson(url, signal));
  const result = msg.type === "open" ? await openTitle(api, msg) : await lookup(api, msg);
  if (result.card?.image) result.card.image = await photo(result.card.image, signal);
  return result;
}

// The picture itself, so the page does not have to load anything from Wikimedia.
async function photo({ url, credit }, signal) {
  try {
    if (!new URL(url).hostname.endsWith(".wikimedia.org")) return null;
    const reply = await fetch(url, { signal, credentials: "omit" }), type = reply.headers.get("content-type") || "";
    if (!reply.ok || !/^image\/(jpeg|png|webp|gif)/.test(type)) return null;
    const bytes = new Uint8Array(await reply.arrayBuffer());
    if (bytes.length > 2e6) return null;
    let text = "";
    for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return { type, data: btoa(text), credit };
  } catch (err) {
    if (signal.aborted) throw err;
    return null;   // a card without a photo is still useful
  }
}
