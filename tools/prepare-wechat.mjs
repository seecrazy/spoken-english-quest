import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { voiceAliasesScript } from './compact-voice-assets.mjs';
const root = resolve(process.argv[2] ?? 'build/wechatgame');
const read = (...parts) => JSON.parse(readFileSync(join(root, ...parts), 'utf8'));
const write = (file, value) => writeFileSync(join(root, file), JSON.stringify(value, null, 2) + '\n');
const settings = read('src', 'settings.json');
const game = read('game.json');
const project = read('project.config.json');
const source = 'platform/wechat/open-data';
const levels = settings.assets.projectBundles.filter((name) => /^voice_[a-c][12]_[123]$/.test(name));
assert.equal(levels.length, 15, 'Expected all 15 level and audio bundles');
const shared = ['cast', 'catalog', 'world_art', 'voice_core'];
for (const name of shared) assert(settings.assets.projectBundles.includes(name), `Expected the ${name} bundle`);
const voices = settings.assets.projectBundles.filter((name) => /^voice_npc_\d+$/.test(name));
const bundles = [...levels, ...shared, ...voices];
for (const name of bundles) {
  const original = join(root, 'assets', name);
  const target = join(root, 'subpackages', name);
  if (existsSync(original)) {
    mkdirSync(join(root, 'subpackages'), { recursive: true });
    renameSync(original, target);
  }
  assert(readdirSync(target).some((name) => /^config\..*json$/.test(name)), `Missing bundle config for ${name}`);
  if (!existsSync(join(target, 'game.js'))) writeFileSync(join(target, 'game.js'), '// Asset-only subpackage.\n');
}
settings.assets.subpackages = [...new Set([...(settings.assets.subpackages ?? []), ...bundles])];
game.subpackages = (game.subpackages ?? game.subPackages ?? []).filter(({ name }) => !bundles.includes(name));
delete game.subPackages;
game.subpackages.push(...bundles.map((name) => ({ name, root: `subpackages/${name}` })));
game.openDataContext = 'open-data';
cpSync(source, join(root, 'open-data'), { recursive: true, force: true });
cpSync('platform/wechat/share.jpg', join(root, 'share.jpg'));
const version = process.env.EQG_WECHAT_SI_VERSION;
if (!version && game.plugins?.WechatSI) delete game.plugins.WechatSI;
if (version) {
  assert(/^\d+\.\d+\.\d+$/.test(version), 'Invalid WechatSI version');
  game.plugins = { ...game.plugins, WechatSI: { version, provider: 'wx069ba97219f66d99' } };
}
const appId = process.env.EQG_WECHAT_APP_ID;
if (appId) {
  assert(/^wx[\da-f]{16}$/i.test(appId), 'Invalid WeChat AppID format');
  project.appid = appId;
}
const options = { recognition: Boolean(version), rankings: process.env.EQG_WECHAT_RANKINGS === '1',
  rewardAdUnit: process.env.EQG_WECHAT_REWARD_AD_UNIT || '' };
writeFileSync(join(root, 'eqg-platform.js'), `GameGlobal.eqgPlatform = ${JSON.stringify(options)};\n`);
const startup = join(root, 'game.js');
const entry = readFileSync(startup, 'utf8');
const prefix = "require('./eqg-platform.js');\n";
const voicePrefix = `require('./${voiceAliasesScript}');\n`;
const boot = entry.startsWith(prefix) ? entry.slice(prefix.length) : entry;
const injectVoice = existsSync(join(root, voiceAliasesScript)) && !boot.startsWith(voicePrefix);
writeFileSync(startup, prefix + (injectVoice ? voicePrefix : '') + boot);
write('src/settings.json', settings);
write('game.json', game);
write('project.config.json', project);

function bytes(path) {
  return readdirSync(path, { withFileTypes: true }).reduce((total, item) => {
    const child = join(path, item.name);
    return total + (item.isDirectory() ? bytes(child) : statSync(child).size);
  }, 0);
}
const total = bytes(root);
const installedLater = bytes(join(root, 'subpackages'));
assert(total - installedLater <= 4_000_000, `Main package exceeds budget: ${total - installedLater} bytes`);
for (const name of bundles) {
  const packageBytes = bytes(join(root, 'subpackages', name));
  assert(packageBytes <= 4_000_000, `${name} exceeds package budget: ${packageBytes} bytes`);
}
assert(total <= 30_000_000, `Total package exceeds budget: ${total} bytes`);
console.log(`WeChat main ${total - installedLater} bytes, ${bundles.length} asset packages, total ${total} bytes.`);
