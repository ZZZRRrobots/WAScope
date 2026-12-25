(() => {
  if (window.__wascopeLoaded) return;
  window.__wascopeLoaded = true;

  const STYLE_ID = "wascope-filter-style";
  const ROW_SELECTORS = [
    '[data-testid="cell-frame-container"]',
    '[role="listitem"]'
  ];
  let observer;
  let refreshTimer;
  let allowed = new Set();
  let enabled = false;

  function chatContainer() {
    return document.querySelector('[aria-label="Chat list"]') ||
      document.querySelector('[data-testid="chat-list"]') ||
      document.querySelector('#pane-side');
  }

  function findRows() {
    const root = chatContainer();
    if (!root) return [];
    const found = new Set();
    for (const selector of ROW_SELECTORS) {
      root.querySelectorAll(selector).forEach((row) => {
        if (row.closest('#pane-side') || root.contains(row)) found.add(row);
      });
    }
    return [...found].filter((row) => row.querySelector('[title], [dir="auto"]'));
  }

  function getChatInfo(row) {
    const titleNode = row.querySelector('[title]') ||
      row.querySelector('[dir="auto"]');
    const name = (titleNode?.getAttribute("title") || titleNode?.textContent || "")
      .trim().replace(/\s+/g, " ");
    if (!name) return null;

    const stableId = row.getAttribute("data-id") ||
      row.querySelector("[data-id]")?.getAttribute("data-id");
    const key = stableId ? "id:" + stableId : "name:" + name.toLocaleLowerCase();
    return { key, name };
  }

  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = '.wascope-hidden-chat { display: none !important; }';
    document.documentElement.append(style);
  }

  function applyFilter() {
    ensureStyle();
    for (const row of findRows()) {
      const info = getChatInfo(row);
      if (!info) continue;
      const hide = enabled && !allowed.has(info.key);
      row.classList.toggle("wascope-hidden-chat", hide);
    }
  }

  function scheduleApply() {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(applyFilter, 80);
  }

  function observe() {
    const root = chatContainer();
    if (!root || (observer && observer.__root === root)) return;
    observer?.disconnect();
    observer = new MutationObserver(scheduleApply);
    observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["title", "data-id"] });
    observer.__root = root;
  }

  function scanChats() {
    observe();
    return findRows().map(getChatInfo).filter(Boolean)
      .filter((chat, index, array) => array.findIndex((item) => item.key === chat.key) === index);
  }

  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes.wascopeAllowed) allowed = new Set(changes.wascopeAllowed.newValue || []);
    if (changes.wascopeEnabled) enabled = Boolean(changes.wascopeEnabled.newValue);
    scheduleApply();
  });

  browser.runtime.onMessage.addListener((message) => {
    if (message?.type === "WASCOPE_GET_CHATS") {
      return Promise.resolve({ chats: scanChats() });
    }
    if (message?.type === "WASCOPE_APPLY") {
      if (Array.isArray(message.allowed)) allowed = new Set(message.allowed);
      if (typeof message.enabled === "boolean") enabled = message.enabled;
      scheduleApply();
      return Promise.resolve({ ok: true });
    }
    return undefined;
  });

  browser.storage.local.get(["wascopeAllowed", "wascopeEnabled"]).then((data) => {
    allowed = new Set(data.wascopeAllowed || []);
    enabled = Boolean(data.wascopeEnabled);
    observe();
    applyFilter();
  });

  const pageObserver = new MutationObserver(() => {
    observe();
    scheduleApply();
  });
  pageObserver.observe(document.documentElement, { childList: true, subtree: true });
})();