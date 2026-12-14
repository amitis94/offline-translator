// 앱 기본 번역 모델(src/models.ts 의 DEFAULT_MT)의 다운로드 주소와 파일 이름을 출력한다.
// 앱이 모델을 바꾸면 평가도 자동으로 같은 모델을 쓴다.  출력: url=... / file=... (GITHUB_OUTPUT 형식)
import fs from 'node:fs';
const src = fs.readFileSync(new URL('../src/models.ts', import.meta.url), 'utf8');
const id = process.env.EVAL_MODEL_ID || src.match(/DEFAULT_MT\s*=\s*'([^']+)'/)[1];
const block = src.split(/\n\s*\{\n/).find((b) => b.includes(`id: '${id}'`));
if (!block) throw new Error(`model ${id} not found in src/models.ts`);
const url = block.match(/url:\s*'([^']+)'/)[1];
const file = block.match(/fileName:\s*'([^']+)'/)[1];
console.log(`id=${id}\nurl=${url}\nfile=${file}`);
