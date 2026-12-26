(() => {
  if (window.__wascopeLoaded) return;
  window.__wascopeLoaded = true;

  // Use the cross-browser chrome.* compatibility API (Firefox supports it too).
  const api = globalThis.chrome;
  const STYLE_ID = "wascope-filter-style";
  const ROW_SELECTOR = '[data-testid="cell-frame-container"], [role="listitem"]';
  let allowed = new Set();
  let enabled = false;
  let settingsReady = false;
  let activeRoot = null;
  let rootObserver = null;
  let documentObserver = null;

  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent =
      '.wascope-hidden-chat{display:none!important}' +
      '.wascope-hidden-archived{display:none!important}' +
      '.wascope-initializing [data-testid="cell-frame-container"],' +
      '.wascope-initializing [role="listitem"]{visibility:hidden!important}';
    (document.documentElement || document.head)?.appendChild(style);
  }

  function chatContainer() {
    return document.querySelector('#pane-side') ||
      document.querySelector('[data-testid="chat-list"]') ||
      document.querySelector('[aria-label="Chat list"]');
  }

  function rowsWithin(root) {
    if (!root) return [];
    const rows = [];
    if (root.matches?.(ROW_SELECTOR)) rows.push(root);
    root.querySelectorAll?.(ROW_SELECTOR).forEach((row) => rows.push(row));
    return rows;
  }

  function getChatInfo(row) {
    const titleNode = row.querySelector('[data-testid="cell-frame-title"] [title]') ||
      row.querySelector('span[title]') ||
      row.querySelector('[dir="auto"]');
    const name = (titleNode?.getAttribute("title") || titleNode?.textContent || "")
      .trim().replace(/\s+/g, " ");
    if (!name) return null;

    const stableId = row.getAttribute("data-id") ||
      row.querySelector("[data-id]")?.getAttribute("data-id");
    const key = stableId
      ? "id:" + stableId
      : "name:" + name.toLocaleLowerCase();
    return { key, name };
  }

  function isArchivedEntry(element) {
    const testId = (element.getAttribute("data-testid") || "").toLowerCase();
    const aria = (element.getAttribute("aria-label") || "").trim().toLowerCase();
    const title = (element.getAttribute("title") || "").trim().toLowerCase();
    const text = (element.innerText || element.textContent || "").trim().toLowerCase();
    return testId.includes("archived") ||
      aria === "archived" || aria === "archived chats" ||
      title === "archived" || title === "archived chats" ||
      text === "archived" || text === "archived chats";
  }

  function updateArchivedEntries(root = activeRoot) {
    if (!root) return;
    const candidates = root.querySelectorAll(
      '[data-testid*="archived" i], [aria-label*="archived" i], [title*="archived" i], [role="button"], [role="listitem"]'
    );
    for (const element of candidates) {
      if (!isArchivedEntry(element)) continue;
      const target = element.closest(ROW_SELECTOR) || element;
      target.classList.add("wascope-hidden-archived");
    }
  }

  function updateRow(row) {
    if (!(row instanceof Element)) return;
    if (isArchivedEntry(row)) {
      row.classList.add("wascope-hidden-archived");
      return;
    }
    const info = getChatInfo(row);
    if (!info) return;
    const shouldHide = settingsReady && enabled && !allowed.has(info.key);
    row.classList.toggle("wascope-hidden-chat", shouldHide);
  }

  function pinAllowedChats() {
    if (!settingsReady || !enabled || !activeRoot) return;
    const groups = new Map();
    for (const row of rowsWithin(activeRoot)) {
      const info = getChatInfo(row);
      if (!info || !row.parentElement) continue;
      if (!groups.has(row.parentElement)) groups.set(row.parentElement, []);
      groups.get(row.parentElement).push({ row, pinned: allowed.has(info.key) });
    }

    for (const [parent, entries] of groups) {
      const firstUnpinned = entries.find((entry) => !entry.pinned)?.row;
      if (!firstUnpinned) continue;
      for (const entry of entries) {
        if (entry.pinned && entry.row !== firstUnpinned &&
            (firstUnpinned.compareDocumentPosition(entry.row) & Node.DOCUMENT_POSITION_FOLLOWING)) {
          parent.insertBefore(entry.row, firstUnpinned);
        }
      }
    }
  }

  function attachRoot() {
    const root = chatContainer();
    if (!root || root === activeRoot) return;

    rootObserver?.disconnect();
    activeRoot = root;
    root.classList.add("wascope-initializing");
    rootObserver = new MutationObserver((mutations) => {
      const changedRows = new Set();
      for (const mutation of mutations) {
        const target = mutation.target instanceof Element
          ? mutation.target
          : mutation.target.parentElement;
        const parentRow = target?.closest?.(ROW_SELECTOR);
        if (parentRow) changedRows.add(parentRow);

        for (const added of mutation.addedNodes) {
          if (added instanceof Element) {
            if (added.matches(ROW_SELECTOR)) changedRows.add(added);
            added.querySelectorAll(ROW_SELECTOR).forEach((row) => changedRows.add(row));
          }
        }
      }
      changedRows.forEach(updateRow);
      updateArchivedEntries(activeRoot);
      if (changedRows.size) pinAllowedChats();
    });

    rootObserver.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["title", "data-id"] });
    rowsWithin(root).forEach(updateRow);
    updateArchivedEntries(root);
    if (settingsReady) root.classList.remove("wascope-initializing");
  }

  function applyAll() {
    attachRoot();
    if (!activeRoot) return;
    rowsWithin(activeRoot).forEach(updateRow);
    updateArchivedEntries(activeRoot);
    if (settingsReady) {
      activeRoot.classList.remove("wascope-initializing");
      pinAllowedChats();
    }
  }

  function scanChats() {
    attachRoot();
    if (!activeRoot) return [];
    const seen = new Set();
    const chats = [];
    for (const row of rowsWithin(activeRoot)) {
      const info = getChatInfo(row);
      if (info && !seen.has(info.key)) {
        seen.add(info.key);
        chats.push(info);
      }
    }
    return chats;
  }

  api.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes.wascopeAllowed) allowed = new Set(changes.wascopeAllowed.newValue || []);
    if (changes.wascopeEnabled) enabled = Boolean(changes.wascopeEnabled.newValue);
    applyAll();
  });

  api.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type === "WASCOPE_GET_CHATS") {
      sendResponse({ chats: scanChats() });
      return false;
    }
    if (message?.type === "WASCOPE_APPLY") {
      if (Array.isArray(message.allowed)) allowed = new Set(message.allowed);
      if (typeof message.enabled === "boolean") enabled = message.enabled;
      applyAll();
      sendResponse({ ok: true });
      return false;
    }
    return false;
  });

  ensureStyle();

  documentObserver = new MutationObserver(attachRoot);
  const observeDocument = () => {
    if (document.documentElement) {
      documentObserver.observe(document.documentElement, { childList: true, subtree: true });
      attachRoot();
    } else {
      document.addEventListener("DOMContentLoaded", observeDocument, { once: true });
    }
  };
  observeDocument();

  api.storage.local.get(["wascopeAllowed", "wascopeEnabled"], (data) => {
    const error = api.runtime.lastError;
    if (error) {
      settingsReady = true;
      applyAll();
      return;
    }
    allowed = new Set(data.wascopeAllowed || []);
    enabled = Boolean(data.wascopeEnabled);
    settingsReady = true;
    applyAll();
  });
})();
