import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { enginePath } from './cocos-toolchain.mjs';

const compiler = process.env.COCOS_TSC_PATH ?? join(enginePath, 'node_modules/typescript/bin/tsc');
const declarations = join(enginePath, 'bin/.declarations/cc.d.ts');
if (!existsSync(compiler) || !existsSync(declarations)) {
  throw new Error('Cocos TypeScript tools were not found. Set COCOS_CREATOR_BINARY or COCOS_ENGINE_PATH to your Creator installation.');
}
const work = mkdtempSync(join(tmpdir(), 'eqg-types-'));
try {
  const config = join(work, 'tsconfig.json');
  writeFileSync(config, JSON.stringify({
    compilerOptions: {
      strict: true, skipLibCheck: true, noEmit: true, target: 'ES2020',
      lib: ['ES2020', 'DOM'], module: 'ESNext', moduleResolution: 'node',
      experimentalDecorators: true, useDefineForClassFields: false,
      paths: { cc: [declarations] },
    },
    include: [resolve('assets/**/*.ts')],
  }));
  execFileSync(process.execPath, [compiler, '--project', config], { stdio: 'inherit' });
} finally {
  rmSync(work, { recursive: true, force: true });
}
