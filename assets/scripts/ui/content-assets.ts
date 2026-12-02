import { assetManager, AudioClip, JsonAsset, resources } from 'cc';
import type { AssetManager } from 'cc';
import { contentBundle } from '../domain/asset-layout';
import { LEVELS } from '../domain/model';
import type { Catalog, Level, Scene } from '../domain/model';
import type { VoiceTiming } from '../domain/mission/performance';

const loading = new Map<string, Promise<AssetManager.Bundle>>();
let voiceIndex: Promise<Record<string, string>> | undefined;
let voiceMotion: Promise<Record<string, VoiceTiming> | undefined> | undefined;

export function fetchVoiceIndex(): Promise<Record<string, string>> {
  if (!resources.getInfoWithPath('npc-voices', JsonAsset)) return Promise.resolve({});
  voiceIndex ??= new Promise((resolve, reject) => {
    resources.load('npc-voices', JsonAsset, (error, asset) => error ? reject(error) : resolve(asset.json as Record<string, string>));
  });
  const pending = voiceIndex;
  void pending.catch(() => { if (voiceIndex === pending) voiceIndex = undefined; });
  return pending;
}

export function fetchVoiceMotion(): Promise<Record<string, VoiceTiming> | undefined> {
  const profile = () => new Promise<Record<string, VoiceTiming> | undefined>((resolve) => {
    resources.load('first-person/voice-motion', JsonAsset, (error, asset) => {
      resolve(error ? undefined : asset.json as Record<string, VoiceTiming>);
    });
  });
  voiceMotion ??= Promise.all([profile(), fetchVoiceIndex()]).then(([motion, index]) => {
    if (!motion) return;
    const result = { ...motion };
    for (const [id, path] of Object.entries(index)) {
      const timing = motion[path.split('/')[1]];
      if (timing) result[id] = timing;
    }
    return result;
  }).catch(() => undefined);
  const pending = voiceMotion;
  void pending.then((motion) => { if (!motion && voiceMotion === pending) voiceMotion = undefined; });
  return pending;
}

export function fetchCatalog(): Promise<Catalog> {
  return loadBundle('catalog').then((bundle) => new Promise((resolve, reject) => {
    bundle.load('catalog', JsonAsset, (error, asset) => error ? reject(error) : resolve(asset.json as Catalog));
  }));
}

export function loadBundle(name?: string): Promise<AssetManager.Bundle> {
  if (!name) return Promise.resolve(resources);
  const existing = loading.get(name);
  if (existing) return existing;
  const pending = new Promise<AssetManager.Bundle>((resolve, reject) => {
    assetManager.loadBundle(name, (error, bundle) => error ? reject(error) : resolve(bundle));
  });
  loading.set(name, pending);
  void pending.catch(() => loading.delete(name));
  return pending;
}

export async function fetchScene(level: Level, id: number): Promise<Scene> {
  const name = contentBundle(level, id);
  const bundle = await loadBundle(name);
  const path = `${name ? '' : 'levels/'}${level}_${String(id).padStart(2, '0')}`;
  return new Promise((resolve, reject) => {
    bundle.load(path, JsonAsset, (error, asset) => error ? reject(error) : resolve(asset.json as Scene));
  });
}

function loadClip(bundleName: string, audio: string): Promise<AudioClip> {
  return loadBundle(bundleName).then((bundle) => new Promise((resolve, reject) => {
    if (!bundle.getInfoWithPath(audio, AudioClip)) { reject(new Error('No full voice recording.')); return; }
    bundle.load(audio, AudioClip,
      (error, clip) => error ? reject(error) : resolve(clip));
  }));
}

export async function fetchVoice(audio: string): Promise<AudioClip> {
  const address = (await fetchVoiceIndex())[audio];
  if (address) {
    const [bundle, clip] = address.split('/');
    return loadClip(bundle, clip);
  }
  const { eqgVoiceAliases } = globalThis as typeof globalThis & { eqgVoiceAliases?: Record<string, string> };
  audio = eqgVoiceAliases?.[audio] ?? audio;
  if (audio.startsWith('cue:')) return loadClip('cast', `voice/${audio.slice(4)}`);
  const [level, stage] = audio.split('_');
  if (!LEVELS.includes(level as Level)) throw new Error('Invalid voice asset.');
  return loadClip(contentBundle(level as Level, Number(stage)) ?? 'voice_core', audio);
}
