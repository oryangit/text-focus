// The shared look of everything Text Focus shows on a page, and the user's settings.
(() => {
  if (globalThis.__textFocusUI) return;

  const settings = {
    dim: 0.75,           // how dark the rest of the page gets, 0 to 1
    followMouse: true,   // the marker follows the mouse; keys, taps and dragging always work
    button: true,        // show buttons beside selected text
    theme: "auto",       // auto, light or dark
  };
  const DEFAULTS = { ...settings }, watchers = new Set();
  const update = (changes) => { Object.assign(settings, changes); watchers.forEach((fn) => fn()); };
  const store = globalThis.chrome?.storage?.sync;
  store?.get(DEFAULTS).then(update, () => {});
  store?.onChanged.addListener((c) => update(Object.fromEntries(Object.entries(c).filter(([k]) => k in DEFAULTS).map(([k, v]) => [k, v.newValue ?? DEFAULTS[k]]))));

  const DARK = "--bg:#20232a; --raised:#2b2f38; --ink:#f1f2f4; --soft:#a9b0bc; --line:#3b404b; --field:#878f9e; --main:#5fd0bd; --on-main:#062b26; --tint:#24433f; --mark:#ffd84d; --bad:#ffa08f; --shadow:0 0 0 1px #454b57, 0 12px 40px rgba(0,0,0,.55); color-scheme:dark;";
  const CSS = `
    :host { all: initial; }
    .ui { --bg:#fff; --raised:#f2f4f5; --ink:#1b1f24; --soft:#5b6470; --line:#dfe3e6; --field:#858e99; --main:#0b6b60; --on-main:#fff; --tint:#dff1ee; --mark:#ffd84d; --bad:#b3261e;
      --shadow:0 0 0 1px rgba(20,30,40,.1), 0 2px 6px rgba(20,30,40,.1), 0 12px 36px rgba(20,30,40,.22); color-scheme:light;
      font: 15px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; color: var(--ink); }
    .ui[data-theme=dark] { ${DARK} }
    @media (prefers-color-scheme: dark) { .ui[data-theme=auto] { ${DARK} } }
    * { box-sizing: border-box; }
    [hidden] { display: none !important; }
    button { font: 600 14px/1.2 system-ui, -apple-system, "Segoe UI", sans-serif; color: var(--ink); background: none; border: 0; border-radius: 8px; padding: 0 12px; min-height: 36px;
      display: inline-flex; align-items: center; justify-content: center; gap: 7px; cursor: pointer; white-space: nowrap; }
    button:hover { background: var(--raised); }
    :is(button, a, input, select, [tabindex]):focus-visible { outline: 2px solid var(--main); outline-offset: 1px; }
    button.icon { width: 36px; padding: 0; color: var(--soft); flex: none; }
    button.icon:hover { color: var(--ink); }
    button.quiet { background: var(--raised); }
    button.quiet:hover { background: var(--line); }
    svg { width: 18px; height: 18px; flex: none; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
    @keyframes rise { from { opacity: 0; transform: translateY(6px); } }
    @keyframes appear { from { opacity: 0; } }
    @media (prefers-reduced-motion: reduce) { * { animation: none !important; } }
    @media (pointer: coarse) { button { min-height: 44px; } button.icon { width: 44px; } }
  `;

  const ICONS = {
    focus: '<path d="M4 5h16M4 19h16"/><rect x="3" y="9" width="18" height="6" rx="2" fill="currentColor" stroke="none"/>',
    table: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M3.5 10h17M10 10v9.500"/>',
    what: '<circle cx="12" cy="12" r="9"/><path d="M9.600 9.500a2.500 2.500 0 1 1 3.400 2.400c-.7.300-1 .8-1 1.600M12 16.800v.01"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    gear: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.600"/><circle cx="8" cy="17" r="2.600"/>',
    pick: '<path d="M4 8V5h3M17 5h3v3M20 16v3h-3M7 19H4v-3M9 10h6M9 14h4"/>',
    search: '<circle cx="11" cy="11" r="6.500"/><path d="M16 16l4 4"/>',
    filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
    columns: '<rect x="3.500" y="4.500" width="17" height="15" rx="2"/><path d="M9.200 4.500v15M14.800 4.500v15"/>',
    copy: '<rect x="8.500" y="8.500" width="11" height="11" rx="2"/><path d="M15.500 8.500v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/>',
    done: '<path d="M5 12.500l4.500 4.500L19 7.500"/>',
    up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
    sort: '<path d="M8 10l4-4 4 4M8 14l4 4 4-4"/>',
  };
  const svg = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

  // Everything from the page or from a service goes in as text, never as markup.
  function el(tag, props = {}, ...kids) {
    const e = Object.assign(document.createElement(tag), props);
    e.append(...kids.filter((k) => k != null));
    return e;
  }

  // A button with an icon, a label, or both. An icon alone needs a name to announce.
  function button(icon, label, onclick, props = {}) {
    const b = el("button", { type: "button", onclick, ...props });
    if (icon) b.innerHTML = svg(icon);
    if (label) b.append(el("span", { textContent: label }));
    return b;
  }
  function iconButton(icon, name, onclick, props = {}) {
    const b = button(icon, "", onclick, { title: name, ...props });
    b.classList.add("icon");
    b.setAttribute("aria-label", name);
    return b;
  }

  // Its own corner of the page, where the page's styles do not reach.
  function makeHost(id, css) {
    const host = el("div", { id }), root = el("div", { className: "ui" });
    host.style.cssText = "position:fixed;inset:0 auto auto 0;width:0;height:0;z-index:2147483647";
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS + css);
    const shadow = host.attachShadow({ mode: "open" });
    shadow.adoptedStyleSheets = [sheet];
    shadow.append(root);
    const dress = () => { root.dataset.theme = settings.theme; if (!host.isConnected) watchers.delete(dress); };
    root.dataset.theme = settings.theme;
    watchers.add(dress);
    return [host, root];
  }

  globalThis.__textFocusUI = { settings, DEFAULTS, update, watch: (fn) => watchers.add(fn), el, svg, button, iconButton, makeHost };
})();
