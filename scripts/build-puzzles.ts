// Reads scripts/pairs.txt, finds a real short route for each pair and writes src/puzzles.json.
// Pairs already in puzzles.json are kept as they are, so adding new ones is quick.
//
// Wikipedia limits how many requests a client may send, so this asks few, large questions, one at a
// time, and waits when told to. Every hop is confirmed in the article's wikitext, ignoring footnotes
// and navigation boxes, which the game removes. Links made by templates can be missed, so the result
// is the "best known" route rather than a proven shortest one.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const OUT = new URL('../src/puzzles.json', import.meta.url);
const PAIRS = new URL('./pairs.txt', import.meta.url);
type Puzzle = { start: string; target: string; route: string[] };

async function api(params: Record<string, string>): Promise<any> {
  const body = new URLSearchParams({ format: 'json', formatversion: '2', maxlag: '5', ...params });
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await fetch('https://en.wikipedia.org/w/api.php', {
      method: 'POST', body, headers: { 'User-Agent': 'daily-link-game-puzzle-builder/0.1' },
    });
    let wait = 2 ** attempt;
    if (res.ok) {
      const data: any = await res.json();
      if (!data.error) return data;
      if (data.error.code !== 'maxlag') throw new Error(data.error.info);
    } else {
      wait = Number(res.headers.get('retry-after')) || wait;
    }
    await new Promise((r) => setTimeout(r, wait * 1000));
  }
  throw new Error('Wikipedia API keeps refusing requests');
}

async function* pages(params: Record<string, string>): AsyncGenerator<any> {
  let cont: Record<string, string> = {};
  for (;;) {
    const data = await api({ action: 'query', ...params, ...cont });
    yield data.query;
    if (!data.continue) return;
    cont = data.continue;
  }
}

const chunk = <T>(list: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

const upper = (t: string) => t[0].toUpperCase() + t.slice(1);

/** Links written in the article body, by article. */
const texts = new Map<string, Set<string>>();
async function loadTexts(titles: string[]) {
  for (const part of chunk(titles.filter((t) => !texts.has(t)), 50))
    for await (const q of pages({ titles: part.join('|'), prop: 'revisions', rvprop: 'content', rvslots: 'main' }))
      for (const p of q.pages) {
        const text: string | undefined = p.revisions?.[0]?.slots?.main?.content;
        if (text === undefined) continue;
        const visible = text
          .replace(/<!--[\s\S]*?-->/g, '')
          .replace(/<ref[^>]*\/>/gi, '')
          .replace(/<ref[\s\S]*?<\/ref>/gi, '');
        const links = Array.from(visible.matchAll(/\[\[([^\]|#\n]+)/g), (m) => m[1].trim().replace(/_/g, ' '));
        texts.set(p.title, new Set(links.filter(Boolean).map(upper)));
      }
}

/** Which articles linked from `from` link on to one of `wanted`? Also returns the redirects met. */
async function linksOnTo(from: string, wanted: string[]) {
  const pagesFound = new Map<string, string[]>();
  const aliases = new Map<string, string[]>();
  for await (const q of pages({
    titles: from, generator: 'links', gplnamespace: '0', gpllimit: 'max', redirects: '1',
    prop: 'links', pltitles: wanted.join('|'), pllimit: 'max',
  })) {
    for (const r of q.redirects ?? []) aliases.set(r.to, [...(aliases.get(r.to) ?? [r.to]), r.from]);
    for (const p of q.pages ?? [])
      if (p.links) pagesFound.set(p.title, [...(pagesFound.get(p.title) ?? []), ...p.links.map((l: any) => l.title)]);
  }
  return { pagesFound, aliases };
}

async function findRoute(from: string, to: string): Promise<string[] | null> {
  const { query } = await api({ action: 'query', titles: to, prop: 'redirects', rdlimit: '49', rdnamespace: '0' });
  const target = query.pages[0];
  if (target.missing || target.title !== to) throw new Error(`"${to}" is not an article title`);
  const names: string[] = [to, ...(target.redirects ?? []).map((r: any) => r.title)];

  await loadTexts([from]);
  const startLinks = texts.get(from);
  if (!startLinks?.size) throw new Error(`"${from}" is not an article title`);
  const mentions = (page: string, titles: string[]) => titles.some((t) => texts.get(page)?.has(t));
  if (mentions(from, names)) return [from, to];

  const direct = await linksOnTo(from, names);
  const mids = [...direct.pagesFound.keys()].filter((t) => mentions(from, direct.aliases.get(t) ?? [t]));
  await loadTexts(mids);
  for (const mid of mids) if (mentions(mid, names)) return [from, mid, to];

  // Three clicks: go through articles that the destination links to and that link back to it.
  const back = await linksOnTo(to, names);
  const candidates = [...back.pagesFound.keys()].filter((t) => t !== from);
  await loadTexts(candidates);
  const gates = candidates.filter((t) => mentions(t, names));
  for (const part of chunk(gates, 50)) {
    const { pagesFound, aliases } = await linksOnTo(from, part);
    const firsts = [...pagesFound.keys()].filter((t) => mentions(from, aliases.get(t) ?? [t]));
    await loadTexts(firsts.slice(0, 50));
    for (const mid of firsts)
      for (const gate of pagesFound.get(mid)!)
        if (gate !== mid && mentions(mid, [gate])) return [from, mid, gate, to];
  }
  return null;
}

const existing: Puzzle[] = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : [];
const lines = readFileSync(PAIRS, 'utf8').split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#'));
const result: (Puzzle | undefined)[] = lines.map((line) => {
  const [start, target] = line.split('>').map((s) => s.trim());
  return existing.find((p) => p.start === start && p.target === target);
});
const save = () => writeFileSync(OUT, JSON.stringify(result.filter(Boolean), null, 2) + '\n');

const todo = lines.map((_, i) => i).filter((i) => !result[i]);
async function worker() {
  for (let i = todo.shift(); i !== undefined; i = todo.shift()) {
    const [start, target] = lines[i].split('>').map((s) => s.trim());
    const began = Date.now();
    let note: string;
    try {
      const route = await findRoute(start, target);
      if (route && route.length > 2) {
        result[i] = { start, target, route };
        save();
        note = `ok    ${route.join(' > ')}`;
      } else {
        note = `FAIL  ${lines[i]}: ${route ? 'the start links straight to the destination' : 'no route of 3 clicks or fewer found'}`;
      }
    } catch (e) {
      note = `FAIL  ${lines[i]}: ${e}`;
    }
    console.log(`${note} (${Math.round((Date.now() - began) / 1000)}s)`);
  }
}
await worker();

save();
const missing = result.filter((p) => !p).length;
console.log(`\n${result.length - missing} puzzles written, ${missing} left out.`);
if (missing) process.exitCode = 1;
