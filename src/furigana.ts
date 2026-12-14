import { File, Paths } from 'expo-file-system';
import * as Legacy from 'expo-file-system/legacy';
import { ungzip } from 'pako';
// @ts-ignore
import DynamicDictionaries from 'kuromoji/src/dict/DynamicDictionaries';
// @ts-ignore
import Tokenizer from 'kuromoji/src/Tokenizer';

// 일본어 형태소 분석 사전(kuromoji, IPADIC 기반, Apache-2.0). 처음 한 번 받아 두면 오프라인으로 동작한다.
const DICT_FILES = [
  'base.dat.gz', 'check.dat.gz', 'tid.dat.gz', 'tid_pos.dat.gz', 'tid_map.dat.gz', 'cc.dat.gz',
  'unk.dat.gz', 'unk_pos.dat.gz', 'unk_map.dat.gz', 'unk_char.dat.gz', 'unk_compat.dat.gz', 'unk_invoke.dat.gz',
];
const DICT_URL = 'https://cdn.jsdelivr.net/npm/kuromoji@0.1.2/dict/';
export const DICT_SIZE_MB = 17;

const dictDir = () => `${Paths.document.uri.replace(/\/?$/, '/')}models/kuromoji/`;

export async function isDictReady() {
  for (const f of DICT_FILES) {
    const info = await Legacy.getInfoAsync(dictDir() + f);
    if (!info.exists) return false;
  }
  return true;
}

export async function downloadDict(onProgress: (ratio: number) => void) {
  await Legacy.makeDirectoryAsync(dictDir(), { intermediates: true }).catch(() => {});
  let i = 0;
  for (const f of DICT_FILES) {
    const tmp = dictDir() + f + '.part';
    const res = await Legacy.downloadAsync(DICT_URL + f, tmp);
    if (res.status >= 400) throw new Error(`후리가나 사전 다운로드 실패 (HTTP ${res.status})`);
    await Legacy.deleteAsync(dictDir() + f, { idempotent: true });
    await Legacy.moveAsync({ from: tmp, to: dictDir() + f });
    onProgress(++i / DICT_FILES.length);
  }
}

async function load(name: string): Promise<ArrayBuffer> {
  const gz = new Uint8Array(await new File(dictDir() + name).arrayBuffer());
  const raw = ungzip(gz);
  // 정확한 길이의 ArrayBuffer로 복사 (Int32Array 등으로 감싸기 위해)
  return raw.byteOffset === 0 && raw.byteLength === raw.buffer.byteLength
    ? (raw.buffer as ArrayBuffer)
    : (raw.slice().buffer as ArrayBuffer);
}

let tokenizerPromise: Promise<any> | null = null;

function getTokenizer() {
  if (!tokenizerPromise) {
    tokenizerPromise = (async () => {
      const b = Object.fromEntries(await Promise.all(DICT_FILES.map(async (f) => [f, await load(f)] as const)));
      const dic = new DynamicDictionaries();
      dic.loadTrie(new Int32Array(b['base.dat.gz']), new Int32Array(b['check.dat.gz']));
      dic.loadTokenInfoDictionaries(
        new Uint8Array(b['tid.dat.gz']), new Uint8Array(b['tid_pos.dat.gz']), new Uint8Array(b['tid_map.dat.gz']),
      );
      dic.loadConnectionCosts(new Int16Array(b['cc.dat.gz']));
      dic.loadUnknownDictionaries(
        new Uint8Array(b['unk.dat.gz']), new Uint8Array(b['unk_pos.dat.gz']), new Uint8Array(b['unk_map.dat.gz']),
        new Uint8Array(b['unk_char.dat.gz']), new Uint32Array(b['unk_compat.dat.gz']), new Uint8Array(b['unk_invoke.dat.gz']),
      );
      return new Tokenizer(dic);
    })().catch((e) => {
      tokenizerPromise = null;
      throw e;
    });
  }
  return tokenizerPromise;
}

let lastError = '';
export const furiganaError = () => lastError;

export function preloadFurigana(onError?: (msg: string) => void) {
  isDictReady().then(
    (ok) =>
      ok &&
      getTokenizer().catch((e) => {
        lastError = `후리가나 사전을 읽지 못했습니다: ${e?.message ?? e}`;
        onError?.(lastError);
      }),
  );
}

/** 화면에 그릴 조각: ruby가 있으면 base 위에 작게 표시 */
export type RubySeg = { base: string; ruby?: string };

const KANJI = /[㐀-鿿豈-﫿々〆ヶ]/;
const toHiragana = (s: string) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

function segToken(surface: string, readingKata?: string): RubySeg[] {
  if (!KANJI.test(surface) || !readingKata || readingKata === '*') return [{ base: surface }];
  const reading = toHiragana(readingKata);
  // 표면형을 한자 덩어리/가나 덩어리로 나누고, 가나는 그대로 맞춰 한자 부분의 읽기만 뽑아낸다
  const runs = surface.match(/[\u3400-\u9fff\uf900-\ufaff々〆ヶ]+|[^\u3400-\u9fff\uf900-\ufaff々〆ヶ]+/g) ?? [surface];
  const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp('^' + runs.map((r) => (KANJI.test(r[0]) ? '(.+?)' : `(${esc(toHiragana(r))})`)).join('') + '$');
  const m = reading.match(re);
  if (!m) return [{ base: surface, ruby: reading }];
  return runs.map((r, i) => (KANJI.test(r[0]) ? { base: r, ruby: m[i + 1] } : { base: r }));
}

export async function toRuby(text: string): Promise<RubySeg[] | null> {
  if (!KANJI.test(text) || !(await isDictReady())) return null;
  const tok = await getTokenizer();
  const out: RubySeg[] = [];
  for (const t of tok.tokenize(text)) out.push(...segToken(t.surface_form, t.reading));
  return out;
}
