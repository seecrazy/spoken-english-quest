import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { creatorBinary, requireCreator } from './cocos-toolchain.mjs';
import { compactVoiceAssets, voiceAliasesScript } from './compact-voice-assets.mjs';

const platform = process.argv[2];
if (!['web-mobile', 'wechatgame'].includes(platform)) throw new Error('Select web-mobile or wechatgame');
requireCreator();
const cwd = resolve('.');
const source = resolve('assets');
const boot = JSON.parse(readFileSync('assets/scenes/Boot.scene.meta', 'utf8')).uuid;
function runCreator(buildPath) {
  const parameters = [
    `platform=${platform}`, 'debug=false', `buildPath=${buildPath}`,
    `outputName=${platform}`, `startScene=${boot}`,
  ].join(';');
  try {
    execFileSync(creatorBinary, ['--project', cwd, '--build', parameters], { stdio: 'inherit' });
  } catch (error) {
    if (error.status !== 36) throw error;
  }
}

function missingPackagedContent(output) {
  const packages = ['resources', 'cast', 'catalog', 'voice_core', ...readdirSync(source)
    .filter((name) => /^voice_(?:[a-c][12]_[123]|npc_\d+)$/.test(name))];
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

function publish(output, target, backup) {
  if (existsSync(target)) renameSync(target, backup);
  try {
    renameSync(output, target);
  } catch (error) {
    if (existsSync(backup)) renameSync(backup, target);
    throw error;
  }
}

const buildDir = resolve('build');
mkdirSync(buildDir, { recursive: true });
const staged = mkdtempSync(join(buildDir, '.creator-'));
try {
  const output = join(staged, platform);
  runCreator(staged);
  let missing = missingPackagedContent(output);
  if (missing.length) {
    console.warn(`Cocos omitted ${missing.length} content assets. Rebuilding once after import completes.`);
    rmSync(output, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 });
    runCreator(staged);
    missing = missingPackagedContent(output);
  }
  if (missing.length) throw new Error(`Missing ${missing.length} packaged assets: ${missing.slice(0, 10).join(', ')}`);

  compactVoiceAssets(source, output);
  if (platform === 'wechatgame') {
    execFileSync(process.execPath, ['tools/prepare-wechat.mjs', output], { stdio: 'inherit' });
  } else {
    const index = join(output, 'index.html');
    const html = readFileSync(index, 'utf8');
    writeFileSync(index, html.replace('<html>', '<html lang="en">')
      .replace(/<title>[^<]+<\/title>/, '<title>Speaking Quest</title>')
      .replace('</head>', `  <script src="./${voiceAliasesScript}"></script>\n</head>`));
  }
  publish(output, join(buildDir, platform), join(staged, 'previous'));
} finally {
  rmSync(staged, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 });
}
