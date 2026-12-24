// Turns a table that is already there into one you can sort, filter and search. No AI, nothing leaves the page.
(() => {
  if (globalThis.__textFocusTables) return;

  // ---------- Understanding values ----------

  const BIDI = /[\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069]/g;
  const tidy = (s) => String(s ?? "").replace(BIDI, "").replace(/\s+/g, " ").trim();
  // Footnote marks such as [3] are not part of a value.
  const bare = (s) => tidy(s).replace(/\s*\[[\w ]{1,4}\]/g, "").trim();
  const isBlank = (s) => /^([-\u2013\u2014.?]*|n\/?a|none|tbd|unknown|אין|לא ידוע)$/i.test(bare(s));

  // unit: [what it measures, how many base units]. Units of one kind can be compared with each other.
  const UNITS = {};
  const unit = (kind, factor, names) => names.split(" ").forEach((n) => { UNITS[n] = [kind, factor]; });
  unit("time", 1, "s sec secs second seconds שניה שנייה שניות");
  unit("time", 60, "min mins minute minutes דקה דקות דק'");
  unit("time", 3600, "h hr hrs hour hours שעה שעות");
  unit("time", 86400, "d day days יום ימים");
  unit("time", 604800, "wk week weeks שבוע שבועות");
  unit("time", 2629800, "month months חודש חודשים");
  unit("time", 31557600, "yr yrs year years שנה שנים");
  unit("length", 0.001, "mm מ\"מ"); unit("length", 0.01, "cm ס\"מ");
  unit("length", 1, "m metre metres meter meters מטר מטרים מ'"); unit("length", 1000, "km ק\"מ");
  unit("length", 0.3048, "ft foot feet"); unit("length", 1609.344, "mi mile miles");
  unit("weight", 0.001, "mg מ\"ג"); unit("weight", 1, "g gr gram grams גרם"); unit("weight", 1000, "kg ק\"ג"); unit("weight", 453.592, "lb lbs");
  unit("size", 1, "b byte bytes"); unit("size", 1e3, "kb"); unit("size", 1e6, "mb"); unit("size", 1e9, "gb"); unit("size", 1e12, "tb");
  const SCALE = { k: 1e3, thousand: 1e3, אלף: 1e3, m: 1e6, mn: 1e6, million: 1e6, מיליון: 1e6, b: 1e9, bn: 1e9, billion: 1e9, מיליארד: 1e9, t: 1e12, trillion: 1e12, טריליון: 1e12 };
  const MONTHS = {};
  "jan feb mar apr may jun jul aug sep oct nov dec".split(" ").forEach((m, i) => { MONTHS[m] = i; });
  "ינו פבר מרץ אפר מאי יונ יול אוג ספט אוק נוב דצמ".split(" ").forEach((m, i) => { MONTHS[m] = i; });
  MONTHS["מרס"] = 2;

  const NUM = "\\d+(?:[.,'\u2019 \\u00a0\\u202f]\\d+)*";

  function plainNumber(digits, commaDecimal) {
    let s = digits.replace(/['\u2019\s]/g, "");
    const dot = s.lastIndexOf("."), comma = s.lastIndexOf(",");
    let decimal = "";
    if (dot >= 0 && comma >= 0) decimal = dot > comma ? "." : ",";
    else if (comma >= 0) decimal = commaDecimal ? "," : /^\d{1,3}(,\d{2,3})*,\d{3}$/.test(s) ? "" : ",";
    else if (dot >= 0) decimal = commaDecimal || s.indexOf(".") !== dot ? "" : ".";
    if (decimal && s.split(decimal).length > 2) return NaN;
    s = s.replace(/[.,]/g, (c, i) => (c === decimal && i === s.lastIndexOf(decimal) ? "." : ""));
    return Number(s);
  }

  // "1,234", "$4.5M", "(120)", "35%", "1.2 km", "1 h 30 min" -> { kind, value }. Anything else -> null.
  function readNumber(text, commaDecimal) {
    let s = bare(text).replace(/[\u2212\u2013]/g, "-").replace(/[\u05f3\u2019]/g, "'").replace(/[\u05f4\u201d]/g, '"').replace(/^[~\u2248<>\u2264\u2265]\s*/, "");
    let sign = 1;
    if (/^\(.*\d.*\)$/.test(s)) { sign = -1; s = s.slice(1, -1); }
    if (/\d-$/.test(s)) { sign = -1; s = s.slice(0, -1); }

    const parts = [...s.matchAll(new RegExp(`(${NUM})\\s*([^\\d\\s.,]+)\\.?`, "g"))];
    const units = parts.map((p) => UNITS[p[2].toLowerCase()]);
    if (parts.length > 1 && units.every((u) => u && u[0] === units[0]?.[0])
      && !tidy(s.replace(new RegExp(`(${NUM})\\s*([^\\d\\s.,]+)\\.?`, "g"), "")).replace(/^(and|,|ו-?)+$/, "")) {
      return { kind: units[0][0], value: sign * parts.reduce((n, p, i) => n + plainNumber(p[1], commaDecimal) * units[i][1], 0) };
    }

    const m = s.match(new RegExp(`^([+-]?)\\s*([^\\d\\s+-]{0,4})\\s*([+-]?)\\s*(${NUM}|[.,]\\d+)\\s*([^\\d]*)$`));
    if (!m) return null;
    if (m[1] === "-" || m[3] === "-") sign = -sign;
    let value = plainNumber(m[4], commaDecimal), kind = m[2].toLowerCase();
    if (Number.isNaN(value)) return null;
    if (kind === "#" || kind === "no.") kind = "";
    let rest = tidy(m[5]).replace(/\.$/, "");
    if (/^(st|nd|rd|th)$/i.test(rest)) rest = "";
    const known = UNITS[rest.toLowerCase()], first = rest.split(" ")[0];
    // "M" is a million after a currency sign and in capitals, a metre otherwise.
    if (known && !(kind && SCALE[rest.toLowerCase()]) && !/^[KMB]$/.test(rest)) return { kind: known[0], value: sign * value * known[1] };
    if (SCALE[first.toLowerCase()]) { value *= SCALE[first.toLowerCase()]; rest = rest.slice(first.length).trim(); }
    if (rest.split(" ").length > 2 || rest.length > 16) return null;
    return { kind: kind + rest.toLowerCase(), value: sign * value };
  }

  const clockTime = (s) => {
    const m = bare(s).match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap])?\.?m?\.?$/i);
    if (!m || +m[2] > 59) return null;
    const h = m[4] ? (+m[1] % 12) + (/p/i.test(m[4]) ? 12 : 0) : +m[1];
    return { kind: "clock", value: h * 3600 + m[2] * 60 + +(m[3] || 0) };
  };

  const day = (y, m, d) => {
    if (y < 100) y += y < 50 ? 2000 : 1900;
    const t = new Date(Date.UTC(y, m, d));
    return t.getUTCMonth() === m && t.getUTCDate() === d ? { kind: "date", value: t.getTime() } : null;
  };
  const monthOf = (w) => {
    const s = w.toLowerCase().replace(/['\u05f3.]/g, "");
    return MONTHS[s.slice(0, 3)] ?? MONTHS[s.slice(0, 4)] ?? (s[0] === "ב" ? MONTHS[s.slice(1, 4)] ?? MONTHS[s.slice(1, 5)] : undefined);
  };

  function readDate(text, monthFirst) {
    const s = bare(text).replace(/^(mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\s+/i, "");
    let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/);
    if (m) return day(+m[1], m[2] - 1, +m[3]);
    m = s.match(/^(\d{1,2})([-/.])(\d{1,2})\2(\d{4}|\d{2})$/);
    if (m) return monthFirst ? day(+m[4], m[1] - 1, +m[3]) : day(+m[4], m[3] - 1, +m[1]);
    m = s.match(/^(\d{1,2})(?:st|nd|rd|th)?[\s-]+([^\d\s,]{3,10})[\s,-]+(\d{4}|\d{2})$/);
    if (m && monthOf(m[2]) != null) return day(+m[3], monthOf(m[2]), +m[1]);
    m = s.match(/^([^\d\s,]{3,10})\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/);
    if (m && monthOf(m[1]) != null) return day(+m[3], monthOf(m[1]), +m[2]);
    m = s.match(/^([^\d\s,]{3,10})[\s,]+(\d{4})$/);
    if (m && monthOf(m[1]) != null) return day(+m[2], monthOf(m[1]), 1);
    return null;
  }

  // Decides for a whole column what its values are, so that every cell is read the same way.
  function typeOf(cells, lang = "") {
    const full = cells.filter((c) => !isBlank(c));
    const enough = (read) => {
      const got = full.map(read), ok = got.filter(Boolean);
      const kinds = new Set(ok.map((v) => v.kind).filter(Boolean));
      // Values of different kinds, such as dollars and shekels, cannot be ranked against each other.
      return full.length > 0 && ok.length >= full.length * 0.8 && kinds.size <= 1;
    };
    if (enough(clockTime)) return { type: "number", read: clockTime };

    const slashed = full.map((c) => bare(c).match(/^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}$/)).filter(Boolean);
    const dayFirst = slashed.some((m) => +m[1] > 12), monthSecond = slashed.some((m) => +m[2] > 12);
    const guess = slashed.length > 0 && !dayFirst && !monthSecond;
    const monthFirst = monthSecond || (guess && (/^en-us/i.test(lang) || (/^(en)?$/i.test(lang) && navigator.language === "en-US")));
    const date = (c) => readDate(c, monthFirst);
    if (enough(date)) return { type: "date", read: date, note: guess ? (monthFirst ? "month/day/year" : "day/month/year") : "" };

    const commaDecimal = full.some((c) => /\d\.\d{3},\d/.test(c)) || (full.some((c) => /\d,\d{1,2}(\D|$)/.test(bare(c))) && !full.some((c) => /\d,\d{3}(\D|$)|\d\.\d/.test(bare(c))));
    const number = (c) => readNumber(c, commaDecimal);
    if (enough(number)) return { type: "number", read: number };

    const distinct = new Set(full.map(bare));
    return { type: distinct.size <= 12 && distinct.size <= full.length * 0.7 ? "choice" : "text", read: () => null, choices: [...distinct] };
  }

  // ---------- Finding a table ----------

  const TOTAL = /^(grand |sub)?total\b|^sum\b|^סה["\u05f4']{0,2}כ/i;

  // rows: [{ cells: [text], source }]. header: number of heading rows, or null when it has to be guessed.
  function shape(rows, header, extra = {}) {
    const width = Math.max(...rows.map((r) => r.cells.length));
    rows.forEach((r) => { while (r.cells.length < width) r.cells.push(""); });
    let guessed = false;
    if (header == null) {
      guessed = true;
      const [first, ...body] = rows;
      const signs = first.cells.map((c, i) => {
        const t = typeOf(body.map((r) => r.cells[i]));
        return t.type === "number" || t.type === "date" ? (isBlank(c) || t.read(c) ? -1 : 1) : 0;
      });
      const sum = signs.reduce((a, b) => a + b, 0);
      header = sum > 0 || (sum === 0 && new Set(first.cells).size === width) ? 1 : 0;
    }
    return { rows, header, guessed, width, ...extra };
  }

  // Splits into column names, rows to play with, and total rows that stay at the bottom.
  function split({ rows, header, width, feet = 0 }) {
    const heads = rows.slice(0, header);
    const columns = Array.from({ length: width }, (_, i) => [...new Set(heads.map((r) => r.cells[i]).filter(Boolean))].join(" / ") || (header ? "" : `Column ${i + 1}`));
    const body = rows.slice(header, rows.length - feet), pinned = feet ? rows.slice(rows.length - feet) : [];
    while (body.length > 2 && body[body.length - 1].cells.slice(0, 2).some((c) => TOTAL.test(c))) pinned.unshift(body.pop());
    return { columns, body, pinned };
  }

  const cellText = (c) => tidy(c.innerText) || tidy([...c.querySelectorAll("img[alt],[aria-label]")].map((e) => e.alt || e.getAttribute("aria-label")).join(" "));

  function fromElement(table) {
    const aria = table.tagName !== "TABLE";
    const trs = (aria ? [...table.querySelectorAll("[role=row]")] : [...table.rows]).filter((r) => r.getClientRects().length);
    const grid = [], carry = [];
    let header = 0, open = true, feet = 0, section = "", sections = false, title = "";
    for (const tr of trs) {
      const cells = (aria ? [...tr.querySelectorAll("[role=cell],[role=gridcell],[role=columnheader],[role=rowheader]")] : [...tr.cells])
        .filter((c) => getComputedStyle(c).display !== "none");
      if (!cells.length) continue;
      const row = [];
      let col = 0;
      const drop = () => { while (carry[col]?.left > 0) { row[col] = carry[col].text; carry[col].left--; col++; } };
      for (const c of cells) {
        drop();
        const text = cellText(c), down = c.rowSpan > 1 ? c.rowSpan - 1 : 0;
        for (let k = 0; k < Math.min(c.colSpan || +c.getAttribute("aria-colspan") || 1, 100); k++, col++) {
          row[col] = text;
          if (down) carry[col] = { text, left: down };
        }
      }
      drop();
      const isHead = tr.parentElement.tagName === "THEAD" || cells.every((c) => c.tagName === "TH" || c.getAttribute("role") === "columnheader");
      // One cell across the whole table names the rows under it.
      if (cells.length === 1 && row.length > 1 && !(isHead && open)) {
        if (grid.length) { section = row[0]; sections = true; } else title = row[0];
        continue;
      }
      if (isHead && open) header++; else open = false;
      if (isHead && !open) continue;                       // a heading repeated further down
      if (tr.parentElement.tagName === "TFOOT") feet++;
      grid.push({ cells: Array.from(row, (t) => t ?? ""), source: tr, section });
    }
    if (sections && grid.some((r) => r.section)) grid.forEach((r, i) => r.cells.unshift(i < header ? "Section" : r.section));
    // Columns that are empty, or that only repeat the one before (from cells that span several), say nothing.
    const wide = Math.max(0, ...grid.map((r) => r.cells.length)), body = grid.slice(header);
    const keep = Array.from({ length: wide }, (_, i) => body.some((r) => r.cells[i]) && !(i && body.every((r) => (r.cells[i] ?? "") === (r.cells[i - 1] ?? "")) && (!header || grid[0].cells[i] === grid[0].cells[i - 1])));
    grid.forEach((r) => { r.cells = Array.from({ length: wide }, (_, i) => r.cells[i] ?? "").filter((_, i) => keep[i]); });
    if (grid.length - header < 2 || Math.max(0, ...grid.map((r) => r.cells.length)) < 2) return null;
    return shape(grid, header || null, { feet, element: table, title: tidy(table.caption?.innerText || table.getAttribute("aria-label")) || title });
  }

  // Lines of text that only look like a table. lines: [{ text, source }]
  function fromLines(all) {
    const lines = all.map((l) => ({ ...l, text: l.text.replace(BIDI, "").replace(/[\u2502\u2503\u2551]/g, "|") })).filter((l) => l.text.trim());
    if (lines.length < 3) return null;
    const isRule = (t) => /^[\s|:+=\-\u2500-\u257f]+$/.test(t) && /[-=\u2500-\u257f]{2}/.test(t);
    const rules = lines.map((l, i) => (isRule(l.text) ? i : -1)).filter((i) => i >= 0);
    const content = lines.filter((l) => !isRule(l.text));
    if (content.length < 3) return null;

    const ways = [
      (t) => (t.includes("\t") ? t.split("\t") : null),
      (t) => (t.includes("|") ? t.trim().replace(/^\||\|$/g, "").split("|") : null),
      (t) => { const p = t.trim().split(/ {2,}/); return p.length > 1 ? p : null; },
      (t) => (/;/.test(t) && t.split(";").length > 2 ? t.split(";") : null),
      (t) => (/,/.test(t) && !/, /.test(t) && t.split(",").length > 2 ? t.split(",") : null),
    ];
    const table = (rows) => {
      const first = rules.find((i) => i > 0 && lines[i - 1] === rows[0].line);
      return shape(rows.map((r) => ({ cells: r.cells.map(tidy), source: r.line.source })), first != null ? 1 : null);
    };
    for (const way of ways) {
      const parts = content.map((line) => ({ line, cells: way(line.text) }));
      let best = [], run = [];
      for (const p of parts) {
        run = p.cells && run.length && run[0].cells.length === p.cells.length ? [...run, p] : p.cells ? [p] : [];
        if (run.length > best.length) best = run;
      }
      if (best.length >= 3 && best.length >= content.length * 0.8) return table(best);
    }

    // Aligned columns with empty cells: look for gaps that run down through every line.
    const width = Math.max(...content.map((l) => l.text.length));
    if (content.some((l) => / {2,}\S/.test(l.text.trim())) && width < 400) {
      const gap = Array.from({ length: width }, (_, i) => content.every((l) => (l.text[i] ?? " ") === " "));
      const cuts = [];
      for (let i = 0; i < width; i++) if (!gap[i] && (i === 0 || gap[i - 1])) cuts.push(i);
      const starts = cuts.filter((c, i) => i === 0 || (gap[c - 1] && gap[c - 2]));
      if (starts.length > 1) return table(content.map((line) => ({ line, cells: starts.map((c, i) => line.text.slice(i ? c : 0, starts[i + 1])) })));
    }

    // "Name: Ferry / Time: 25 min / Name: Bus / ..." The first label starts each new row.
    const pairs = content.map((l) => ({ line: l, m: l.text.trim().match(/^[-\u2022*]?\s*([^:]{1,40}):\s+(.+)$/) })).filter((p) => p.m);
    if (pairs.length >= 4 && pairs.length >= content.length * 0.8) {
      const names = [...new Set(pairs.map((p) => tidy(p.m[1])))], records = [];
      for (const { line, m } of pairs) {
        if (tidy(m[1]) === names[0] || !records.length) records.push({ cells: names.map(() => ""), source: line.source });
        records[records.length - 1].cells[names.indexOf(tidy(m[1]))] = tidy(m[2]);
      }
      if (records.length > 1 && names.length > 1 && names.length <= 15) return shape([{ cells: names, source: null }, ...records], 1);
    }
    return null;
  }

  function touching(range) {
    const c = range.commonAncestorContainer, el = c.nodeType === 1 ? c : c.parentElement;
    const inside = el.closest("table,[role=table],[role=grid]");
    const all = [...(inside ? [inside] : []), ...[...el.querySelectorAll("table,[role=table],[role=grid]")].filter((t) => range.intersectsNode(t))];
    // A table that holds other tables is page layout, not data.
    return all.filter((t) => !t.querySelector("table")).map(fromElement).filter(Boolean).sort((a, b) => b.rows.length - a.rows.length);
  }

  // ---------- The interactive table ----------

  const { el, svg, button } = globalThis.__textFocusUI;
  const CSS = `
    .tools { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; padding: 0 16px 10px; }
    .tools > button { padding: 0 10px; } .tools > button:first-of-type { margin-inline-start: -4px; }
    .find { flex: 1 1 100%; position: relative; }
    .find svg { position: absolute; inset-inline-start: 10px; top: 50%; margin-top: -9px; color: var(--soft); pointer-events: none; }
    input:is([type=search], [type=text]), select { font: 14px system-ui, -apple-system, "Segoe UI", sans-serif; color: var(--ink); background: var(--bg); border: 1px solid var(--field); border-radius: 8px; padding: 6px 10px; min-height: 36px; width: 100%; min-width: 0; }
    .find input[type=search] { padding-inline-start: 36px; }
    input::placeholder { color: var(--soft); opacity: 1; }
    .tools select { width: auto; }
    input[aria-invalid=true] { border-color: var(--bad); outline-color: var(--bad); }
    @media (pointer: coarse) { input:is([type=search], [type=text]), select { font-size: 16px; min-height: 44px; } }
    .tools button svg { color: var(--soft); }
    button[aria-pressed=true], button[aria-pressed=true]:hover { background: var(--tint); }
    button[aria-pressed=true] svg { color: var(--main); }
    .status button { color: var(--main); }
    @media (max-width: 480px) { .tools > button svg { display: none; } .tools select { max-width: 116px; } }
    .badge { background: var(--main); color: var(--on-main); border-radius: 9px; font-size: 12px; min-width: 18px; line-height: 18px; text-align: center; padding: 0 5px; }
    .cols { display: flex; flex-wrap: wrap; gap: 2px 16px; margin: 0 16px 10px; padding: 6px 12px; background: var(--raised); border-radius: 8px; }
    .cols label { display: flex; gap: 8px; align-items: center; min-height: 34px; font-size: 14px; cursor: pointer; }
    .cols input { accent-color: var(--main); width: 17px; height: 17px; margin: 0; }
    .wide { overflow: auto; flex: 1; min-height: 0; border-top: 1px solid var(--line); overscroll-behavior: contain; }
    table { border-collapse: separate; border-spacing: 0; width: max-content; min-width: 100%; font-size: 14px; line-height: 1.4; }
    th, td { text-align: start; vertical-align: top; padding: 9px 12px; border-bottom: 1px solid var(--line); background: var(--bg); min-width: 76px; max-width: 280px; }
    :is(th, td):first-child { position: sticky; inset-inline-start: 0; z-index: 1; padding-inline-start: 16px; max-width: 42vw; font-weight: 600; }
    td { font-variant-numeric: tabular-nums; }
    td.n { text-align: end; } td:is(.n, .d) { white-space: nowrap; }
    th.n button { flex-direction: row-reverse; }
    th.n { text-align: end; }
    thead { position: sticky; top: 0; z-index: 2; }
    thead th { padding-block: 4px; background: var(--raised); white-space: nowrap; }
    th button { padding: 0 6px; margin-inline: -6px; min-height: 32px; font-size: 13px; color: var(--soft); gap: 3px; }
    th button:hover { background: var(--line); color: var(--ink); }
    th button svg { width: 14px; height: 14px; opacity: .55; }
    th[aria-sort] button { color: var(--main); } th[aria-sort] button svg { opacity: 1; stroke-width: 2.4; }
    .filters th { padding-block: 0 8px; min-width: 118px; font-weight: 400; white-space: normal; }
    .filters :is(input[type], select) { display: block; width: 0; min-width: 100%; }
    .filters input + input { margin-top: 4px; }
    tbody tr:hover > td { background: var(--raised); }
    tr.row { cursor: pointer; }
    tr.row.on > td { background: var(--tint); }
    tr.row:focus-visible { outline-offset: -2px; }
    tfoot { position: sticky; bottom: 0; z-index: 2; }
    tfoot td { background: var(--raised); font-weight: 600; border-bottom: 0; }
    td.none { text-align: center; color: var(--soft); font-weight: 400; padding: 32px 16px; position: static; max-width: none; }
    .status { display: flex; justify-content: space-between; align-items: center; gap: 12px; min-height: 45px; padding: 4px 8px 4px 16px; border-top: 1px solid var(--line); color: var(--soft); font-size: 13px; line-height: 1.4; }
  `;

  // options: lang, hint (a line under the table), decorate(tr, row) to add behavior to each row
  function interactive(found, options = {}) {
    let { columns, body, pinned } = split(found);
    const lang = options.lang || "", collator = new Intl.Collator(lang || undefined, { numeric: true, sensitivity: "base" });
    let types, sort, filters, hidden, summary, limit, query;
    const box = el("div", { className: "table" });

    const value = (row, i) => (isBlank(row.cells[i]) ? null : types[i].read(row.cells[i])?.value ?? null);

    function start() {
      types = columns.map((_, i) => typeOf(body.map((r) => r.cells[i]), lang));
      sort = null; filters = {}; hidden = new Set(); summary = ""; limit = 300; query = "";
      build();
    }

    function shown() {
      const q = tidy(query).toLocaleLowerCase();
      const rows = body.filter((r) => (!q || r.cells.some((c) => c.toLocaleLowerCase().includes(q))) && columns.every((_, i) => {
        const f = filters[i];
        if (!f) return true;
        if (types[i].type === "choice") return !f.is || bare(r.cells[i]) === f.is;
        if (types[i].type === "text") return !f.has || r.cells[i].toLocaleLowerCase().includes(f.has.toLocaleLowerCase());
        const v = value(r, i);
        return (f.from == null || (v != null && v >= f.from)) && (f.to == null || (v != null && v <= f.to));
      }));
      if (!sort) return rows;
      const { col, down } = sort, ranked = types[col].type === "number" || types[col].type === "date";
      // Empty cells, and cells that are not a value like the others, stay at the end either way.
      const key = (r) => (ranked ? value(r, col) : isBlank(r.cells[col]) ? null : r.cells[col]);
      return rows.map((r) => [key(r), r]).sort(([a], [b]) => {
        if (a == null || b == null) return (a == null) - (b == null);
        return (ranked ? a - b : collator.compare(a, b)) * (down ? -1 : 1);
      }).map(([, r]) => r);
    }

    function build() {
      const search = el("input", { type: "search", dir: "auto", placeholder: "Search the table", value: query, oninput: () => { query = search.value; fill(); } });
      search.setAttribute("aria-label", "Search the table");
      const count = el("output"), table = el("table"), tbody = el("tbody"), tfoot = el("tfoot");
      const names = columns.map((c, i) => c || `Column ${i + 1}`);

      const headRow = el("tr"), filterRow = el("tr", { className: "filters", hidden: true });
      columns.forEach((_, i) => {
        const b = button("sort", "", () => {
          sort = sort?.col !== i ? { col: i, down: false } : sort.down ? null : { col: i, down: true };
          fill();
        }, { title: "Sort" });
        headRow.append(el("th", { className: types[i].type === "number" ? "n" : "" }, b));
        filterRow.append(el("th", {}, ...filterFor(i, names[i])));
      });
      table.append(el("thead", {}, headRow, filterRow), tbody, tfoot);

      const badge = el("span", { className: "badge", hidden: true });
      const filterButton = button("filter", "Filter", () => { filterRow.hidden = !filterRow.hidden; filterButton.setAttribute("aria-pressed", !filterRow.hidden); });
      filterButton.append(badge);
      filterButton.setAttribute("aria-pressed", "false");
      const cols = el("div", { className: "cols", hidden: true }, ...names.map((n, i) => el("label", {}, el("input", { type: "checkbox", checked: true, onchange: (e) => {
        if (e.target.checked) hidden.delete(i); else hidden.add(i);
        fill();
      } }), n)));
      const colButton = button("columns", "Columns", () => { cols.hidden = !cols.hidden; colButton.setAttribute("aria-pressed", !cols.hidden); });
      colButton.setAttribute("aria-pressed", "false");
      const copy = button("copy", "Copy", async () => {
        const keep = columns.map((_, i) => i).filter((i) => !hidden.has(i));
        const text = [names, ...shown().map((r) => r.cells)].map((r) => keep.map((i) => r[i]).join("\t")).join("\n");
        const say = (icon, label) => { copy.innerHTML = svg(icon); copy.append(label); };
        await navigator.clipboard.writeText(text).then(() => say("done", "Copied"), () => say("close", "Could not copy"));
        setTimeout(() => say("copy", "Copy"), 1500);
      }, { title: "Copy what is shown, to paste into a spreadsheet" });
      const find = el("div", { className: "find" }, search);
      find.insertAdjacentHTML("afterbegin", svg("search"));
      const tools = el("div", { className: "tools" }, find, filterButton, colButton);
      if (types.some((t) => t.type === "number" && t.read !== clockTime)) {
        const pick = el("select", { onchange: () => { summary = pick.value; fill(); } }, ...[["", "Summary"], ["sum", "Total"], ["avg", "Average"], ["min", "Lowest"], ["max", "Highest"]].map(([value, textContent]) => el("option", { value, textContent })));
        pick.setAttribute("aria-label", "Summary of number columns");
        tools.append(pick);
      }
      const reset = button("", "Reset", start, { title: "Undo all sorting, filters and hidden columns" });
      tools.append(copy);
      if (found.guessed) {
        tools.append(button("", found.header ? "First row is data" : "First row is headings", () => {
          found = { ...found, header: found.header ? 0 : 1 };
          ({ columns, body, pinned } = split(found));
          start();
        }));
      }
      tools.dir = "ltr";
      box.replaceChildren(tools, cols, el("div", { className: "wide" }, table), el("div", { className: "status", dir: "ltr" }, el("div", {}, count, options.hint ? ` ${options.hint}` : null), reset));

      const kind = (i) => ({ number: "n", date: "d" })[types[i].type] || "";
      const line = (row, cls) => {
        const tr = el("tr", { className: cls || "" }, ...row.cells.map((c, i) => el("td", { textContent: c, className: kind(i), hidden: hidden.has(i) })));
        options.decorate?.(tr, row);
        return tr;
      };

      function fill() {
        const rows = shown();
        [...headRow.cells].forEach((th, i) => {
          th.hidden = filterRow.cells[i].hidden = hidden.has(i);
          const on = sort?.col === i;
          th.firstChild.innerHTML = svg(on ? (sort.down ? "down" : "up") : "sort");
          th.firstChild.prepend(names[i]);
          if (on) th.setAttribute("aria-sort", sort.down ? "descending" : "ascending"); else th.removeAttribute("aria-sort");
        });
        tbody.replaceChildren(...rows.slice(0, limit).map((r) => line(r)));
        const active = Object.values(filters).filter((f) => Object.values(f).some((v) => v != null && v !== "")).length;
        badge.hidden = !active; badge.textContent = active;
        reset.hidden = !(active || sort || hidden.size || summary || query);
        if (!rows.length) tbody.append(el("tr", {}, el("td", { className: "none", colSpan: columns.length, textContent: "No rows match. Change the search or the filters." })));
        if (rows.length > limit) tbody.append(el("tr", {}, el("td", { colSpan: columns.length }, button("", `Show all ${rows.length} rows`, () => { limit = Infinity; fill(); }))));
        tfoot.replaceChildren(...pinned.map((r) => line(r)), ...(summary ? [total(rows)] : []));
        const notes = types.map((t, i) => (t.note ? `${names[i]} read as ${t.note}` : "")).filter(Boolean);
        count.textContent = [rows.length === body.length ? `${rows.length} rows` : `${rows.length} of ${body.length} rows`, ...notes].join(". ") + ".";
      }

      function total(rows) {
        const label = { sum: "Total", avg: "Average", min: "Lowest", max: "Highest" }[summary];
        const cells = columns.map((_, i) => {
          if (types[i].type !== "number" || types[i].read === clockTime) return "";
          const values = rows.map((r) => value(r, i)).filter((v) => v != null);
          if (!values.length) return "";
          if (summary === "min" || summary === "max") {
            const v = Math[summary](...values);
            return rows.find((r) => value(r, i) === v).cells[i];
          }
          const sum = values.reduce((a, b) => a + b, 0);
          return write(summary === "sum" ? sum : sum / values.length, rows.map((r) => r.cells[i]).find((c) => !isBlank(c) && types[i].read(c)), types[i]);
        });
        const free = cells.findIndex((c, i) => !c && !hidden.has(i));
        if (free >= 0) cells[free] = label;
        return el("tr", {}, ...cells.map((c, i) => el("td", { className: types[i].type === "number" ? "n" : "", textContent: c && i !== free && free < 0 ? `${label}: ${c}` : c, hidden: hidden.has(i) })));
      }
      box.refill = fill;
      fill();
    }

    // Writes a computed number the way the column writes its own, such as "$12.50" or "1.4 km".
    function write(v, sample, type) {
      const m = bare(sample).match(new RegExp(`^(\\D*?)(${NUM})(.*)$`));
      const one = type.read(sample).value, shownAs = m && type.read(m[1] + "1" + m[3])?.value;
      const simple = m && !/\d/.test(m[3]) && shownAs;
      const n = (simple ? v / Math.abs(shownAs) : v).toLocaleString(lang || undefined, { maximumFractionDigits: 2 });
      return simple && Number.isFinite(one) ? m[1].replace(/[-\u2212(]/g, "") + n + m[3].replace(")", "") : n;
    }

    function filterFor(i, name) {
      const t = types[i], set = (k, v) => { (filters[i] ??= {})[k] = v; box.refill(); };
      if (t.type === "choice") {
        const s = el("select", { onchange: () => set("is", s.value) }, el("option", { value: "", textContent: "All" }), ...[...t.choices].sort(collator.compare).map((c) => el("option", { value: c, textContent: c })));
        s.setAttribute("aria-label", `Filter ${name}`);
        return [s];
      }
      const input = (label, use) => {
        const e = el("input", { type: "text", placeholder: label, oninput: () => use(e) });
        e.setAttribute("aria-label", `${name}: ${label}`);
        return e;
      };
      if (t.type === "text") return [input("Contains", (e) => set("has", tidy(e.value)))];
      // "2" in a column of kilometres means 2 km, when every cell uses the same unit.
      const tails = new Set(body.map((r) => bare(r.cells[i])).filter((c) => !isBlank(c)).map((c) => c.replace(new RegExp(NUM, "g"), "#")));
      const tail = tails.size === 1 ? [...tails][0] : "#";
      const parse = (s) => (s ? (/^[\d.,\s-]+$/.test(s) && t.type === "number" && tail.split("#").length === 2 ? t.read(tail.replace("#", s)) : null) ?? t.read(s) ?? (t.type === "date" && /^\d{4}$/.test(s) ? { value: Date.UTC(+s, 0, 1) } : null) : null);
      return ["From", "To"].map((label) => input(label, (e) => {
        const s = tidy(e.value), v = parse(s);
        e.setAttribute("aria-invalid", !!s && !v);
        let edge = v ? v.value : null;
        if (v && label === "To" && t.type === "date" && /^\d{4}$/.test(s)) edge = Date.UTC(+s, 11, 31);
        set(label.toLowerCase(), edge);
      }));
    }

    start();
    return box;
  }

  globalThis.__textFocusTables = { touching, fromLines, interactive, shape, split, typeOf, readNumber, readDate, CSS };
})();
