// The small card that says what the marked words are.
(() => {
  if (globalThis.__textFocusCard) return;

  const { el, button, iconButton, makeHost } = globalThis.__textFocusUI;
  const CSS = `
    .card { position: fixed; width: min(360px, calc(100vw - 16px)); display: flex; flex-direction: column; background: var(--bg); border-radius: 14px; box-shadow: var(--shadow); overflow: hidden; animation: rise .16s ease-out; }
    .card:focus { outline: none; }
    .scroll { overflow: auto; overscroll-behavior: contain; padding: 16px; flex: 1; min-height: 0; }
    .card > .icon { position: absolute; top: 8px; inset-inline-end: 8px; z-index: 1; background: var(--bg); }
    .card > .icon:hover { background: var(--raised); }
    .top { display: flex; gap: 14px; align-items: flex-start; }
    .top > div { flex: 1; min-width: 0; }
    .top { padding-inline-end: 34px; }
    h2 { font-size: 18px; line-height: 1.3; font-weight: 700; margin: 0; overflow-wrap: anywhere; }
    p { margin: 10px 0 0; }
    .sub { color: var(--soft); font-size: 14px; line-height: 1.4; margin-top: 2px; }
    canvas { flex: none; width: 84px; height: 84px; object-fit: cover; object-position: 50% 20%; border-radius: 10px; }
    dl { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 5px 16px; margin: 12px 0 0; padding-top: 12px; border-top: 1px solid var(--line); font-size: 14px; line-height: 1.4; }
    dt { color: var(--soft); } dd { margin: 0; }
    a { color: var(--main); text-underline-offset: 2px; }
    .note { color: var(--soft); font-size: 13px; line-height: 1.4; }
    .acts { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
    .foot { padding: 9px 16px 10px; background: var(--raised); color: var(--soft); font-size: 12.5px; line-height: 1.4; }
    .choices { display: grid; gap: 6px; margin-top: 12px; }
    .pick { display: block; width: 100%; text-align: start; padding: 9px 12px; line-height: 1.35; white-space: normal; background: var(--raised); }
    .pick:hover { background: var(--tint); }
    .pick small { display: block; font-weight: 400; color: var(--soft); font-size: 13px; margin-top: 1px; }
    .wait i { display: block; height: 12px; border-radius: 6px; background: var(--raised); margin-top: 10px; animation: wait 1s ease-in-out infinite alternate; }
    @keyframes wait { to { background: var(--line); } }
    .wait i:nth-of-type(1) { width: 45%; height: 18px; margin-top: 2px; } .wait i:nth-of-type(4) { width: 70%; }
  `;

  // Pictures are drawn on a canvas from their bytes, because many sites block images from elsewhere.
  function picture(image) {
    const canvas = el("canvas", { width: 1, height: 1 });
    const bytes = Uint8Array.from(atob(image.data), (c) => c.charCodeAt(0));
    createImageBitmap(new Blob([bytes], { type: image.type })).then((b) => {
      canvas.width = b.width; canvas.height = b.height;
      canvas.getContext("2d").drawImage(b, 0, 0);
    }, () => canvas.remove());
    return canvas;
  }

  // ask(message) resolves to an answer or { error }.
  function open({ text, near, around, pageLang, rect, ask, onClose }) {
    const [host, root] = makeHost("text-focus-card", CSS);
    const card = el("div", { className: "card", tabIndex: -1 });
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-label", "What is this?");
    root.append(card);
    let live = true, turn = 0, at = rect();
    for (const name of ["keydown", "keypress", "keyup"]) host.addEventListener(name, (e) => { if (e.key !== "Escape") e.stopPropagation(); });

    function place() {
      if (!live) return;
      const q = (at = rect() || at), w = card.offsetWidth, W = document.documentElement.clientWidth;
      // Under the marked words, or above them where there is more room. Never on top of them, unless they are huge.
      const under = innerHeight - q.bottom - 16, over = q.top - 16;
      card.style.maxHeight = "none";
      const down = card.offsetHeight <= under || under >= over;
      card.style.maxHeight = Math.min(560, Math.max(220, down ? under : over)) + "px";
      const h = card.offsetHeight;
      card.style.top = Math.max(8, Math.min(innerHeight - h - 8, down ? q.bottom + 8 : q.top - h - 8)) + "px";
      card.style.left = Math.max(8, Math.min(W - w - 8, (q.left + q.right - w) / 2)) + "px";
    }
    const watch = new ResizeObserver(place);
    watch.observe(card);

    function close() {
      if (!live) return;
      live = false;
      watch.disconnect();
      removeEventListener("scroll", place, true);
      host.remove();
      onClose?.();
    }
    addEventListener("scroll", place, { capture: true, passive: true });

    const quiet = (label, act, icon) => button(icon, label, act, { className: "quiet" });
    // A title with a line under it, leaving room for the close button.
    const title = (text, under) => el("div", { className: "top" }, el("div", {}, el("h2", { textContent: text, dir: "auto" }), under ? el("div", { className: "sub", textContent: under, dir: "ltr" }) : null));
    const link = (label, href) => el("a", { textContent: label, href, target: "_blank", rel: "noopener noreferrer" });
    // A card is the text, and a line that names the sources.
    function show({ body, foot, dir = "ltr" }) {
      card.dir = dir;
      card.replaceChildren(...[iconButton("close", "Close", close), el("div", { className: "scroll", dir }, ...body), foot].filter(Boolean));
      place();
    }

    async function run(message, then) {
      const mine = ++turn, wait = el("div", { className: "wait" });
      wait.setAttribute("role", "status");
      wait.setAttribute("aria-label", "Looking it up");
      wait.append(...[1, 2, 3, 4].map(() => el("i")));
      show({ body: [wait] });
      const answer = await ask(message).catch((err) => ({ error: err.message }));
      if (!live || mine !== turn) return;
      if (!answer.error) return then(answer);
      show({ body: [title("That didn\u2019t work", answer.error),
        el("div", { className: "acts" }, quiet("Try again", () => run(message, then)), state ? quiet("Back", () => render(state)) : null)] });
    }

    let state = null;
    const start = () => run({ type: "lookup", text, near, around, pageLang }, render);

    function render(next) {
      state = next;
      const { card: c, options, note, why, lang, name } = next, dir = /^(he|ar)/.test(lang) ? "rtl" : "ltr";
      const actions = el("div", { className: "acts", dir: "ltr" });

      if (next.state === "card") {
        const head = el("div", { className: "top" }, c.image?.data ? picture(c.image) : null,
          el("div", {}, el("h2", { textContent: c.title }), c.description ? el("div", { className: "sub", textContent: c.description }) : null));
        const facts = c.facts.length ? el("dl", {}, ...c.facts.flatMap(([k, v]) => [el("dt", { textContent: k }), el("dd", { textContent: v })])) : null;
        if (options.length > 1 || (options.length === 1 && options[0].title !== c.title)) actions.append(quiet("Not this one?", () => render({ ...next, state: "choose", card: null, note: "", why: "Pick the one you mean." })));

        const foot = el("div", { className: "foot", dir: "ltr" });
        const add = (...x) => { if (foot.childNodes.length) foot.append(" \u00b7 "); foot.append(...x); };
        add(link("Wikipedia", c.url));
        if (c.facts.length) add("Facts: Wikidata");
        if (c.image?.data && c.image.credit) add(link("Photo credit", c.image.credit));
        if (c.sample) add(c.sample);
        show({ dir, foot, body: [head, c.brief ? el("p", { textContent: c.brief }) : null,
          facts, note ? el("p", { className: "note", textContent: note, dir: "ltr" }) : null, actions.childNodes.length ? actions : null].filter(Boolean) });
      } else if (next.state === "choose") {
        show({ dir, body: [title(name, why), el("div", { className: "choices" }, ...options.map((o) => {
          const b = button("", o.title, () => (o.card ? render({ ...next, state: "card", card: o.card, options: [] }) : run({ type: "open", title: o.title, lang }, (r) => render({ ...r, options, name }))), { className: "pick" });
          if (o.description) b.append(el("small", { textContent: o.description }));
          return b;
        }))] });
      } else {
        show({ dir, body: [title(name, "Wikipedia has no page that clearly matches this.")] });
      }
    }

    document.documentElement.append(host);
    start();
    card.focus({ preventScroll: true });
    return { close, host };
  }

  globalThis.__textFocusCard = { open, CSS };
})();
