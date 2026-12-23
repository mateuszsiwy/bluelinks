import { cleanArticle } from './article.ts';

const API = 'https://en.wikipedia.org/w/api.php';

export interface Article { title: string; html: string }
export interface Summary { title: string; description: string; extract: string; image?: string }

async function api(params: Record<string, string>): Promise<any> {
  const query = new URLSearchParams({ format: 'json', formatversion: '2', origin: '*', ...params });
  const res = await fetch(`${API}?${query}`, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Wikipedia answered ${res.status}`);
  const data = await res.json();
  if (data.error) throw new Error(data.error.info);
  return data;
}

const cache = new Map<string, Article>();

/** Loads an article. The returned title is canonical: redirects are already followed. */
export async function fetchArticle(title: string): Promise<Article> {
  const hit = cache.get(title);
  if (hit) return hit;
  const { parse } = await api({
    action: 'parse', page: title, prop: 'text', redirects: '1', disableeditsection: '1', disabletoc: '1',
  });
  const root = new DOMParser().parseFromString(parse.text, 'text/html').body;
  cleanArticle(root);
  const article = { title: parse.title as string, html: root.innerHTML };
  cache.set(title, article);
  cache.set(article.title, article);
  return article;
}

export async function fetchSummaries(titles: [string, string]): Promise<[Summary, Summary]> {
  const { query } = await api({
    action: 'query', titles: titles.join('|'), redirects: '1',
    prop: 'description|extracts|pageimages', exintro: '1', explaintext: '1', exsentences: '2',
    exlimit: '2', piprop: 'thumbnail', pithumbsize: '480',
  });
  const find = (asked: string): Summary => {
    const to = query.redirects?.find((r: any) => r.from === asked)?.to ?? asked;
    const page = query.pages.find((p: any) => p.title === to);
    if (!page || page.missing) throw new Error(`"${asked}" is missing on Wikipedia`);
    return {
      title: page.title,
      description: page.description ?? '',
      extract: page.extract ?? '',
      image: page.thumbnail?.source,
    };
  };
  return [find(titles[0]), find(titles[1])];
}
