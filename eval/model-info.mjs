// 앱 기본 번역 모델(src/models.ts 의 DEFAULT_MT)의 다운로드 주소와 파일 이름을 출력한다.
// 앱이 모델을 바꾸면 평가도 자동으로 같은 모델을 쓴다.  출력: url=... / file=... (GITHUB_OUTPUT 형식)
import fs from 'node:fs';
// 후보 모델 비교: EVAL_MODEL_URL 을 주면 앱 설정과 상관없이 그 gguf 를 쓴다
if (process.env.EVAL_MODEL_URL) {
  const url = process.env.EVAL_MODEL_URL;
  const file = decodeURIComponent(new URL(url).pathname.split('/').pop());
  console.log(`id=custom\nurl=${url}\nfile=${file}`);
  process.exit(0);
}
const src = fs.readFileSync(new URL('../src/models.ts', import.meta.url), 'utf8');
const id = process.env.EVAL_MODEL_ID || src.match(/DEFAULT_MT\s*=\s*'([^']+)'/)[1];
const block = src.split(/\n\s*\{\n/).find((b) => b.includes(`id: '${id}'`));
if (!block) throw new Error(`model ${id} not found in src/models.ts`);
const url = block.match(/url:\s*'([^']+)'/)[1];
const file = block.match(/fileName:\s*'([^']+)'/)[1];
console.log(`id=${id}\nurl=${url}\nfile=${file}`);
