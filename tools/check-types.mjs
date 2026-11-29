import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const defaultApp = '/Applications/Cocos/Creator/3.8.8/CocosCreator.app';
const engine = process.env.COCOS_ENGINE_PATH ?? join(defaultApp, 'Contents/Resources/resources/3d/engine');
const compiler = process.env.COCOS_TSC_PATH ?? join(engine, 'node_modules/typescript/bin/tsc');
const work = mkdtempSync(join(tmpdir(), 'eqg-types-'));
try {
  const config = join(work, 'tsconfig.json');
  writeFileSync(config, JSON.stringify({
    compilerOptions: {
      strict: true, skipLibCheck: true, noEmit: true, target: 'ES2020',
      lib: ['ES2020', 'DOM'], module: 'ESNext', moduleResolution: 'node',
      experimentalDecorators: true, useDefineForClassFields: false,
      paths: { cc: [join(engine, 'bin/.declarations/cc.d.ts')] },
    },
    include: [resolve('assets/**/*.ts')],
  }));
  execFileSync(process.execPath, [compiler, '--project', config], { stdio: 'inherit' });
} finally {
  rmSync(work, { recursive: true, force: true });
}
