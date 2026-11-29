import type { History } from './dialog';
import { LEVELS, STAGES_PER_LEVEL, validStage } from './model';
import type { Level } from './model';
import { sceneKey } from './session';
import type { Checkpoint, Stars } from './session';
import type { LookSensitivity } from './mission/first-person';

export const STORAGE_KEY = 'eqg_progress_v1';
export interface Settings {
  recordMode: 'hold' | 'toggle';
  sound: boolean;
  reducedMotion?: boolean;
  presentation?: 'first-person' | 'overview';
  lookSensitivity?: LookSensitivity;
}
export interface Engagement {
  day: number;
  streak: number;
  hints: number;
  weeklyWeek?: number;
  weeklyBest?: Stars;
}
interface SaveData {
  version: 2;
  histories: Record<string, History>;
  settings: Settings;
  resume?: Checkpoint;
  engagement?: Engagement;
  taskClears?: Record<string, true>;
  legacyAccess?: Level[];
}
interface Storage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export class Progress {
  private data: SaveData = { version: 2, histories: {}, settings: { recordMode: 'hold', sound: true } };
  storageFailed = false;
  private readonly storage: Storage;

  constructor(storage: Storage) {
    this.storage = storage;
    try {
      const raw = storage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<Omit<SaveData, 'version'>> & { version?: number };
        if (saved.version === 1 || saved.version === 2) {
          for (const level of LEVELS) {
            for (let id = 1; id <= STAGES_PER_LEVEL[level]; id++) this.loadHistory(saved.histories, sceneKey(level, id));
          }
          this.data.settings = {
            recordMode: saved.settings?.recordMode === 'toggle' ? 'toggle' : 'hold',
            sound: saved.settings?.sound !== false,
            reducedMotion: typeof saved.settings?.reducedMotion === 'boolean' ? saved.settings.reducedMotion : undefined,
            presentation: saved.settings?.presentation === 'overview' || saved.settings?.presentation === 'first-person'
              ? saved.settings.presentation : undefined,
            lookSensitivity: saved.settings?.lookSensitivity === 'slow' || saved.settings?.lookSensitivity === 'normal'
              || saved.settings?.lookSensitivity === 'fast' ? saved.settings.lookSensitivity : undefined,
          };
          if (saved.engagement && Number.isInteger(saved.engagement.day)) {
            const point = saved.engagement;
            this.data.engagement = {
              day: point.day, streak: Math.max(1, Math.min(999, point.streak || 1)),
              hints: Math.max(0, Math.min(99, point.hints || 0)),
              weeklyWeek: Number.isInteger(point.weeklyWeek) ? point.weeklyWeek : undefined,
              weeklyBest: [1, 2, 3].includes(point.weeklyBest ?? 0) ? point.weeklyBest : undefined,
            };
          }
          if (saved.taskClears && typeof saved.taskClears === 'object') {
            this.data.taskClears = {};
            for (const [key, cleared] of Object.entries(saved.taskClears)) {
              const match = /^([A-C][12])_([1-9]\d{0,2})$/.exec(key);
              if (match && validStage(match[1] as Level, Number(match[2])) && cleared === true) this.data.taskClears[key] = true;
            }
          }
          if (saved.resume && (saved.resume.node === null || typeof saved.resume.node === 'string') &&
            typeof saved.resume.variant === 'string') this.data.resume = saved.resume;
          if (saved.version === 1) {
            this.data.legacyAccess = LEVELS.filter((_, index) => index > 2 && LEVELS.slice(0, index).every((tier) =>
              Array.from({ length: 20 }, (_, stage) => stage + 1).every((stage) => this.cleared(tier, stage))));
          } else if (Array.isArray(saved.legacyAccess)) {
            this.data.legacyAccess = saved.legacyAccess.filter((tier) => LEVELS.includes(tier));
          }
        }
      }
    } catch {
      this.storageFailed = true;
    }
  }

  get settings(): Settings { return { ...this.data.settings }; }
  setSettings(settings: Settings): void { this.data.settings = { ...settings }; this.save(); }
  get resume(): Checkpoint | undefined { return this.data.resume; }

  history(level: Level, id: number): History {
    const history = this.data.histories[sceneKey(level, id)];
    return { cleared: { ...history?.cleared }, lastVariant: history?.lastVariant };
  }

  stars(level: Level, id: number): number {
    return Math.max(0, ...Object.values(this.history(level, id).cleared));
  }

  unlocked(level: Level, id: number): boolean {
    if (!validStage(level, id)) return false;
    const preceding = LEVELS.slice(0, LEVELS.indexOf(level));
    const previousTiers = this.data.legacyAccess?.includes(level) || preceding.every((earlier) =>
      Array.from({ length: STAGES_PER_LEVEL[earlier] }, (_, index) => index + 1).every((index) => this.cleared(earlier, index)));
    return previousTiers && Array.from({ length: id - 1 }, (_, index) => index + 1).every((index) => this.cleared(level, index));
  }

  private cleared(tier: Level, stage: number): boolean {
    return this.stars(tier, stage) > 0 || this.data.taskClears?.[sceneKey(tier, stage)] === true;
  }

  completeMission(level: Level, id: number): void {
    if (!this.unlocked(level, id)) return;
    (this.data.taskClears ??= {})[sceneKey(level, id)] = true;
    this.save();
  }

  checkpoint(value: Checkpoint): void {
    this.data.resume = value;
    this.save();
  }

  clearCheckpoint(): void {
    delete this.data.resume;
    this.save();
  }

  complete(level: Level, id: number, variant: string, stars: Stars): void {
    if (!this.unlocked(level, id)) return;
    const history = this.history(level, id);
    history.cleared[variant] = Math.max(stars, history.cleared[variant] ?? 0);
    history.lastVariant = variant;
    this.data.histories[sceneKey(level, id)] = history;
    delete this.data.resume;
    this.save();
  }

  totals(): { cleared: number; stars: number; variants: number; highest: Level } {
    let cleared = 0, stars = 0, variants = 0;
    let highest: Level = 'A1';
    for (const level of LEVELS) {
      for (let id = 1; id <= STAGES_PER_LEVEL[level]; id++) {
        const history = this.history(level, id);
        const points = Object.values(history.cleared);
        if (!points.length && this.data.taskClears?.[sceneKey(level, id)] !== true) continue;
        highest = level;
        cleared++;
        stars += Math.max(0, ...points);
        variants += points.length;
      }
    }
    return { cleared, stars, variants, highest };
  }

  visit(now = Date.now()): Engagement {
    const date = new Date(now);
    const day = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
    const current = this.data.engagement;
    if (!current || day > current.day) {
      this.data.engagement = {
        ...current, day, streak: current && day === current.day + 1 ? current.streak + 1 : 1,
        hints: Math.min(99, (current?.hints ?? 0) + 1),
      };
      this.save();
    }
    return { ...this.data.engagement! };
  }

  spendHint(): boolean {
    if (this.visit().hints <= 0 || !this.data.engagement) return false;
    this.data.engagement.hints--;
    this.save();
    return true;
  }

  completeWeekly(week: number, stars: Stars): void {
    this.visit();
    const current = this.data.engagement!;
    current.weeklyBest = (current.weeklyWeek === week ? Math.max(current.weeklyBest ?? 0, stars) : stars) as Stars;
    current.weeklyWeek = week;
    this.save();
  }

  private loadHistory(histories: SaveData['histories'] | undefined, key: string): void {
    const history = histories?.[key];
    if (!history?.cleared || typeof history.cleared !== 'object') return;
    const cleared: History['cleared'] = {};
    const [level, number] = key.split('_');
    const prefix = `${level}_${number.padStart(2, '0')}_`;
    for (const [id, stars] of Object.entries(history.cleared)) {
      if (id.startsWith(prefix) && /^[A-C]$/.test(id.slice(prefix.length)) && Number.isInteger(stars) && stars >= 1 && stars <= 3) {
        cleared[id] = stars;
      }
    }
    this.data.histories[key] = {
      cleared, lastVariant: typeof history.lastVariant === 'string' ? history.lastVariant : undefined,
    };
  }

  private save(): void {
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(this.data));
      this.storageFailed = false;
    } catch {
      this.storageFailed = true;
    }
  }
}
