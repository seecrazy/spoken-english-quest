import { assetManager, AudioClip, JsonAsset, resources } from 'cc';
import type { AssetManager } from 'cc';
import { contentBundle } from '../domain/asset-layout';
import { LEVELS } from '../domain/model';
import type { Catalog, Level, Scene } from '../domain/model';
import type { VoiceTiming } from '../domain/mission/performance';

const loading = new Map<string, Promise<AssetManager.Bundle>>();
let voiceMotion: Promise<Record<string, VoiceTiming> | undefined> | undefined;

export function fetchVoiceMotion(): Promise<Record<string, VoiceTiming> | undefined> {
  voiceMotion ??= new Promise((resolve) => {
    resources.load('first-person/voice-motion', JsonAsset, (error, asset) => {
      if (error) voiceMotion = undefined;
      resolve(error ? undefined : asset.json as Record<string, VoiceTiming>);
    });
  });
  return voiceMotion;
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

export function fetchClip(level: Level, id: number, audio: string): Promise<AudioClip> {
  const name = contentBundle(level, id) ?? 'voice_core';
  return loadBundle(name).then((bundle) => new Promise((resolve, reject) => {
    if (!bundle.getInfoWithPath(audio, AudioClip)) { reject(new Error('No full voice recording.')); return; }
    bundle.load(audio, AudioClip,
      (error, clip) => error ? reject(error) : resolve(clip));
  }));
}

export function fetchVoice(audio: string): Promise<AudioClip> {
  if (audio.startsWith('cue:')) return loadBundle('cast').then((bundle) => new Promise((resolve, reject) => {
    const path = `voice/${audio.slice(4)}`;
    if (!bundle.getInfoWithPath(path, AudioClip)) { reject(new Error('No full voice recording.')); return; }
    bundle.load(path, AudioClip, (error, clip) => error ? reject(error) : resolve(clip));
  }));
  const [level, stage] = audio.split('_');
  if (!LEVELS.includes(level as Level)) return Promise.reject(new Error('Invalid voice asset.'));
  return fetchClip(level as Level, Number(stage), audio);
}
