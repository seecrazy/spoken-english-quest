import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const creator = process.env.COCOS_CREATOR_BINARY ||
  '/Applications/Cocos/Creator/3.8.8/CocosCreator.app/Contents/MacOS/CocosCreator';
const platform = process.argv[2];
if (!['web-mobile', 'wechatgame'].includes(platform)) throw new Error('Select web-mobile or wechatgame');
const cwd = resolve('.');
const boot = JSON.parse(readFileSync('assets/scenes/Boot.scene.meta', 'utf8')).uuid;
const parameters = [
  `platform=${platform}`, 'debug=false', `buildPath=${resolve('build')}`,
  `outputName=${platform}`, `startScene=${boot}`,
].join(';');
function runCreator() {
  try {
    execFileSync(creator, ['--project', cwd, '--build', parameters], { stdio: 'inherit' });
  } catch (error) {
    if (error.status !== 36) throw error;
  }
}

function missingPackagedContent(output) {
  const source = resolve('assets');
  const packages = ['resources', 'cast', 'catalog', 'voice_core', ...readdirSync(source).filter((name) => /^voice_[a-c][12]_[123]$/.test(name))];
  const missing = [];
  for (const name of packages) {
    const manifestDir = [join(output, 'assets', name), join(output, 'subpackages', name)].find(existsSync);
    const config = manifestDir && readdirSync(manifestDir).find((file) => /^config(?:\.[^.]+)?\.json$/.test(file));
    if (!config) {
      missing.push(`${name}/config.json`);
      continue;
    }
    const { paths } = JSON.parse(readFileSync(join(manifestDir, config), 'utf8'));
    const packaged = new Set(Object.values(paths).map(([path]) => path));
    for (const file of readdirSync(join(source, name), { recursive: true })) {
      if (/\.(json|mp3)$/.test(file) && !packaged.has(file.replaceAll('\\', '/').replace(/\.(json|mp3)$/, ''))) {
        missing.push(`${name}/${file}`);
      }
    }
  }
  return missing;
}

const output = resolve('build', platform);
runCreator();
let missing = missingPackagedContent(output);
if (missing.length) {
  console.warn(`Cocos omitted ${missing.length} content assets. Rebuilding once after import completes.`);
  runCreator();
  missing = missingPackagedContent(output);
}
if (missing.length) throw new Error(`Missing ${missing.length} packaged assets: ${missing.slice(0, 10).join(', ')}`);

if (platform === 'wechatgame') {
  execFileSync(process.execPath, ['tools/prepare-wechat.mjs'], { stdio: 'inherit' });
} else {
  const index = resolve('build/web-mobile/index.html');
  const html = readFileSync(index, 'utf8');
  writeFileSync(index, html.replace('<html>', '<html lang="en">').replace(/<title>[^<]+<\/title>/, '<title>Speaking Quest</title>'));
}
