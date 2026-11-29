import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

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
try {
  execFileSync(creator, ['--project', cwd, '--build', parameters], { stdio: 'inherit' });
} catch (error) {
  if (error.status !== 36) throw error;
}
if (platform === 'wechatgame') {
  execFileSync(process.execPath, ['tools/prepare-wechat.mjs'], { stdio: 'inherit' });
} else {
  const index = resolve('build/web-mobile/index.html');
  const html = readFileSync(index, 'utf8');
  writeFileSync(index, html.replace('<html>', '<html lang="en">').replace(/<title>[^<]+<\/title>/, '<title>Speaking Quest</title>'));
}
