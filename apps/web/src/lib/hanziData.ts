/**
 * Stroke data for Hanzi Writer: hanzi-writer-data 2.0.1 (Make Me a Hanzi,
 * Arphic Public License). Tried in order: a self-hosted copy when
 * VITE_HANZI_DATA_URL is set (e.g. "https://example.com/hanzi/{char}.json"),
 * the jsDelivr CDN, then the same tagged release on GitHub. Results are cached
 * for the session.
 */
export interface CharacterJson {
  strokes: string[];
  medians: number[][][];
  radStrokes?: number[];
}

const VERSION = '2.0.1';
const SOURCES = [
  import.meta.env.VITE_HANZI_DATA_URL as string | undefined,
  `https://cdn.jsdelivr.net/npm/hanzi-writer-data@${VERSION}/{char}.json`,
  `https://raw.githubusercontent.com/chanind/hanzi-writer-data/v${VERSION}/data/{char}.json`,
].filter((s): s is string => !!s);

const cache = new Map<string, Promise<CharacterJson>>();
let workingSource = 0;

async function fetchFrom(url: string): Promise<CharacterJson> {
  const res = await fetch(url);
  if (res.status === 404) throw Object.assign(new Error('not_found'), { notFound: true });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as CharacterJson;
}

export function loadCharacterData(char: string): Promise<CharacterJson> {
  const hit = cache.get(char);
  if (hit) return hit;
  const p = (async () => {
    let lastError: unknown;
    // Start from the source that worked last time
    for (let k = 0; k < SOURCES.length; k++) {
      const i = (workingSource + k) % SOURCES.length;
      try {
        const data = await fetchFrom(SOURCES[i]!.replace('{char}', encodeURIComponent(char)));
        workingSource = i;
        return data;
      } catch (e) {
        lastError = e;
        // The character is simply not in the dataset: no point asking the mirrors
        if ((e as { notFound?: boolean }).notFound && i !== 0) break;
      }
    }
    throw lastError;
  })();
  cache.set(char, p);
  p.catch(() => cache.delete(char));
  return p;
}

/** Loader in the shape Hanzi Writer expects. */
export function charDataLoader(char: string, onLoad: (data: CharacterJson) => void, onError: (err?: unknown) => void) {
  loadCharacterData(char).then(onLoad, onError);
}
