import '@fontsource-variable/bricolage-grotesque';
import '@fontsource/permanent-marker';
import './style.css';
import { fetchArticle, fetchSummaries, type Article, type Summary } from './wiki.ts';
import { formatTime, loadGame, puzzleFor, saveGame, stats, todayNumber, trail, type Game } from './state.ts';

const app = document.querySelector<HTMLDivElement>('#app')!;
const number = todayNumber();
const puzzle = puzzleFor(number);

let game: Game | null = loadGame(number);
let startInfo: Summary;
let targetInfo: Summary;
let current: Article;
let busy = false;
let ticker = 0;

type Child = Node | string | null | false;
function h(tag: string, props: Record<string, any> = {}, ...children: Child[]): HTMLElement {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== false) el.setAttribute(k, v === true ? '' : String(v));
  }
  el.append(...children.filter((c): c is Node | string => !!c));
  return el;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const bestClicks = puzzle.route.length - 1;
const elapsed = () => (game ? (game.finishedAt ?? Date.now()) - game.startedAt : 0);

function show(...nodes: Child[]) {
  clearInterval(ticker);
  app.replaceChildren(...nodes.filter((c): c is Node | string => !!c));
  window.scrollTo(0, 0);
}

const brand = () => h('p', { class: 'brand' },
  h('img', { src: './favicon.svg', alt: '', width: 40, height: 40 }), h('strong', {}, 'Handshakes'), h('span', {}, `No. ${number}`));

const credit = () =>
  h('footer', { class: 'credit' },
    'Article text and images come from ',
    h('a', { href: 'https://en.wikipedia.org/', target: '_blank', rel: 'noopener' }, 'Wikipedia'),
    ', text available under ',
    h('a', { href: 'https://creativecommons.org/licenses/by-sa/4.0/', target: '_blank', rel: 'noopener' }, 'CC BY-SA 4.0'),
    '. Not affiliated with the Wikimedia Foundation.');

// ---------- Intro ----------

function endpoint(label: string, info: Summary, kind: string) {
  return h('section', { class: `endpoint ${kind}` },
    h('p', { class: 'hello' }, h('b', { 'aria-hidden': 'true' }, 'Hello'), label),
    h('div', { class: 'who' },
      info.image ? h('img', { src: info.image, alt: '' }) : h('div', { class: 'noimg', 'aria-hidden': 'true' }, info.title[0]),
      h('div', {},
        h('h2', {}, info.title),
        h('p', {}, info.description || info.extract))));
}

function showIntro() {
  show(h('main', { class: 'page' },
    brand(),
    h('h1', {}, 'Introduce these two.'),
    h('p', { class: 'lead' }, 'Get from one Wikipedia article to the other using only the links inside them. Every click is a handshake.'),
    h('div', { class: 'endpoints' },
      endpoint('Start', startInfo, 'from'),
      endpoint('Destination', targetInfo, 'to')),
    h('button', { class: 'primary', onclick: startGame }, 'Start the clock'),
    h('ul', { class: 'rules' },
      h('li', {}, 'Click links inside articles until you reach the destination.'),
      h('li', {}, 'Fewest handshakes wins. Time breaks ties.'),
      h('li', {}, 'Going back is allowed, but it counts as a handshake.'),
      h('li', {}, 'Everyone gets the same pair. A new one arrives at midnight.')),
    credit()));
}

function startGame() {
  game = { steps: [], startedAt: Date.now() };
  saveGame(number, game);
  void resume();
}

// ---------- Play ----------

async function resume() {
  const here = trail(startInfo.title, game!.steps).at(-1)!;
  show(h('main', { class: 'page' }, brand(), h('p', { role: 'status' }, `Opening ${here}…`)));
  try {
    current = await fetchArticle(here);
  } catch {
    return showError(`Could not open ${here}.`, resume);
  }
  // Holds one spare history entry, so the browser's Back button moves within the game.
  if (history.state !== 'play') history.pushState('play', '');
  showPlay();
}

let bar: { clicks: HTMLElement; time: HTMLElement; back: HTMLButtonElement; route: HTMLElement; note: HTMLElement };
let sheet: HTMLElement;

function showPlay() {
  bar = {
    clicks: h('span', { class: 'num' }),
    time: h('span', { class: 'num' }),
    back: h('button', { onclick: goBack }, 'Back') as HTMLButtonElement,
    route: h('ol', { class: 'route', 'aria-label': 'Your route so far' }),
    note: h('p', { class: 'note', role: 'status' }),
  };
  sheet = h('main', { class: 'sheet', onclick: onArticleClick });
  show(
    h('header', { class: 'bar' },
      h('div', { class: 'bar-row' },
        h('details', { class: 'goal' },
          h('summary', {}, h('span', { class: 'label' }, 'Destination'), h('b', {}, targetInfo.title)),
          h('p', {}, targetInfo.extract || targetInfo.description)),
        h('p', { class: 'score' }, bar.clicks, bar.time),
        bar.back,
        h('button', { class: 'quiet', onclick: giveUp }, 'Give up')),
      bar.route,
      bar.note),
    sheet,
    credit());
  const tick = () => { bar.time.textContent = formatTime(elapsed()); };
  tick();
  ticker = window.setInterval(tick, 1000);
  renderArticle();
}

function renderArticle(hash = '') {
  const path = trail(startInfo.title, game!.steps);
  bar.clicks.textContent = plural(game!.steps.length, 'handshake');
  bar.back.disabled = path.length < 2;
  bar.route.replaceChildren(...path.map((t) => h('li', {}, t)));
  bar.route.scrollLeft = bar.route.scrollWidth;

  const body = h('div', { class: 'article' });
  body.innerHTML = current.html;
  sheet.replaceChildren(h('h1', {}, current.title), body);
  window.scrollTo(0, 0);
  if (hash) scrollToId(hash);
}

function scrollToId(id: string) {
  const el = document.getElementById(id);
  if (el && sheet.contains(el)) el.scrollIntoView();
}

function onArticleClick(e: MouseEvent) {
  const a = (e.target as Element).closest('a');
  if (!a) return;
  e.preventDefault();
  const title = a.dataset.title;
  if (title) void go(title, a.dataset.hash, a);
  else scrollToId(decodeURIComponent((a.getAttribute('href') ?? '#').slice(1)));
}

async function go(title: string, hash = '', link?: HTMLElement) {
  if (busy || game!.finishedAt) return;
  busy = true;
  link?.classList.add('loading');
  bar.note.textContent = `Opening ${title}…`;
  try {
    const next = await fetchArticle(title);
    if (game!.finishedAt) return; // gave up while the article was loading
    bar.note.textContent = '';
    if (next.title === current.title) {
      if (hash) scrollToId(hash);
      return; // a link to the same article costs nothing
    }
    current = next;
    game!.steps.push({ title: next.title });
    if (next.title === targetInfo.title) return finish();
    saveGame(number, game!);
    renderArticle(hash);
  } catch {
    bar.note.textContent = `Could not open ${title}. The handshake was not counted, so try again.`;
  } finally {
    busy = false;
    link?.classList.remove('loading');
  }
}

async function goBack() {
  const path = trail(startInfo.title, game!.steps);
  if (busy || path.length < 2) return;
  busy = true;
  const title = path.at(-2)!;
  try {
    const previous = await fetchArticle(title);
    if (game!.finishedAt) return;
    current = previous;
    game!.steps.push({ title, back: true });
    saveGame(number, game!);
    bar.note.textContent = '';
    renderArticle();
  } catch {
    bar.note.textContent = `Could not open ${title}. Try again.`;
  } finally {
    busy = false;
  }
}

window.addEventListener('popstate', () => {
  if (!game || game.finishedAt || !sheet?.isConnected) return;
  if (trail(startInfo.title, game.steps).length < 2) return history.back(); // nothing to undo: leave the page
  history.pushState('play', '');
  void goBack();
});

function giveUp() {
  if (!confirm("Give up on today's route? This ends your streak.")) return;
  game!.gaveUp = true;
  finish();
}

function finish() {
  game!.finishedAt = Date.now();
  saveGame(number, game!);
  showResult();
}

// ---------- Result ----------

function routeList(titles: { title: string; back?: boolean }[], reached: boolean) {
  return h('ol', { class: `line${reached ? ' reached' : ''}` },
    ...titles.map((s) => h('li', { class: s.back ? 'back' : undefined },
      h('a', {
        href: `https://en.wikipedia.org/wiki/${encodeURIComponent(s.title.replace(/ /g, '_'))}`,
        target: '_blank', rel: 'noopener',
      }, s.title),
      s.back ? ' (back)' : null)));
}

function shareText() {
  const g = game!;
  const score = g.gaveUp ? 'Did not arrive' : `${plural(g.steps.length, 'handshake')} in ${formatTime(elapsed())}`;
  const shakes = g.steps.map((s) => (s.back ? '↩️' : '🤝')).join('');
  return [
    `Handshakes No. ${number}`,
    `${startInfo.title} → ${targetInfo.title}`,
    `${score} (best known: ${bestClicks})`,
    shakes + (g.gaveUp ? '🏳️' : '🏁'),
    location.origin + location.pathname,
  ].join('\n');
}

async function share(e: Event) {
  const button = e.currentTarget as HTMLButtonElement;
  try {
    await navigator.clipboard.writeText(shareText());
    button.textContent = 'Copied';
    setTimeout(() => { button.textContent = 'Copy result'; }, 2000);
  } catch {
    prompt('Copy your result:', shareText());
  }
}

function untilMidnight() {
  const next = new Date();
  next.setHours(24, 0, 0, 0);
  return next.getTime() - Date.now();
}

function showResult() {
  const g = game!;
  const clicks = g.steps.length;
  const s = stats(number);
  const headline = g.gaveUp ? 'Not today.' : `${plural(clicks, 'handshake')} in ${formatTime(elapsed())}.`;
  const verdict = g.gaveUp
    ? `${targetInfo.title} can be reached in ${plural(bestClicks, 'handshake')}.`
    : clicks < bestClicks ? 'You beat the best route we knew about.'
    : clicks === bestClicks ? 'That matches the best known route.'
    : `The best known route takes ${plural(bestClicks, 'handshake')}.`;
  const stat = (value: string | number, label: string) => h('div', {}, h('dt', {}, label), h('dd', {}, String(value)));
  const countdown = h('span', { class: 'num' });

  show(h('main', { class: 'page' },
    brand(),
    h('h1', {}, headline),
    h('p', { class: 'verdict' }, verdict),
    h('button', { class: 'primary', onclick: share }, 'Copy result'),
    h('div', { class: 'routes' },
      h('section', {}, h('h2', {}, 'Your route'), routeList([{ title: startInfo.title }, ...g.steps], !g.gaveUp)),
      h('section', {}, h('h2', {}, 'Best known route'), routeList(puzzle.route.map((title) => ({ title })), true))),
    h('dl', { class: 'stats' },
      stat(s.solved, 'Solved'), stat(s.streak, 'Streak'), stat(s.best, 'Best streak'), stat(s.average, 'Average handshakes')),
    h('p', {}, 'Next route in ', countdown),
    credit()));

  const tick = () => {
    if (todayNumber() !== number) return location.reload();
    countdown.textContent = formatTime(untilMidnight());
  };
  tick();
  ticker = window.setInterval(tick, 1000);
}

// ---------- Boot ----------

function showError(message: string, retry: () => void) {
  show(h('main', { class: 'page' },
    brand(),
    h('h1', {}, message),
    h('p', {}, 'Wikipedia did not respond. Check your connection and try again.'),
    h('button', { class: 'primary', onclick: retry }, 'Try again')));
}

async function boot() {
  show(h('main', { class: 'page' }, brand(), h('p', { role: 'status' }, "Loading today's route…")));
  try {
    [startInfo, targetInfo] = await fetchSummaries([puzzle.start, puzzle.target]);
  } catch {
    return showError("Could not load today's route.", boot);
  }
  if (!game) showIntro();
  else if (game.finishedAt) showResult();
  else await resume();
}

// A tab left open overnight picks up the new puzzle, unless a game is under way.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && todayNumber() !== number && (!game || game.finishedAt)) location.reload();
});

void boot();
