// 앱의 src/translator.ts 를 Node에서 돌릴 수 있게 묶는다. react-native·llama.rn 만 평가용 대체 파일로 바꾼다.
import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
for (const name of ['run', 'letter']) await build({
  entryPoints: [path.join(here, `${name}.ts`)],
  outfile: path.join(here, 'dist', `${name}.cjs`),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  alias: {
    'react-native': path.join(here, 'shims', 'react-native.ts'),
    'llama.rn': path.join(here, 'shims', 'llama-rn.ts'),
  },
  external: ['@fugood/llama.node'],
  logLevel: 'info',
});
