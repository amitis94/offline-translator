/**
 * 긴 글(편지) 한 통을 앱의 translate() 그대로 번역한다. 앱에 붙여 넣고 번역 버튼을 누른 것과 같다.
 *   node eval/dist/letter.cjs --model X.gguf --src letter_ja.txt --from ja --to ko --out out.txt
 * 시드는 EVAL_SEED (기본 42)
 */
import fs from 'node:fs';
import { loadTranslator, translate, unloadTranslator } from '../src/translator';
import type { Lang } from '../src/languages';

function arg(name: string, def?: string) {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? def : process.argv[i + 1];
}

async function main() {
  const model = arg('model')!;
  const src = fs.readFileSync(arg('src')!, 'utf8').replace(/\r/g, '');
  const t0 = Date.now();
  await loadTranslator(model);
  const r = await translate(src, (arg('from', 'ja') as Lang), (arg('to', 'ko') as Lang), undefined, []);
  fs.writeFileSync(arg('out', 'letter_out.txt')!, r.text);
  await unloadTranslator();
  console.log(`letter done in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
