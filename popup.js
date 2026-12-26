// Cross-browser WebExtension API: chrome.* callback style works in Chrome,
// Chromium and Firefox's chrome compatibility namespace.
const api = globalThis.chrome;
const $ = (id) => document.getElementById(id);
let chats = [];
let selected = new Set();
let profiles = {};

function storageGet(keys) {
  return new Promise((resolve, reject) => {
    api.storage.local.get(keys, (result) => {
      const error = api.runtime.lastError;
      if (error) reject(new Error(error.message));
      else resolve(result || {});
    });
  });
}

function storageSet(values) {
  return new Promise((resolve, reject) => {
    api.storage.local.set(values, () => {
      const error = api.runtime.lastError;
      if (error) reject(new Error(error.message));
      else resolve();
    });
  });
}

function activeTab() {
  return new Promise((resolve, reject) => {
    api.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const error = api.runtime.lastError;
      if (error) reject(new Error(error.message));
      else resolve(tabs?.[0]);
    });
  });
}

async function sendToPage(type, extra = {}) {
  const tab = await activeTab();
  if (!tab?.id || !tab.url?.startsWith("https://web.whatsapp.com/")) {
    throw new Error("Open WhatsApp Web in the active tab first.");
  }
  return new Promise((resolve, reject) => {
    api.tabs.sendMessage(tab.id, { type, ...extra }, (response) => {
      const error = api.runtime.lastError;
      if (error) reject(new Error(error.message));
      else resolve(response);
    });
  });
}

function updateCount() {
  $("count").textContent = selected.size + " selected";
}

function renderChats() {
  const query = $("search").value.trim().toLocaleLowerCase();
  const list = $("chatList");
  list.replaceChildren();
  const visible = chats.filter((chat) => chat.name.toLocaleLowerCase().includes(query));

  if (!visible.length) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = chats.length ? "No chats match that search." : "No chats found. Open WhatsApp Web and try refresh.";
    list.append(empty);
  }

  for (const chat of visible) {
    const label = document.createElement("label");
    label.className = "chat-option";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = selected.has(chat.key);
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) selected.add(chat.key);
      else selected.delete(chat.key);
      updateCount();
    });
    const name = document.createElement("span");
    name.className = "chat-name";
    name.textContent = chat.name;
    label.append(checkbox, name);
    list.append(label);
  }
  updateCount();
}

function renderProfiles() {
  const select = $("profileSelect");
  select.replaceChildren(new Option("Current selection", ""));
  for (const name of Object.keys(profiles).sort()) select.add(new Option(name, name));
}

async function refreshChats() {
  $("status").textContent = "Scanning…";
  try {
    const response = await sendToPage("WASCOPE_GET_CHATS");
    chats = Array.isArray(response?.chats) ? response.chats : [];
    $("status").textContent = "Connected";
    renderChats();
    $("message").textContent = chats.length ? "Chat list updated." : "No chat rows detected yet.";
  } catch (error) {
    $("status").textContent = "Not connected";
    $("message").textContent = error.message || "Could not connect to WhatsApp Web.";
    chats = [];
    renderChats();
  }
}

async function loadSettings() {
  const data = await storageGet(["wascopeAllowed", "wascopeProfiles"]);
  selected = new Set(data.wascopeAllowed || []);
  profiles = data.wascopeProfiles || {};
  renderProfiles();
}

$("search").addEventListener("input", renderChats);
$("refresh").addEventListener("click", refreshChats);

$("profileSelect").addEventListener("change", () => {
  const name = $("profileSelect").value;
  if (name && profiles[name]) {
    selected = new Set(profiles[name]);
    renderChats();
    $("message").textContent = "Loaded profile: " + name;
  }
});

$("saveProfile").addEventListener("click", async () => {
  const name = window.prompt("Name this profile:");
  if (!name || !name.trim()) return;
  profiles[name.trim()] = [...selected];
  await storageSet({ wascopeProfiles: profiles });
  renderProfiles();
  $("profileSelect").value = name.trim();
  $("message").textContent = "Profile saved.";
});

$("apply").addEventListener("click", async () => {
  try {
    await storageSet({ wascopeAllowed: [...selected], wascopeEnabled: true });
    await sendToPage("WASCOPE_APPLY", { allowed: [...selected], enabled: true });
    $("message").textContent = "Filter applied.";
  } catch (error) {
    $("message").textContent = error.message || "Could not apply filter.";
  }
});

$("showAll").addEventListener("click", async () => {
  try {
    await storageSet({ wascopeEnabled: false });
    await sendToPage("WASCOPE_APPLY", { enabled: false });
    $("message").textContent = "All chats are visible.";
  } catch (error) {
    $("message").textContent = error.message || "Could not update WhatsApp Web.";
  }
});

(async function init() {
  try {
    await loadSettings();
    await refreshChats();
  } catch (error) {
    $("status").textContent = "Error";
    $("message").textContent = error.message || "WAScope could not start.";
  }
})();
