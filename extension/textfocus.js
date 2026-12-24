// Text Focus: select a text, then read it with the rest dimmed.
// "What is this?" shows a card about a marked name, term or place (card.js).
// A table on the page becomes one you can sort and filter (tables.js).
(() => {
  if (window.__textFocus) return;

  const { settings, watch, el, button, iconButton, makeHost } = window.__textFocusUI;
  const Tables = window.__textFocusTables, Card = window.__textFocusCard;

  const FOCUS_WORDS = 4;       // from this many words the buttons offer Focus
  const ASK_WORDS = 12;        // up to this many words they offer "What is this?"
  const IDLE_SECONDS = 90;     // the clock pauses after this long without any input
  const SKIM_WPM = 1000;       // a line passed faster than this does not count as read

  const SKIP = "script,style,noscript,template,button,select,textarea,input,nav,aside,svg,[aria-hidden=true],[hidden]";
  const FOCUS_CSS = `
    .spot, .line, .outline { position: fixed; pointer-events: none; }
    .spot { border-radius: 12px; box-shadow: 0 0 0 300vmax rgba(13,16,20,var(--dim)); animation: appear .25s ease-out; }
    .line { background: rgba(255,208,38,.34); border-radius: 4px; }
    .outline { border-radius: 10px; box-shadow: 0 0 0 3px var(--main), 0 0 0 300vmax rgba(13,16,20,.35); }
    .tag, .chip { position: fixed; font-size: 13px; line-height: 1; font-variant-numeric: tabular-nums; direction: ltr; }
    /* The tag fills up as you move through the paragraph. */
    .tag { height: 28px; width: 50px; display: grid; place-items: center; font-weight: 700; color: #1b1f24; border-radius: 8px; cursor: ns-resize; touch-action: none; user-select: none; -webkit-user-select: none;
      background: linear-gradient(90deg, #ffd84d var(--done), #fff var(--done)); box-shadow: 0 2px 10px rgba(0,0,0,.4); }
    .tag::before { content: ""; position: absolute; inset: -9px -4px; }
    .tag::after { content: ""; position: absolute; top: 9px; border: 5px solid transparent; }
    .tag.left::after { left: 100%; border-left-color: #fff; }
    .tag.left.full::after { border-left-color: #ffd84d; }
    .tag.right::after { right: 100%; border-right-color: #ffd84d; }
    .tag.over::after { display: none; }
    .tag.paused { background: #c5cad1; } .tag.paused.left::after { border-left-color: #c5cad1; } .tag.paused.right::after { border-right-color: #c5cad1; }
    .chip { width: 50px; text-align: center; color: #d5d9df; font-weight: 500; pointer-events: none; }
    .bar { position: fixed; left: 50%; bottom: 16px; transform: translateX(-50%); width: max-content; max-width: calc(100vw - 16px); direction: ltr; overflow: hidden;
      display: flex; align-items: center; gap: 18px; padding: 8px 8px 8px 20px; background: var(--bg); border-radius: 14px; box-shadow: var(--shadow); animation: appear .25s ease-out; }
    .bar > i { position: absolute; left: 0; bottom: 0; height: 3px; background: var(--main); transition: width .2s; }
    .stats { display: flex; gap: 18px; }
    .stats span { display: grid; line-height: 1.25; white-space: nowrap; }
    .stats b { font-size: 16px; font-variant-numeric: tabular-nums; }
    .stats small { font-size: 12px; color: var(--soft); }
    .say { line-height: 1.35; font-size: 14px; } .say b { font-weight: 650; }
    .bar .set { display: flex; gap: 2px; border-inline-start: 1px solid var(--line); padding-inline-start: 8px; }
    @media (max-width: 480px) { .bar { gap: 12px; padding-left: 14px; width: calc(100vw - 16px); justify-content: space-between; } .stats { gap: 14px; } .stats b { font-size: 15px; } .bar .set { gap: 0; padding-inline-start: 2px; } .bar button.icon { width: 40px; } }
  `;
  const OFFER_CSS = `
    .offer { position: fixed; display: flex; gap: 2px; padding: 4px; background: var(--bg); border-radius: 12px; box-shadow: var(--shadow); direction: ltr; animation: rise .14s ease-out; }
    .offer button { padding: 0 11px 0 9px; }
    .offer svg { color: var(--main); }
  `;
  const PANEL_CSS = Tables.CSS + `
    .marks .line { position: fixed; pointer-events: none; background: rgba(255,208,38,.34); border-radius: 4px; }
    .panel { position: fixed; top: 12px; max-height: calc(100vh - 24px); display: flex; flex-direction: column; background: var(--bg); border-radius: 14px; box-shadow: var(--shadow); overflow: hidden; animation: rise .18s ease-out; }
    .panel.left { left: 12px; } .panel.right { right: 12px; }
    .panel.low { left: 0; right: 0; top: auto; bottom: 0; height: 64vh; border-radius: 16px 16px 0 0; }
    .head { display: flex; align-items: center; gap: 8px; padding-block: 10px 8px; padding-inline: 16px 10px; }
    .head h2 { flex: 1; min-width: 0; font-size: 17px; line-height: 1.3; font-weight: 700; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .table { flex: 1; min-height: 0; display: flex; flex-direction: column; }
  `;

  let host, ui, mode = "off";
  let candidate = null, pickLevel = 0, hovered = null;     // picking
  let root, range, paras, lines, box, rtl, cur, anchorY;   // reading
  let times = new WeakMap();                               // first text node -> { ms, read }
  let totalMs, lastTick, lastInput, ticker, resizer, frame, mouse = {}, dragging = false;

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const clock = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;
  const isOurs = (e) => e.target === host;

  // ---------- Reading the page ----------

  function blockOf(node) {
    let el = node.nodeType === 1 ? node : node.parentElement;
    while (el && el !== document.body && /^(inline|contents|ruby)/.test(getComputedStyle(el).display)) el = el.parentElement;
    return el;
  }

  // Where the content of `el` starts on the screen, also when `el` itself is a scrolling box.
  function originOf(el) {
    const q = el.getBoundingClientRect(), own = scrolls(el);
    return { left: q.left - (own ? el.scrollLeft : 0), top: q.top - (own ? el.scrollTop : 0) };
  }

  function scrolls(el) {
    return el !== document.body && el !== document.documentElement
      && /auto|scroll/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 1;
  }

  // Every readable piece of text in `el`, only inside the range `within` if there is one.
  function walk(el, within) {
    return document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode: (n) => {
        if (n.nodeType === 1) return n.matches(SKIP) || n === host ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
        return n.data.trim() && (!within || within.intersectsNode(n)) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
      },
    });
  }

  // Paragraphs of the picked text, each with its lines, measured relative to `el`.
  function measure(el, within) {
    const base = originOf(el);
    const out = [];
    let group = null, breaks = 0;
    const walker = walk(el, within);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.nodeType === 1) { if (n.tagName === "BR") breaks++; continue; }
      const r = document.createRange();
      r.selectNodeContents(n);
      if (within && n === within.startContainer) r.setStart(n, within.startOffset);
      if (within && n === within.endContainer) r.setEnd(n, within.endOffset);
      const rects = [...r.getClientRects()].filter((q) => q.width > 2 && q.height > 4);
      if (!rects.length || getComputedStyle(n.parentElement).visibility === "hidden") continue;

      // A new paragraph starts at a new block or after a blank line. A heading joins the paragraph under it.
      const block = blockOf(n);
      const heading = /^H[1-6]$/.test(block.tagName);
      const changed = !group || group.block !== block || breaks > 1;
      if (changed && group?.heading && !heading) Object.assign(group, { block, heading });
      else if (changed) out.push((group = { key: n, block, heading, text: "", rects: [] }));
      breaks = 0;
      group.text += " " + r.toString();
      group.rects.push(...rects);
    }

    return out.map((g) => {
      const rows = [];
      for (const q of g.rects.sort((a, b) => a.top - b.top)) {
        const last = rows[rows.length - 1];
        const overlap = last ? Math.min(last.bottom, q.bottom) - Math.max(last.top, q.top) : 0;
        if (last && overlap > 0.5 * Math.min(last.bottom - last.top, q.height)) {
          last.left = Math.min(last.left, q.left); last.right = Math.max(last.right, q.right);
          last.bottom = Math.max(last.bottom, q.bottom);
        } else rows.push({ left: q.left, right: q.right, top: q.top, bottom: q.bottom });
      }
      const words = g.text.trim().split(/\s+/).length;
      const width = rows.reduce((s, l) => s + l.right - l.left, 0);
      for (const l of rows) {
        l.words = (words * (l.right - l.left)) / width;   // estimated from how full the line is
        l.dwell = 0;
        l.left -= base.left; l.right -= base.left; l.top -= base.top; l.bottom -= base.top;
      }
      if (!times.has(g.key)) times.set(g.key, { ms: 0, read: 0 });
      return { block: g.block, words, lines: rows, time: times.get(g.key) };
    });
  }

  // From the block under the pointer, climb to the whole column of text around it.
  function columnAround(el) {
    const count = (e) => [...e.querySelectorAll("p,li,blockquote,pre")].filter((p) => p.textContent.trim().length > 40).length;
    let best = blockOf(el);
    if (!best || best === document.body || best === document.documentElement) return null;
    for (let p = best.parentElement; p && p !== document.body; p = p.parentElement) {
      if (scrolls(best) || p.clientWidth > best.clientWidth * 1.35 + 60) break;
      if (count(best) > 1 && (/^(ARTICLE|MAIN)$/.test(best.tagName) || p.querySelector("nav,aside,footer,form"))) break;
      // Something sits beside the text, such as a menu: this is the edge of the column.
      const q = best.getBoundingClientRect();
      if ([...p.children].some((c) => {
        const o = c.getBoundingClientRect();
        return c !== best && o.width > 60 && o.height > 60 && (o.right <= q.left + 8 || o.left >= q.right - 8);
      })) break;
      best = p;
    }
    return best.innerText?.trim() ? best : null;
  }

  // ---------- Picking ----------

  function startPicking() {
    stopReading();
    mode = "pick"; candidate = hovered = null; pickLevel = 0;
    ui.replaceChildren(el("div", { className: "outline", hidden: true }), bar(el("div", { className: "say", innerHTML: "<b>Select the text you want to read,</b> or click a column to take all of it." }), false));
  }

  // The bar at the bottom of the screen.
  function bar(content, reading) {
    return el("div", { className: "bar" }, reading ? el("i") : null, content, el("div", { className: "set" },
      reading ? iconButton("pick", "Choose another text", startPicking) : null,
      ours ? iconButton("gear", "Settings", openSettings) : null,
      iconButton("close", "Close (Esc)", close)));
  }

  function showCandidate() {
    candidate = hovered && columnAround(hovered);
    for (let i = 0; candidate && i < pickLevel && candidate.parentElement !== document.documentElement; i++) candidate = candidate.parentElement;
    if (candidate && pickLevel < 0) {
      const chain = [];
      for (let e = blockOf(hovered); e && e !== candidate; e = e.parentElement) chain.unshift(e);
      candidate = chain[Math.min(-pickLevel, chain.length) - 1] || candidate;
    }
    const o = ui.querySelector(".outline");
    o.hidden = !candidate;
    if (candidate) place(o, candidate.getBoundingClientRect(), 6);
  }

  function place(el, r, pad = 0) {
    el.style.left = r.left - pad + "px"; el.style.top = r.top - pad + "px";
    el.style.width = r.right - r.left + 2 * pad + "px"; el.style.height = r.bottom - r.top + 2 * pad + "px";
  }

  // ---------- Reading ----------

  function startReading(column, within) {
    root = column; range = within || null; times = new WeakMap(); totalMs = 0; dragging = false;
    if (!remeasure()) return false;
    mode = "read";
    lastTick = lastInput = performance.now();
    ui.replaceChildren(el("div", { className: "spot" }), el("div", { className: "line" }), el("div", { className: "chips" }),
      el("div", { className: "tag", title: "Drag to move your place" }), bar(el("div", { className: "stats" }), true));
    const r = originOf(root);
    // A selection starts at its first line, a whole column at the first line on screen.
    cur = within ? 0 : Math.max(0, lines.findIndex((l) => r.top + l.top >= 0));
    keepOnScreen();
    ticker = setInterval(tick, 200);
    resizer = new ResizeObserver(() => { if (mode === "read" && remeasure()) follow(); });
    resizer.observe(root);
    draw();
    return true;
  }

  function stopReading() {
    clearInterval(ticker); resizer?.disconnect(); cancelAnimationFrame(frame); frame = 0;
  }

  function remeasure() {
    const found = measure(root, range);
    if (!found.length) return false;
    paras = found;
    lines = paras.flatMap((p, i) => p.lines.map((l) => Object.assign(l, { para: i })));
    cur = clamp(cur || 0, 0, lines.length - 1);
    box = {
      left: Math.min(...lines.map((l) => l.left)), right: Math.max(...lines.map((l) => l.right)),
      top: Math.min(...lines.map((l) => l.top)), bottom: Math.max(...lines.map((l) => l.bottom)),
    };
    rtl = getComputedStyle(paras[0].block).direction === "rtl";
    return true;
  }

  // One rule for the marker: it sits on the line nearest to a height on the screen (anchorY).
  // Mouse, tap and drag set that height; scrolling moves the text past it.
  function follow() {
    const y = anchorY - originOf(root).top;
    let best = 0, dist = Infinity;
    lines.forEach((l, i) => {
      const d = y < l.top ? l.top - y : y > l.bottom ? y - l.bottom : 0;
      if (d < dist) { dist = d; best = i; }
    });
    cur = best;
    requestDraw();
  }

  function scroller(from = root) {
    for (let e = from; e; e = e.parentElement) if (scrolls(e)) return e;
    return document.scrollingElement;
  }

  // The part of the screen where the text can be seen: the window, or the scrolling box it sits in.
  function view() {
    const s = scroller();
    if (s === document.scrollingElement) return { top: 0, bottom: innerHeight };
    const q = s.getBoundingClientRect();
    return { top: Math.max(0, q.top), bottom: Math.min(innerHeight, q.bottom) };
  }

  function keepOnScreen() {
    const v = view(), h = v.bottom - v.top;
    const at = () => originOf(root).top + (lines[cur].top + lines[cur].bottom) / 2;
    if (at() < v.top + h * 0.12 || at() > v.top + h * 0.75) scroller().scrollBy({ top: at() - v.top - h * 0.4, behavior: "instant" });
    anchorY = at();
  }

  function step(by) {
    cur = clamp(cur + by, 0, lines.length - 1);
    keepOnScreen();
    requestDraw();
  }

  function onScreen() {
    const v = view(), y = originOf(root).top + (lines[cur].top + lines[cur].bottom) / 2;
    return y > v.top && y < v.bottom;
  }

  const isPaused = () => document.hidden || !onScreen() || performance.now() - lastInput > IDLE_SECONDS * 1000;

  function tick() {
    if (!root.isConnected) return close();
    const now = performance.now(), dt = Math.min(now - lastTick, 1000);
    lastTick = now;
    if (!isPaused()) {
      const line = lines[cur], p = paras[line.para];
      totalMs += dt; p.time.ms += dt;
      const needed = (line.words * 60000) / SKIM_WPM;
      if (line.dwell < needed && line.dwell + dt >= needed) p.time.read = Math.min(p.words, p.time.read + line.words);
      line.dwell += dt;
    }
    requestDraw();
  }

  function requestDraw() {
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; if (mode === "read") draw(); });
  }

  function draw() {
    const o = originOf(root), W = document.documentElement.clientWidth;
    const v = view(), t = clamp(o.top + box.top - 14, v.top, v.bottom), b = clamp(o.top + box.bottom + 14, t, v.bottom);
    const l = clamp(o.left + box.left - 14, 0, W), r = clamp(o.left + box.right + 14, l, W), spot = ui.querySelector(".spot");
    place(spot, { left: l, right: r, top: t, bottom: b });
    // Corners are round only where the text really ends.
    const top = o.top + box.top - 14 < v.top ? 0 : 12, end = o.top + box.bottom + 14 > v.bottom ? 0 : 12;
    spot.style.borderRadius = `${top}px ${top}px ${end}px ${end}px`;
    spot.style.setProperty("--dim", settings.dim);

    const line = lines[cur], p = paras[line.para], visible = onScreen();
    const mark = ui.querySelector(".line"), tag = ui.querySelector(".tag");
    mark.hidden = tag.hidden = !visible;
    place(mark, { left: o.left + line.left, right: o.left + line.right, top: o.top + line.top, bottom: o.top + line.bottom }, 2);

    // The tag points at the start of the line: left for English, right for Hebrew. Without room there, the other side.
    const room = 62, sides = rtl ? ["right", "left"] : ["left", "right"];
    const side = sides.find((s) => (s === "left" ? l >= room - 4 : W - r >= room - 4));
    const x = side === "left" ? l - room + 4 : side === "right" ? r + 8 : rtl ? W - 54 : 4;
    const middle = o.top + (line.top + line.bottom) / 2;
    const done = Math.round((100 * (p.lines.indexOf(line) + 1)) / p.lines.length);
    tag.className = `tag ${side || "over"}${done === 100 ? " full" : ""}${isPaused() ? " paused" : ""}`;
    tag.style.setProperty("--done", done + "%");
    tag.style.left = x + "px";
    // With no margin at all, sit just above the line, over text that was already read.
    tag.style.top = (side ? middle - 14 : o.top + line.top - 32) + "px";
    tag.textContent = clock(p.time.ms);

    ui.querySelector(".chips").innerHTML = side ? paras.map((q, i) => {
      const y = o.top + (q.lines[0].top + q.lines[0].bottom) / 2 - 7;
      if (q.time.ms < 1000 || i === line.para || y < v.top - 7 || y > v.bottom - 7) return "";
      return `<div class="chip" style="left:${x}px;top:${y}px">${clock(q.time.ms)}</div>`;
    }).join("") : "";

    const words = paras.reduce((s, q) => s + q.words, 0), read = paras.reduce((s, q) => s + q.time.read, 0);
    const wpm = read >= 20 && totalMs > 5000 ? read / (totalMs / 60000) : 0;
    const left = lines.slice(cur).reduce((s, q) => s + q.words, 0);
    ui.querySelector(".bar > i").style.width = (100 * (1 - left / words) + (cur === lines.length - 1 ? 100 : 0)) + "%";
    const stats = [[`${line.para + 1} of ${paras.length}`, paras.length > 1 ? "paragraphs" : "paragraph"], [clock(totalMs), isPaused() ? "paused" : "reading"]];
    if (wpm) stats.push([Math.round(wpm), "words/min"], [left / wpm < 1 ? "< 1 min" : `${Math.round(left / wpm)} min`, "left"]);
    ui.querySelector(".stats").replaceChildren(...stats.map(([value, label]) => el("span", {}, el("b", { textContent: value }), el("small", { textContent: label }))));
  }

  // ---------- Input ----------

  function stop(e) { e.preventDefault(); e.stopImmediatePropagation(); }

  const handlers = {
    pointermove(e) {
      const moved = e.clientX !== mouse.x || e.clientY !== mouse.y;   // scrolling also fires this event
      mouse = { x: e.clientX, y: e.clientY };
      if (mode === "pick" && !isOurs(e) && e.pointerType !== "touch") {
        if (hovered !== e.target) { hovered = e.target; pickLevel = 0; }
        showCandidate();
      }
      if (mode !== "read" || !moved) return;
      lastInput = performance.now();
      if (dragging) { anchorY = e.clientY; follow(); return; }
      if (!settings.followMouse || e.pointerType === "touch" || isOurs(e)) return;
      const o = originOf(root);
      if (e.clientX > o.left + box.left - 80 && e.clientX < o.left + box.right + 80) { anchorY = e.clientY; follow(); }
    },
    pointerdown(e) {
      if (mode === "read" && e.composedPath()[0].classList?.contains("tag")) { dragging = true; e.preventDefault(); }
    },
    pointerup() { dragging = false; },
    pointercancel() { dragging = false; },
    click(e) {
      if (isOurs(e)) return;
      if (mode === "pick") {
        stop(e);
        if (readSelection(selected())) return;
        if (hovered !== e.target) { hovered = e.target; pickLevel = 0; }
        showCandidate();
        if (candidate) startReading(candidate);
      } else if (root.contains(e.target)) { lastInput = performance.now(); anchorY = e.clientY; follow(); }
    },
    keydown(e) {
      const el = e.composedPath()[0];
      if (e.key === "Escape") { stop(e); return close(); }
      if (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (mode === "read") lastInput = performance.now();
      const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (!by) return;
      stop(e);
      if (mode === "read") step(by);
      else { pickLevel -= by; showCandidate(); }
    },
    scroll() {
      if (mode === "pick") showCandidate();
      else { lastInput = performance.now(); follow(); }
    },
    resize() { if (mode === "read" && remeasure()) follow(); },
  };

  // ---------- On and off ----------

  // The text selected on the page, or null.
  function selected() {
    const sel = getSelection();
    return sel.rangeCount && sel.toString().trim() ? sel.getRangeAt(0).cloneRange() : null;
  }

  function readSelection(r) {
    if (!r) return false;
    const c = r.commonAncestorContainer;
    if (!startReading(c.nodeType === 1 ? c : blockOf(c), r)) return false;
    getSelection().removeAllRanges();
    return true;
  }

  function open(picked = selected()) {
    hideButton();
    shutPanel();
    shutCard();
    [host, ui] = makeHost("text-focus-host", FOCUS_CSS);
    document.documentElement.append(host);
    for (const [name, fn] of Object.entries(handlers)) window.addEventListener(name, fn, { capture: true, passive: false });

    // Text selected beforehand is what to read. Otherwise ask for it.
    if (!readSelection(picked)) startPicking();
  }

  function close() {
    if (mode === "off") return;
    stopReading();
    mode = "off";
    for (const [name, fn] of Object.entries(handlers)) window.removeEventListener(name, fn, { capture: true });
    host.remove();
  }

  // ---------- The table panel ----------

  let panelHost, panel, source, marked;

  const ours = globalThis.chrome?.runtime?.id;
  const openSettings = () => chrome.runtime.sendMessage({ openSettings: true });

  // The selected text, and for every character where it sits on the page.
  function readSource(r) {
    const c = r.commonAncestorContainer, walker = walk(c.nodeType === 1 ? c : c.parentElement, r);
    let text = "", last = null;
    const at = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.nodeType === 1) { if (n.tagName === "BR" && text) { text += "\n"; at.push(null); } continue; }
      const from = n === r.startContainer ? r.startOffset : 0, to = n === r.endContainer ? r.endOffset : n.length;
      if (to <= from) continue;
      const block = blockOf(n);
      if (last && block !== last) { text += "\n"; at.push(null); }
      last = block;
      const keepsSpace = /pre|break-spaces/.test(getComputedStyle(n.parentElement).whiteSpace);
      for (let i = from; i < to; i++) {
        const space = !keepsSpace && /\s/.test(n.data[i]);
        if (space && (text === "" || /\s$/.test(text))) continue;
        text += space ? " " : n.data[i];
        at.push([n, i]);
      }
    }
    return { text, at, range: r, dir: getComputedStyle(blockOf(c)).direction };
  }

  // The table in a selection: a real one, or text laid out like one. Null when there is none.
  function findTable(r) {
    const real = Tables.touching(r);
    if (real.length) return { ...real[0], others: real.length - 1 };
    if (r.toString().length > 100000) return null;
    const src = readSource(r), lines = [];
    let from = 0;
    for (const text of src.text.split("\n")) {
      const a = src.at.slice(from, from + text.length).filter(Boolean);
      let source = null;
      if (a.length) {
        source = document.createRange();
        source.setStart(...a[0]); source.setEnd(a[a.length - 1][0], a[a.length - 1][1] + 1);
      }
      lines.push({ text, source });
      from += text.length + 1;
    }
    return Tables.fromLines(lines);
  }

  // What a table is about: its own caption, or the heading just before it.
  function titleOf(t, r) {
    if (t.title) return t.title;
    const at = t.element || r.startContainer;
    const before = [...document.querySelectorAll("h1,h2,h3,h4,h5,h6")].filter((h) => at.compareDocumentPosition(h) & Node.DOCUMENT_POSITION_PRECEDING).pop();
    return before?.innerText.replace(/\s+/g, " ").trim() || "Table";
  }

  function openPanel(r, table) {
    if (!r || !table) return;
    shutPanel();
    shutCard();
    hideButton();
    source = r;
    const q = (table.element || r).getBoundingClientRect(), narrow = innerWidth < 720;
    const side = narrow ? "low" : (q.left + q.right) / 2 < innerWidth / 2 ? "right" : "left";
    const around = blockOf(r.commonAncestorContainer), title = titleOf(table, r);
    [panelHost, panel] = makeHost("text-focus-panel", PANEL_CSS);
    const box = el("section", { className: `panel ${side}`, dir: getComputedStyle(around).direction },
      el("header", { className: "head" }, el("h2", { textContent: title, title }), iconButton("close", "Close (Esc)", shutPanel)),
      Tables.interactive(table, {
        lang: around.closest("[lang]")?.lang || "",
        hint: `Click a row to find it on the page.${table.others ? ` Your selection has ${table.others + 1} tables, and this is the longest.` : ""}`,
        decorate: (tr, row) => { if (row.source) asRow(tr, row.source); },
      }));
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", title);
    panel.append(el("div", { className: "marks" }), box);
    panel.addEventListener("click", (e) => { const row = e.target.closest(".row"); if (row && !e.target.closest("button")) showSource(row); });
    panel.addEventListener("keydown", (e) => {
      if ((e.key === "Enter" || e.key === " ") && e.target.matches(".row")) { e.preventDefault(); showSource(e.target); }
    });
    // Typing in the panel must not set off the page's own keyboard shortcuts.
    for (const name of ["keydown", "keypress", "keyup"]) panelHost.addEventListener(name, (e) => e.stopPropagation());
    // Leave the table on the page uncovered where there is room for that.
    const room = side === "right" ? innerWidth - q.right : q.left;
    if (!narrow) box.style.width = clamp(room - 28, Math.min(640, innerWidth * 0.55), 840) + "px";
    document.documentElement.append(panelHost);
    if (!narrow) box.style.minHeight = box.offsetHeight + "px";   // stays put while filters hide rows
    getSelection().removeAllRanges();
  }

  // A row of the panel that shows its place on the page when clicked.
  function asRow(node, where) {
    node.classList.add("row");
    node.tabIndex = 0;
    node.source = where;
  }

  function shutPanel() {
    panelHost?.remove();
    panelHost = panel = source = marked = null;
  }

  // Marks on the page the row that this one came from, and brings them into view.
  function showSource(row) {
    panel.querySelectorAll(".row.on").forEach((e) => e.classList.remove("on"));
    row.classList.add("on");
    marked = row.source;
    if (marked) {
      const q = marked.getBoundingClientRect(), sheet = panel.querySelector(".low");
      const bottom = sheet ? sheet.getBoundingClientRect().top : innerHeight;
      if (q.top < Math.min(150, bottom * 0.45) || q.bottom > bottom - 10) {   // sites often keep a bar at the top
        scroller(marked.startContainer?.parentElement || marked.parentElement).scrollBy({ top: q.top - bottom * (sheet ? 0.6 : 0.5), behavior: "instant" });
      }
    }
    placeMarks();
  }

  function placeMarks() {
    if (!panel) return;
    panel.querySelector(".marks").replaceChildren(...(!marked ? [] : marked.nodeType ? [marked.getBoundingClientRect()] : [...marked.getClientRects()]).filter((q) => q.width > 2).map((q) => {
      const m = el("div", { className: "line" });
      place(m, q, 2);
      return m;
    }));
  }

  addEventListener("scroll", placeMarks, { capture: true, passive: true });
  addEventListener("resize", placeMarks);
  addEventListener("keydown", (e) => { if (e.key === "Escape" && (panel || card)) { stop(e); shutPanel(); shutCard(); } }, true);

  // ---------- What is this? ----------

  let card, asking;

  // askContext(msg, signal) resolves to { result } or { error }. The demo page brings its own.
  let askContext = ours ? (msg, signal) => new Promise((resolve) => {
    const port = chrome.runtime.connect({ name: "context" });
    port.onMessage.addListener((answer) => { resolve(answer); port.disconnect(); });
    port.onDisconnect.addListener(() => resolve({ error: "The connection to the extension was lost. Reload the page and try again." }));
    signal.addEventListener("abort", () => port.disconnect());
    port.postMessage(msg);
  }) : null;

  function shutCard() { asking?.abort(); card?.close(); card = asking = null; }

  // The words around the selection, which tell people and meanings apart. Short paragraphs bring their neighbours.
  function wordsAround(r) {
    const c = r.commonAncestorContainer;
    let el = blockOf(c);
    while (el.parentElement && el.parentElement !== document.body && el.innerText.length < 400 && el.parentElement.innerText.length < 6000) el = el.parentElement;
    const text = readSource(rangeOf(el)).text;
    const at = text.indexOf(r.toString().replace(/\s+/g, " ").trim());
    return text.slice(Math.max(0, at - 1200), Math.max(0, at) + 1500);
  }

  function rangeOf(el) { const r = document.createRange(); r.selectNodeContents(el); return r; }

  function openCard(r) {
    if (!r) return;
    shutPanel();
    shutCard();
    hideButton();
    const rect = () => { const q = r.getBoundingClientRect(); return q.width || q.height ? q : null; };
    card = Card.open({
      text: r.toString().replace(/\s+/g, " ").trim(), near: readSource(rangeOf(blockOf(r.commonAncestorContainer))).text.slice(0, 1500), around: wordsAround(r), rect, onClose: shutCard,
      pageLang: blockOf(r.commonAncestorContainer).closest("[lang]")?.lang || "",
      ask: async (msg) => {
        asking?.abort();
        asking = new AbortController();
        const answer = await askContext(msg, asking.signal);
        return answer.result || answer;
      },
    });
  }

  // ---------- The button beside selected text ----------

  let buttonHost, offer, offered, waiting;

  function hideButton() { buttonHost?.remove(); offered = null; }

  function offerButton() {
    const r = mode === "off" && !card && settings.button ? selected() : null;
    const at = r && (r.commonAncestorContainer.nodeType === 1 ? r.commonAncestorContainer : r.commonAncestorContainer.parentElement);
    if (!r || at === document.documentElement || at.isContentEditable) return hideButton();
    // Selecting across two cells is enough for a table, however few words that is.
    const cells = at.closest("td,th,[role=cell],[role=gridcell],table,[role=table],[role=grid]")?.matches("table,[role=table],[role=grid]");
    const text = r.toString(), words = text.trim().split(/\s+/).length;
    const short = !cells && askContext && words <= ASK_WORDS && text.length < 160 && /[\p{L}]{2}|\p{Lo}/u.test(text);
    if (!cells && !short && words < FOCUS_WORDS) return hideButton();
    const table = short ? null : findTable(r), fresh = !buttonHost?.isConnected;
    if (fresh) {
      let box;
      [buttonHost, box] = makeHost("text-focus-button", OFFER_CSS);
      offer = el("div", { className: "offer" });
      offer.setAttribute("role", "toolbar");
      offer.setAttribute("aria-label", "Text Focus");
      offer.addEventListener("pointerdown", (e) => e.preventDefault());
      offer.addEventListener("mousedown", (e) => e.preventDefault());   // keeps the selection
      box.append(offer);
    }
    offered = r;
    const make = (name, icon, label, act) => { const b = button(icon, label, () => act(offered)); b.dataset.do = name; return b; };
    // Two buttons at most: what suits a name is of little use for a long text, and the other way round.
    offer.replaceChildren(...[
      words >= FOCUS_WORDS || cells ? make("focus", "focus", "Focus", open) : null,
      table ? make("table", "table", "Sort and filter", (picked) => openPanel(picked, table)) : null,
      short ? make("ask", "what", "What is this?", openCard) : null,
    ].filter(Boolean));
    if (fresh) document.documentElement.append(buttonHost);
    placeButton();
  }

  // Just under the end of the selection, or at the screen's edge when the end is out of view.
  function placeButton() {
    if (!offered) return;
    const rects = [...offered.getClientRects()].filter((q) => q.width > 2 && q.height > 4);
    const last = rects[rects.length - 1];
    if (!last) return hideButton();
    const c = offered.commonAncestorContainer, dir = getComputedStyle(c.nodeType === 1 ? c : c.parentElement).direction;
    const w = offer.offsetWidth, h = offer.offsetHeight;
    offer.style.left = clamp(dir === "rtl" ? last.left : last.right - w, 8, document.documentElement.clientWidth - w - 8) + "px";
    offer.style.top = clamp(last.bottom + 8, 8, innerHeight - h - 8) + "px";
    offer.hidden = rects[0].top > innerHeight || last.bottom < 0;
  }

  watch(() => { if (mode === "read") requestDraw(); if (!settings.button) hideButton(); });

  let pressed = false;
  const offerSoon = () => { clearTimeout(waiting); waiting = setTimeout(() => { if (!pressed) offerButton(); }, 200); };
  document.addEventListener("selectionchange", offerSoon);
  // Wait until the mouse is released, so the button does not chase the pointer.
  addEventListener("pointerdown", (e) => {
    if (e.target !== buttonHost) pressed = true;
    if (card && e.target !== card.host) shutCard();   // a click elsewhere puts the card away
  }, true);
  for (const name of ["pointerup", "pointercancel"]) addEventListener(name, () => { pressed = false; offerSoon(); }, true);
  addEventListener("scroll", placeButton, { capture: true, passive: true });
  addEventListener("resize", placeButton);

  window.__textFocus = { useContext: (fn) => { askContext = fn; }, toggle: () => (mode === "off" ? open() : close()), close };
})();
