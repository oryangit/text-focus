// What is this? Looks up a marked name, term or place in Wikipedia and Wikidata.
// Only the marked text goes to them. The words around it are compared here, to tell people and meanings apart.

export const isHebrew = (s) => /[\u05d0-\u05ea]/.test(s);
const tidy = (s) => String(s ?? "").replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").replace(/\s+/g, " ").trim();
const plain = (s) => tidy(s).toLowerCase().replace(/[\u05f3\u2018\u2019]/g, "'").replace(/[\u05f4\u201c\u201d]/g, '"').replace(/[\u05be\u2010-\u2014]/g, "-").normalize("NFD").replace(/[\u0300-\u036f\u0591-\u05bd\u05bf-\u05c7]/g, "");
const clean = (s) => tidy(s).replace(/^[\s"'“”„«»()[\],.;:!?-]+|[\s"“”„«»()[\],.;:!?-]+$/g, "").replace(/['’]s$/, "");
const base = (title) => plain(title.replace(/\s*\([^)]*\)$/, ""));

export function wikiLanguage(text, pageLang = "") {
  if (isHebrew(text)) return "he";
  if (/[\u0600-\u06ff]/.test(text)) return "ar";
  if (/[\u0400-\u04ff]/.test(text)) return /^uk/i.test(pageLang) ? "uk" : "ru";
  const lang = pageLang.slice(0, 2).toLowerCase();
  return ["fr", "de", "es", "it", "pt", "nl", "pl", "sv"].includes(lang) ? lang : "en";
}

// ---------- The services ----------

export function services(fetchJson) {
  const wiki = (lang, params) => fetchJson(`https://${lang}.wikipedia.org/w/api.php?${new URLSearchParams({
    action: "query", format: "json", formatversion: 2, origin: "*", redirects: 1,
    prop: "extracts|pageimages|description|pageprops", exintro: 1, explaintext: 1, exsentences: 5, exlimit: "max",
    piprop: "thumbnail|name", pithumbsize: 320, ppprop: "wikibase_item|disambiguation", ...params })}`);
  const data = (params) => fetchJson(`https://www.wikidata.org/w/api.php?${new URLSearchParams({ action: "wbgetentities", format: "json", formatversion: 2, origin: "*", ...params })}`);
  return {
    // Each page says which of the names led to it, because a name can redirect to another title.
    titles: async (lang, titles) => {
      const q = (await wiki(lang, { titles: titles.join("|") })).query || {};
      const step = (list, t) => list?.find((x) => x.from === t)?.to || t;
      const goal = (t) => { t = step(q.normalized, t); for (let i = 0; i < 3; i++) t = step(q.redirects, t); return t; };
      return (q.pages || []).filter((p) => !p.missing && !p.invalid).map((p) => ({ ...p, asked: titles.filter((t) => goal(t) === p.title) }));
    },
    search: async (lang, text) => ((await wiki(lang, { generator: "search", gsrsearch: text, gsrlimit: 8 })).query?.pages || []).sort((a, b) => a.index - b.index),
    claims: async (id) => (await data({ ids: id, props: "claims" })).entities?.[id]?.claims || {},
    labels: async (ids, lang) => {
      const got = (await data({ ids: ids.join("|"), props: "labels", languages: `${lang}|en` })).entities || {};
      return Object.fromEntries(Object.entries(got).map(([id, e]) => [id, e.labels?.[lang]?.value || e.labels?.en?.value]));
    },
  };
}

// ---------- Telling meanings apart ----------

const COMMON = new Set(("about after again also among another because been before being between both came come could does during each even ever every first found from good great have having here himself herself however into just know known last later like long made make many more most much must name named near never next number often once only other over people person part place right said same second should since some still such take than that their them then there these they thing this those three through time under until upon used very want well went were what when where which while whose will with within without word work world would year years your american born british english former famous known british city country states united " +
  "את אבל אחד אחת אחר אחרי איך אין אל אם אני אנשים אשר בין גם דרך הוא היא היה היו הייתה הם הן זה זאת זו יותר יש כאשר כי כל כמו כן לא להיות לפני מאוד מה מי מן מקום משם נגד עד עוד על עם פי פעם ראשון ראשונה שהוא שהיא שלו שלה שלהם של שם שנה שנים תחת").split(" "));

function words(text) {
  const out = new Map();
  for (const w of plain(text).match(/[\p{L}\d'"]{3,}/gu) || []) {
    if (COMMON.has(w) || (/^[a-z'"]+$/.test(w) && w.length < 4)) continue;
    if (isHebrew(w)) {
      const stem = (x) => x.replace(/(יים|ים|ות|ית)$/, "");
      const forms = [w, w.replace(/^[והבלמכש]/, ""), w.replace(/^[וש]?[הבלמכש]/, "")].filter((f) => f.length > 2 && !COMMON.has(f)).map(stem).filter((f) => f.length > 2);
      forms.forEach((f) => out.set(f, w));
    } else out.set(w.replace(/['"].*$/, "").replace(/(ing|ers|er|ed|es|s)$/, "").slice(0, 8), w);
  }
  return out;
}

// The words that the marked text's surroundings share with what a page says.
function shared(around, text, page) {
  const own = words(text), here = words(around), there = words(`${page.title} ${page.description || ""} ${page.extract || ""}`);
  return [...new Set([...here].filter(([k]) => k.length > 2 && there.has(k) && !own.has(k)).map(([, w]) => w))];
}

const isList = (p) => p.pageprops?.disambiguation !== undefined;
const option = (p) => ({ title: p.title, description: p.description || tidy(p.extract).slice(0, 110) });

// near is the paragraph of the marked text, around is a wider stretch. The paragraph has the first say.
export async function lookup(api, { text, near = "", around = near, pageLang = "" }) {
  const name = clean(text), lang = wikiLanguage(name, pageLang);

  const variants = [name];
  // "בישראל" is "in Israel": try again without the letter in front.
  if (lang === "he" && /^[בלהמכשו][\u05d0-\u05ea]{3,}/.test(name)) variants.push(name.slice(1));
  const [direct, found] = await Promise.all([
    api.titles(lang, [...variants, `${name} (${lang === "he" ? "פירושונים" : "disambiguation"})`]),
    api.search(lang, name),
  ]);
  const wanted = variants.map(plain), reached = (v) => direct.find((p) => !isList(p) && p.asked.includes(v));
  const listed = direct.some(isList) || found.some((p) => isList(p) && wanted.includes(base(p.title)));
  // The page that the name itself leads to. The shorter Hebrew form counts only when the full one leads nowhere.
  const main = reached(variants[0]) || (direct.some((p) => p.asked.includes(variants[0])) ? null : variants[1] && reached(variants[1])) || null;
  const pages = found.filter((p) => !isList(p) && p.pageid !== main?.pageid);
  const named = pages.filter((p) => wanted.includes(base(p.title)));
  const tokens = plain(name).split(/[\s-]+/);
  let related = pages.filter((p) => !named.includes(p) && tokens.every((t) => plain(p.title).includes(t)));
  if (listed && named.length + related.length < 2) related = pages.filter((p) => !named.includes(p));
  const options = [main, ...named, ...related].filter(Boolean).slice(0, 6);
  const reply = (state, more = {}) => ({ state, name, lang, options: options.map(option), ...more });
  const several = "This can mean several things, and the text around it doesn't settle which.";

  if (!options.length) return reply("none");
  const best = (words) => {
    const [a, b] = options.map((p) => ({ p, why: shared(words, name, p) })).sort((a, b) => b.why.length - a.why.length);
    return a.why.length >= 2 && a.why.length >= 2 * (b?.why.length || 0) ? a : null;
  };
  const clear = best(near) || best(around);

  if (!main || (clear && clear.p !== main)) {
    // Without a page of exactly this name, a page that merely contains it is an offer, never an answer.
    if (!main && !listed && !named.length) return reply("choose", { why: "No page has exactly this name. These come closest." });
    if (!clear) return reply("choose", { why: several });
    return reply("card", { card: await describe(api, lang, clear.p), note: `Chosen among several meanings because the text also mentions: ${clear.why.slice(0, 4).join(", ")}.` });
  }

  const card = await describe(api, lang, main), why = shared(around, name, main);
  // Many people share a name with someone famous. Without signs that it is them, do not show a face.
  // The person has to fit the paragraph itself: someone else of that name may appear elsewhere on the page.
  if (card.kind === "person" && shared(near.length > 80 ? near : around, name, main).length < 2) return reply("choose", { why: "There is a well-known person with this name, but the text doesn't show clearly that it is them." });
  if (card.kind === "unknown" && !why.length) return reply("choose", { why: "This page has the same name, but nothing in the text shows that it is the one meant." });
  const ordinary = /^[a-z]/.test(name) && card.kind === "term";
  if ((listed || named.length) && !why.length && card.kind !== "country" && !ordinary) return reply("choose", { why: several });
  return reply("card", { card });
}

export async function openTitle(api, { title, lang }) {
  const [p] = await api.titles(lang, [title]);
  if (!p) return { state: "none", name: title, lang, options: [] };
  return { state: "card", name: title, lang, options: [], card: await describe(api, lang, p) };
}

// ---------- Facts ----------

const NAMES = {
  he: { P569: "נולד/ה", P570: "נפטר/ה", P27: "אזרחות", P36: "בירה", P1082: "אוכלוסייה", P37: "שפה רשמית", P38: "מטבע", P30: "יבשת", P571: "הוקם", P159: "מטה", P17: "מדינה" },
  en: { P569: "Born", P570: "Died", P27: "Citizenship", P36: "Capital", P1082: "Population", P37: "Official language", P38: "Currency", P30: "Continent", P571: "Founded", P159: "Headquarters", P17: "Country" },
};
// Not the occupation: Wikidata lists odd ones for some people, and the article says it better.
const SHOW = { person: ["P569", "P570", "P27"], country: ["P36", "P1082", "P37", "P38", "P30"], organization: ["P571", "P159", "P17"], place: ["P17", "P1082"] };

function values(claims, prop) {
  const all = (claims[prop] || []).filter((c) => c.rank !== "deprecated" && c.mainsnak?.snaktype === "value" && !c.qualifiers?.P582);
  const best = all.filter((c) => c.rank === "preferred");
  return (best.length ? best : all).map((c) => ({ value: c.mainsnak.datavalue.value, at: c.qualifiers?.P585?.[0]?.datavalue?.value?.time }));
}

function writeDate({ time, precision }, lang) {
  const m = String(time).match(/^([+-])0*(\d+)-(\d\d)-(\d\d)/);
  if (!m || precision < 9) return "";
  if (m[1] === "-") return lang === "he" ? `${m[2]} לפנה"ס` : `${m[2]} BC`;
  const d = new Date(Date.UTC(2000, 0, 1));
  d.setUTCFullYear(+m[2], Math.max(0, m[3] - 1), Math.max(1, +m[4]));
  return new Intl.DateTimeFormat(lang, { timeZone: "UTC", year: "numeric", ...(precision > 9 && { month: "long" }), ...(precision > 10 && { day: "numeric" }) }).format(d);
}

async function describe(api, lang, page) {
  const text = tidy(page.extract), cut = text.length > 330 ? text.slice(0, text.slice(0, 330).lastIndexOf(". ") + 1 || text.indexOf(". ") + 1 || 330) : text;
  const card = {
    kind: "unknown", title: page.title, lang, description: page.description || "", brief: cut, extract: text.slice(0, 1500), facts: [],
    url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, "_"))}`,
    image: page.thumbnail ? { url: page.thumbnail.source, credit: page.pageimage ? `https://${lang}.wikipedia.org/wiki/File:${encodeURIComponent(page.pageimage)}` : "" } : null,
  };
  const id = page.pageprops?.wikibase_item;
  if (!id) return card;
  try {
    const claims = await api.claims(id), types = values(claims, "P31").map((v) => v.value.id), at = values(claims, "P625")[0]?.value;
    card.kind = types.includes("Q5") ? "person" : types.some((t) => ["Q6256", "Q3624078"].includes(t)) ? "country" : at ? "place" : claims.P159 || claims.P1128 || claims.P452 ? "organization" : "term";
    const rows = (SHOW[card.kind] || []).map((p) => [p, p === "P1082" ? values(claims, p).sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 1) : values(claims, p).slice(0, 3)]).filter(([, v]) => v.length);
    const ids = [...new Set(rows.flatMap(([, v]) => v.map((x) => x.value.id)).filter(Boolean))];
    const labels = ids.length ? await api.labels(ids, lang) : {};
    const names = NAMES[lang] || NAMES.en;
    card.facts = rows.map(([p, v]) => [names[p], v.map(({ value, at: when }) => {
      if (value.id) return labels[value.id];
      if (value.time) return writeDate(value, lang);
      if (value.amount) return Number(value.amount).toLocaleString(lang) + (when ? ` (${when.slice(1, 5)})` : "");
      return "";
    }).filter(Boolean).join(", ")]).filter(([, v]) => v);
  } catch (err) {
    // The article is still worth showing without the facts. Its kind stays unknown, which keeps the name check strict.
    console.warn("Text Focus: no facts for", id, err);
  }
  return card;
}
