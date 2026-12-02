import { accessSync, constants, existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';

const { creator: { version } } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
export const creatorBinary = process.env.COCOS_CREATOR_BINARY ??
  `/Applications/Cocos/Creator/${version}/CocosCreator.app/Contents/MacOS/CocosCreator`;
const appContents = resolve(dirname(creatorBinary), '..');
export const enginePath = process.env.COCOS_ENGINE_PATH ?? resolve(appContents, 'Resources/resources/3d/engine');

export function requireCreator() {
  try {
    accessSync(creatorBinary, constants.X_OK);
  } catch {
    throw new Error(`Cocos Creator ${version} is required. Install it or point COCOS_CREATOR_BINARY to its executable. Tried ${creatorBinary}`);
  }
  const plist = resolve(appContents, 'Info.plist');
  if (process.platform === 'darwin' && existsSync(plist)) {
    const actual = execFileSync('/usr/libexec/PlistBuddy', ['-c', 'Print :CFBundleShortVersionString', plist], { encoding: 'utf8' }).trim();
    if (actual !== version) throw new Error(`Cocos Creator ${version} is required. Found ${actual} at ${creatorBinary}`);
  }
}
