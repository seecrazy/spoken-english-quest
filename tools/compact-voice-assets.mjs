import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

export const voiceAliasesScript = 'eqg-voice-aliases.js';

export function compactVoiceAssets(source, output) {
  const bundles = ['cast', 'voice_core', ...readdirSync(source).filter((name) => /^voice_[a-c][12]_[123]$/.test(name))];
  const index = join(source, 'resources', 'npc-voices.json');
  const replacements = existsSync(index) ? JSON.parse(readFileSync(index, 'utf8')) : {};
  const aliases = {};
  let saved = 0;
  let superseded = 0;
  for (const bundle of bundles) {
    const sourceDir = bundle === 'cast' ? join(source, bundle, 'voice') : join(source, bundle);
    const native = ['assets', 'subpackages'].map((dir) => join(output, dir, bundle, 'native')).find(existsSync);
    if (!native) continue;
    const packaged = new Map(readdirSync(native, { recursive: true })
      .filter((file) => file.endsWith('.mp3'))
      .map((file) => [basename(file).split('.')[0], join(native, file)]));
    const canonical = new Map();
    for (const file of readdirSync(sourceDir).filter((name) => name.endsWith('.mp3')).sort()) {
      const { uuid } = JSON.parse(readFileSync(join(sourceDir, `${file}.meta`), 'utf8'));
      const path = packaged.get(uuid);
      if (!path) continue;
      const id = `${bundle === 'cast' ? 'cue:' : ''}${file.slice(0, -4)}`;
      const bytes = readFileSync(path);
      if (replacements[id]) {
        superseded += bytes.length;
        unlinkSync(path);
        continue;
      }
      const hash = createHash('sha256').update(bytes).digest('hex');
      const original = canonical.get(hash);
      if (!original) {
        canonical.set(hash, id);
        continue;
      }
      aliases[id] = original;
      saved += bytes.length;
      unlinkSync(path);
    }
  }
  writeFileSync(join(output, voiceAliasesScript), `globalThis.eqgVoiceAliases = ${JSON.stringify(aliases)};\n`);
  if (superseded) console.log(`Excluded ${superseded} bytes of legacy recordings replaced by the shared NPC voice bundles.`);
  console.log(`Reused ${Object.keys(aliases).length} NPC recordings within their bundles, saving ${saved} audio bytes.`);
}
