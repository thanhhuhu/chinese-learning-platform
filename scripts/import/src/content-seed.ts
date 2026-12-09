/**
 * Builds supabase/migrations/20261210000007_content_seed.sql from the grammar
 * and reading sources in ./content. Adds Pinyin (pinyin-pro, MIT, with tone
 * changes of 一 and 不), Traditional forms (opencc-js, Simplified to Taiwan
 * standard) and word splits (longest match against the HSK word list from
 * complete-hsk-vocabulary, MIT, plus each text's glossary).
 *
 * Usage: pnpm --filter @clp/import content
 * The output is committed; re-run after editing the sources and review the diff.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as OpenCC from 'opencc-js/cn2t';
import { pinyin } from 'pinyin-pro';
import { hanCount, isHan, segmentWords, type GrammarExercise, type ReadingSentence, type ReadingToken } from '@clp/shared';
import { GRAMMAR } from './content/grammar';
import { READING } from './content/reading';
import { HSK_COMPLETE_URL } from './levels-parse';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const OUT = join(root, 'supabase', 'migrations', '20261210000007_content_seed.sql');
const CACHE = join(here, '..', '.cache', 'complete.json');

const opencc = OpenCC.Converter({ from: 'cn', to: 'tw' });
/** Simplified to Taiwan Traditional; 一个 must not become 一箇. */
const toTw = (s: string) => opencc(s).replace(/箇/g, '個');

/** Words that keep an erhua "r" instead of a separate "ér". */
const ERHUA = new Set(['哪儿', '这儿', '那儿', '一点儿', '一会儿', '玩儿', '有点儿', '一块儿', '点儿']);
/** Proper nouns written with a capital in Pinyin. */
const PROPER = new Set(['北京', '中国', '上海', '汉语', '中文', '故宫', '长城', '中秋节', '儿童节']);
/**
 * Words added to the HSK list for splitting these texts, with their Pinyin
 * where pinyin-pro reads them differently from standard dictionaries.
 */
const OVERRIDES: Record<string, string> = {
  越南: 'Yuènán', 越南语: 'Yuènányǔ', 河内: 'Hénèi', 阮兰: 'Ruǎn Lán', 李明: 'Lǐ Míng', 小王: 'Xiǎo Wáng', 米米: 'Mǐmi',
  睡着: 'shuìzháo', 不知不觉: 'bùzhī-bùjué', 少不了: 'shǎobuliǎo', 还是: 'háishi', 差不多: 'chàbuduō', 一下子: 'yíxiàzi',
  舞狮: 'wǔshī', 名字: 'míngzi', 朋友: 'péngyou', 东西: 'dōngxi', 晚上: 'wǎnshang', 早上: 'zǎoshang', 时候: 'shíhou',
  告诉: 'gàosu', 有意思: 'yǒu yìsi', 意思: 'yìsi', 多少: 'duōshao', 关上: 'guānshang', 下个月: 'xià ge yuè', 谁: 'shéi',
  得: 'de', 地: 'de', 试试: 'shìshi', 看看: 'kànkan', 聊聊: 'liáoliao', 比起来: 'bǐ qǐlai', 孩子们: 'háizimen',
  大人们: 'dàrénmen', 点儿: 'diǎnr', 一会儿: 'yíhuìr', 有点儿: 'yǒudiǎnr', 打电话: 'dǎ diànhuà', 二十五: 'èrshíwǔ',
  十五: 'shíwǔ', 漂亮: 'piàoliang', 学生: 'xuésheng', 医生: 'yīshēng', 认识: 'rènshi', 衣服: 'yīfu',
};
/** HSK words that split these texts the wrong way ("一个人" is not 一 + 个人). */
const BLOCKED = new Set(['个人', '把手', '天上', '都会', '完了', '在家', '好吃的', '第二天', '人在', '天下', '体会']);

async function hskWords(): Promise<Set<string>> {
  let text: string;
  try {
    text = await readFile(CACHE, 'utf8');
  } catch {
    console.log(`Downloading ${HSK_COMPLETE_URL}`);
    const res = await fetch(HSK_COMPLETE_URL);
    if (!res.ok) throw new Error(`Download failed: ${res.status}`);
    text = await res.text();
    await mkdir(dirname(CACHE), { recursive: true });
    await writeFile(CACHE, text);
  }
  const words = JSON.parse(text) as { simplified: string }[];
  return new Set(words.map((w) => w.simplified));
}

function capitalise(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Pinyin for each Han character of a sentence, in context. */
function charPinyin(sentence: string): string[] {
  return pinyin(sentence, { type: 'array', toneSandhi: true, nonZh: 'removed' });
}

/** Joins syllables into one word, with an apostrophe before a, o, e ("dì'èr"). */
function joinSyllables(syl: string[]): string {
  return syl.reduce((acc, s, i) => acc + (i > 0 && /^[aoeāáǎàōóǒòēéěè]/.test(s) ? "'" : '') + s, '');
}

const isWord = (words: Set<string>) => (w: string) => !BLOCKED.has(w) && (words.has(w) || w in OVERRIDES);

function tokenise(sentence: string, words: Set<string>): ReadingToken[] {
  const tokens = segmentWords(sentence, isWord(words));
  const syllables = charPinyin(sentence);
  const traditional = [...toTw(sentence)];
  if (traditional.length !== [...sentence].length) throw new Error(`Traditional length differs: ${sentence}`);
  let han = 0;
  let pos = 0;
  return tokens.map((t) => {
    const chars = [...t];
    const tt = traditional.slice(pos, pos + chars.length).join('');
    pos += chars.length;
    const token: ReadingToken = { t };
    if (tt !== t) token.tt = tt;
    if (chars.some(isHan)) {
      const syl = chars.filter(isHan).map(() => syllables[han++] ?? '');
      let p = OVERRIDES[t] ?? joinSyllables(syl);
      if (!OVERRIDES[t] && ERHUA.has(t) && /^(ér|er)$/.test(syl.at(-1) ?? '')) p = joinSyllables(syl.slice(0, -1)) + 'r';
      if (PROPER.has(t)) p = capitalise(p);
      token.p = p;
    }
    return token;
  });
}

/** Sentence Pinyin from its tokens: words separated by spaces, punctuation attached. */
function sentencePinyin(tokens: ReadingToken[]): string {
  let out = '';
  for (const tok of tokens) {
    if (tok.p) {
      // Capital after the start of a quoted sentence
      const p = /[:]\s"$/.test(out) ? capitalise(tok.p) : tok.p;
      // No space right after an opening quote or bracket (" or ( preceded by a space)
      out += (out && !/(^|\s)["(]$/.test(out) ? ' ' : '') + p;
    } else out += toAsciiPunct(tok.t);
  }
  return capitalise(out.trim());
}

function toAsciiPunct(s: string): string {
  const map: Record<string, string> = { '，': ',', '。': '.', '？': '?', '！': '!', '：': ':', '；': ';', '、': ',', '“': ' "', '”': '"', '（': ' (', '）': ')' };
  return [...s].map((c) => map[c] ?? c).join('');
}

function wordPinyin(word: string): string {
  if (OVERRIDES[word]) return OVERRIDES[word]!;
  const p = joinSyllables(charPinyin(word));
  return PROPER.has(word) ? capitalise(p) : p;
}

function sentence(zh: string, words: Set<string>) {
  const tokens = tokenise(zh, words);
  return { simplified: zh, traditional: tokens.map((t) => t.tt ?? t.t).join(''), pinyin: sentencePinyin(tokens), tokens };
}

const json = (v: unknown) => `$json$${JSON.stringify(v)}$json$::jsonb`;
const text = (v: string | null | undefined) => (v === null || v === undefined ? 'null' : `'${v.replace(/'/g, "''")}'`);

async function main() {
  const words = await hskWords();
  const lines: string[] = [
    '-- Generated by scripts/import/src/content-seed.ts from scripts/import/src/content/*.ts. Do not edit by hand.',
    '-- Built-in grammar points and reading texts, written for this app. Pinyin by pinyin-pro (MIT),',
    '-- Traditional forms by opencc-js (MIT, Apache-2.0 data), word splits against the HSK list of',
    '-- complete-hsk-vocabulary (MIT).',
    '',
  ];

  // ----------------------------------------------------------------- grammar
  lines.push('insert into public.grammar_points (slug, kind, title_zh, title_vi, title_en, hsk_level, structure, summary_vi, summary_en, sections, examples, exercises, related, position) values');
  const slugs = new Set(GRAMMAR.map((g) => g.slug));
  const grammarRows = GRAMMAR.map((g, i) => {
    for (const r of g.related ?? []) if (!slugs.has(r)) throw new Error(`${g.slug}: unknown related ${r}`);
    const examples = g.examples.map(([zh, vi, en, wrong]) => {
      const s = sentence(zh, words);
      return { simplified: s.simplified, traditional: s.traditional, pinyin: s.pinyin, vi, en, ...(wrong ? { wrong: true } : {}) };
    });
    const exercises: GrammarExercise[] = g.exercises.map((e) => {
      if ('order' in e) return { type: 'order', tokens: e.order, vi: e.vi, en: e.en };
      const [before, after] = e.fill.split('＿');
      if (after === undefined) throw new Error(`${g.slug}: fill without blank`);
      if (e.answer >= e.options.length) throw new Error(`${g.slug}: answer out of range`);
      return { type: 'fill', before: before!, after, options: e.options, answer: e.answer, vi: e.vi, en: e.en };
    });
    const sections = (g.sections ?? []).map((s) => ({ headingVi: s.hv, headingEn: s.he, bodyVi: s.bv, bodyEn: s.be }));
    return `(${text(g.slug)}, ${text(g.kind ?? 'point')}, ${text(g.titleZh)}, ${text(g.titleVi)}, ${text(g.titleEn)}, ${g.hsk}, ${text(g.structure)}, ${text(g.summaryVi)}, ${text(g.summaryEn)},\n  ${json(sections)},\n  ${json(examples)},\n  ${json(exercises)},\n  ${g.related?.length ? `array[${g.related.map(text).join(', ')}]` : "'{}'"}, ${i})`;
  });
  lines.push(grammarRows.join(',\n') + ';', '');

  // ----------------------------------------------------------------- reading
  lines.push('insert into public.reading_materials (user_id, slug, source, title, title_vi, title_en, description, hsk_level, sentences, glossary, questions, char_count) values');
  const readingRows = READING.map((r) => {
    const glossaryWords = new Set([...words, ...r.glossary.map(([w]) => w)]);
    const sentences: ReadingSentence[] = r.paragraphs.flatMap((para, p) =>
      para.map(([zh, vi, en]) => ({ para: p, ...sentence(zh, glossaryWords), vi, en })),
    );
    const glossary = r.glossary.map(([w, vi, en]) => ({ simplified: w, traditional: toTw(w), pinyin: wordPinyin(w), vi, en }));
    for (const q of r.questions) if (q.answer >= q.options.length) throw new Error(`${r.slug}: answer out of range`);
    const chars = sentences.reduce((n, s) => n + hanCount(s.simplified), 0);
    return `(null, ${text(r.slug)}, 'app', ${text(r.title)}, ${text(r.titleVi)}, ${text(r.titleEn)}, ${text(r.description)}, ${r.hsk},\n  ${json(sentences)},\n  ${json(glossary)},\n  ${json(r.questions)}, ${chars})`;
  });
  lines.push(readingRows.join(',\n') + ';', '');

  await writeFile(OUT, lines.join('\n'));
  console.log(`Wrote ${OUT}: ${GRAMMAR.length} grammar points, ${READING.length} texts`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
