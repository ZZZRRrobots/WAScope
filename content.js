(() => {
  if (window.__wascopeLoaded) return;
  window.__wascopeLoaded = true;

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

  function updateRow(row) {
    if (!(row instanceof Element)) return;
    const info = getChatInfo(row);
    if (!info) return;
    const shouldHide = settingsReady && enabled && !allowed.has(info.key);
    if (row.classList.contains("wascope-hidden-chat") !== shouldHide) {
      row.classList.toggle("wascope-hidden-chat", shouldHide);
    }
  }

  // Move allowed chats ahead of other chat rows without rebuilding or cloning them.
  // This keeps their original click handlers and WhatsApp row contents intact.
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
            entry.row.compareDocumentPosition(firstUnpinned) & Node.DOCUMENT_POSITION_FOLLOWING) {
          parent.insertBefore(entry.row, firstUnpinned);
        }
      }
    }
  }

  function processTree(node) {
    if (!(node instanceof Element)) return;
    const ownRow = node.matches(ROW_SELECTOR) ? node : node.closest(ROW_SELECTOR);
    if (ownRow) updateRow(ownRow);
    node.querySelectorAll(ROW_SELECTOR).forEach(updateRow);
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
      if (changedRows.size) pinAllowedChats();
    });

    rootObserver.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["title", "data-id"] });
    rowsWithin(root).forEach(updateRow);
    if (settingsReady) {
      root.classList.remove("wascope-initializing");
      rowsWithin(root).forEach(updateRow);
    }
  }

  function applyAll() {
    attachRoot();
    if (!activeRoot) return;
    rowsWithin(activeRoot).forEach(updateRow);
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

  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes.wascopeAllowed) allowed = new Set(changes.wascopeAllowed.newValue || []);
    if (changes.wascopeEnabled) enabled = Boolean(changes.wascopeEnabled.newValue);
    applyAll();
  });

  browser.runtime.onMessage.addListener((message) => {
    if (message?.type === "WASCOPE_GET_CHATS") {
      return Promise.resolve({ chats: scanChats() });
    }
    if (message?.type === "WASCOPE_APPLY") {
      if (Array.isArray(message.allowed)) allowed = new Set(message.allowed);
      if (typeof message.enabled === "boolean") enabled = message.enabled;
      applyAll();
      return Promise.resolve({ ok: true });
    }
    return undefined;
  });

  ensureStyle();

  // Watch only for the chat-list container being mounted or replaced.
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

  // Load the saved allowlist on every page load/reload; no popup click is needed.
  browser.storage.local.get(["wascopeAllowed", "wascopeEnabled"]).then((data) => {
    allowed = new Set(data.wascopeAllowed || []);
    enabled = Boolean(data.wascopeEnabled);
    settingsReady = true;
    applyAll();
  }).catch(() => {
    settingsReady = true;
    applyAll();
  });
})();