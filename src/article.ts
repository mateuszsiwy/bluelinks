// Turns Wikipedia's parser output into a playable article.
// Shared by the game and scripts/build-puzzles.ts, so both see the same links.

const REMOVE = [
  'script', 'link', 'iframe', 'form', 'audio', 'video',
  '.navbox', '.navbox-styles', '.sistersitebox', '.side-box', '.metadata', '.ambox',
  '.mw-editsection', '.shortdescription', '.reflist', 'ol.references', 'sup.reference',
  '.portalbox', '.navbar', '.mw-empty-elt', '.catlinks',
].join(',');

const NON_ARTICLE =
  /^(file|image|category|help|wikipedia|wp|project|template|portal|special|user|draft|module|mediawiki|timedtext|media|mos|book|talk|[a-z]+[ _]talk):/i;

/** "/wiki/Foo_bar#Baz" -> { title: "Foo bar", hash: "Baz" }, or null when it is not an article. */
export function parseHref(href: string): { title: string; hash: string } | null {
  const m = /^(?:(?:https?:)?\/\/en\.wikipedia\.org)?\/wiki\/([^?#]+)(?:#(.*))?$/.exec(href);
  if (!m) return null;
  try {
    const title = decodeURIComponent(m[1]).replace(/_/g, ' ');
    if (NON_ARTICLE.test(title)) return null;
    return { title, hash: decodeURIComponent(m[2] ?? '') };
  } catch {
    return null;
  }
}

/** Strips non-playable parts in place. Playable links end up with data-title. */
export function cleanArticle(root: Element): void {
  root.querySelectorAll(REMOVE).forEach((el) => el.remove());

  root.querySelectorAll('a').forEach((a) => {
    const href = a.getAttribute('href') ?? '';
    if (href.startsWith('#')) return;
    const link = a.classList.contains('new') ? null : parseHref(href);
    if (link) {
      a.setAttribute('data-title', link.title);
      if (link.hash) a.setAttribute('data-hash', link.hash);
      a.removeAttribute('title');
      a.removeAttribute('target');
    } else {
      a.replaceWith(...Array.from(a.childNodes));
    }
  });

  // Removing references leaves some section headings with nothing under them.
  root.querySelectorAll('.mw-heading2').forEach((h) => {
    let next = h.nextElementSibling;
    while (next?.tagName === 'STYLE') next = next.nextElementSibling;
    if (!next || next.classList.contains('mw-heading2')) h.remove();
  });
}

export function linkTitles(root: Element): string[] {
  const titles = Array.from(root.querySelectorAll('a[data-title]'), (a) => a.getAttribute('data-title')!);
  return [...new Set(titles.map((t) => t[0].toUpperCase() + t.slice(1)))];
}
