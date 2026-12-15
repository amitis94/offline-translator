/**
 * 여행 상황 테스트셋을 앱의 번역 코드(src/translator.ts) 그대로 돌려 결과를 JSONL로 남긴다.
 *   node eval/dist/run.cjs --model Qwen3-1.7B-Q4_K_M.gguf --out results.jsonl [--dirs ko-ja,ja-ko] [--levels 1,2,3]
 *        [--split dev|test] [--limit N(수준별)] [--shard 0/4] [--no-refine]
 * 같은 --out 으로 다시 실행하면 이미 끝난 항목은 건너뛴다(이어하기).
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadTranslator, translate, unloadTranslator } from '../src/translator';
import { stats } from './shims/llama-rn';
import type { Lang } from '../src/languages';

type Item = { id: string; level: string; scene: string; origin: Lang; split: string; ko: string; ja: string; en: string; keys: string };

function arg(name: string, def?: string) {
  const i = process.argv.indexOf(`--${name}`);
  if (i < 0) return def;
  const v = process.argv[i + 1];
  return v && !v.startsWith('--') ? v : 'true';
}

function readTsv(file: string): Item[] {
  const [head, ...lines] = fs.readFileSync(file, 'utf8').replace(/\r/g, '').trim().split('\n');
  const cols = head.split('\t');
  return lines.map((l) => {
    const v = l.split('\t');
    return Object.fromEntries(cols.map((c, i) => [c, v[i] ?? ''])) as Item;
  });
}

async function main() {
  const model = arg('model');
  const out = arg('out', 'eval/results/results.jsonl')!;
  if (!model) throw new Error('--model 경로가 필요합니다');
  const tsv = arg('tsv', path.join(__dirname, '..', 'testset', 'travel.tsv'))!;
  const dirs = arg('dirs', 'ko-ja,ja-ko')!.split(',').map((d) => d.split('-') as [Lang, Lang]);
  const levels = arg('levels', '1,2,3')!.split(',');
  const split = arg('split');
  const limit = Number(arg('limit', '0'));
  const [shard, shards] = (arg('shard', '0/1')!).split('/').map(Number);
  const refine = arg('no-refine') !== 'true';

  let items = readTsv(tsv).filter((x) => levels.includes(x.level) && (!split || x.split === split));
  if (limit) items = levels.flatMap((lv) => items.filter((x) => x.level === lv).slice(0, limit)); // 수준별 앞 N문항
  const tasks = dirs.flatMap(([from, to]) => items.map((it) => ({ it, from, to })));
  const mine = tasks.filter((_, i) => i % shards === shard);

  fs.mkdirSync(path.dirname(out), { recursive: true });
  const done = new Set(
    fs.existsSync(out)
      ? fs.readFileSync(out, 'utf8').trim().split('\n').filter(Boolean).map((l) => {
          const r = JSON.parse(l);
          return `${r.id}:${r.from}-${r.to}`;
        })
      : [],
  );

  const t0 = Date.now();
  await loadTranslator(model);
  console.log(`model loaded in ${Date.now() - t0} ms; ${mine.length} tasks (shard ${shard}/${shards})`);

  let n = 0;
  for (const { it, from, to } of mine) {
    n++;
    if (done.has(`${it.id}:${from}-${to}`)) continue;
    const src = it[from];
    const c0 = stats.calls;
    const a = Date.now();
    const r = await translate(src, from, to, undefined, []);
    const firstMs = Date.now() - a;
    let final = r.text;
    let check: number | undefined;
    let revised = false;
    let refineMs = 0;
    if (refine && r.refine) {
      const b = Date.now();
      const x = await r.refine();
      refineMs = Date.now() - b;
      check = x.check;
      if (x.changed) {
        final = x.text;
        revised = true;
      }
    }
    const rec = {
      id: it.id, level: Number(it.level), scene: it.scene, origin: it.origin, split: it.split,
      from, to, src, ref: it[to], first: r.text, final, revised, check,
      firstMs, refineMs, calls: stats.calls - c0, tokPerSec: r.tokensPerSec,
    };
    fs.appendFileSync(out, JSON.stringify(rec) + '\n');
    console.log(`[${n}/${mine.length}] ${it.id} ${from}->${to} ${firstMs}+${refineMs}ms ${revised ? '(revised) ' : ''}${src} => ${final}`);
  }
  await unloadTranslator();
  console.log(`done in ${((Date.now() - t0) / 1000).toFixed(0)} s, ${stats.calls} completions`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
