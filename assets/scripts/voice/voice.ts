import type { VoiceSample } from '../domain/model';

interface RecognitionResult {
  isFinal?: boolean;
  0: { transcript: string };
}
interface BrowserRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart?: () => void;
  onresult?: (event: { results: ArrayLike<RecognitionResult> }) => void;
  onerror?: (event: { error: string }) => void;
  onend?: () => void;
  start(): void;
  stop(): void;
  abort(): void;
}
interface WechatResult { result?: string; duration?: number; tempFilePath?: string }
interface WechatRecognition {
  onStart?: () => void;
  onStop?: (result: WechatResult) => void;
  onError?: () => void;
  start(options: { lang: string; duration: number }): void;
  stop(): void;
}
interface WechatRecorder {
  onStart(callback: () => void): void;
  onStop(callback: (result: WechatResult) => void): void;
  onError(callback: () => void): void;
  onInterruptionBegin?(callback: () => void): void;
  start(options: Record<string, unknown>): void;
  stop(): void;
}
interface Wechat {
  getRecorderManager?(): WechatRecorder;
  onHide?(callback: () => void): void;
  offHide?(callback: () => void): void;
  onShow?(callback: () => void): void;
  offShow?(callback: () => void): void;
  getFileSystemManager?(): { unlink(options: { filePath: string; fail(): void }): void };
  authorize?(options: { scope: string; success(): void; fail(): void }): void;
  openSetting?(): void;
}
declare const requirePlugin: undefined | ((name: string) => { getRecordRecognitionManager(): WechatRecognition });
declare const wx: Wechat | undefined;

function platform(): Wechat | undefined {
  return typeof wx === 'undefined' ? undefined : wx;
}

export function onSuspended(callback: () => void, resumed?: () => void): () => void {
  const api = platform();
  if (api?.onHide) {
    api.onHide(callback);
    if (resumed) api.onShow?.(resumed);
    return () => {
      api.offHide?.(callback);
      if (resumed) api.offShow?.(resumed);
    };
  }
  if (typeof document === 'undefined') return () => {};
  const handle = () => { if (document.hidden) callback(); else resumed?.(); };
  document.addEventListener('visibilitychange', handle);
  return () => document.removeEventListener('visibilitychange', handle);
}

export function openVoiceSettings(): boolean {
  const api = platform();
  if (!api?.openSetting) return false;
  api.openSetting();
  return true;
}

export type VoiceProvider = 'browser' | 'plugin' | 'record' | 'none';

export function heardReply(text: string): string {
  const cleaned = text.replace(/\p{Script=Han}+/gu, '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  return `Heard: “${cleaned.length > 105 ? cleaned.slice(0, 102) + '…' : cleaned}”`;
}

function recognitionMessage(error: string): string {
  switch (error) {
    case 'not-allowed': return 'Allow microphone access in your browser to keep playing.';
    case 'service-not-allowed': return 'This browser did not allow English speech recognition.';
    case 'audio-capture': return 'No working microphone was found. Check the selected input.';
    case 'network': return 'The speech recognition service could not be reached. Check your connection and try again.';
    case 'language-not-supported': return 'English speech recognition is unavailable in this browser.';
    default: return 'No speech was recognized. Wait for Listening, then speak and try again.';
  }
}
interface Active {
  onStarted(): void;
  limit: number;
  resolve(value: VoiceSample): void;
  reject(error: Error): void;
  timer: ReturnType<typeof setTimeout>;
  startedAt?: number;
  stoppedAt?: number;
  text: string;
  cancelled: boolean;
}

export class Voice {
  readonly provider: VoiceProvider;
  private active?: Active;
  private locked = false;
  private manager?: WechatRecognition | WechatRecorder;
  private browser?: BrowserRecognition;
  private BrowserApi?: new () => BrowserRecognition;

  constructor(enablePlugin = false) {
    const api = platform();
    if (api) {
      if (enablePlugin && typeof requirePlugin === 'function') {
        try {
          const manager = requirePlugin('WechatSI').getRecordRecognitionManager();
          manager.onStart = () => this.started(this.active);
          manager.onStop = (result) => this.finished(this.active, result);
          manager.onError = () => this.fail(this.active, 'Speech recognition is unavailable. Try again.');
          this.manager = manager;
          this.provider = 'plugin';
          return;
        } catch {
          // The AppID may not have access to WechatSI.
        }
      }
      const recorder = api.getRecorderManager?.();
      if (recorder) {
        recorder.onStart(() => this.started(this.active));
        recorder.onStop((result) => this.finished(this.active, result));
        recorder.onError(() => this.fail(this.active, 'Could not record. Check your microphone permission.'));
        recorder.onInterruptionBegin?.(() => this.cancel());
        this.manager = recorder;
      }
      this.provider = recorder ? 'record' : 'none';
      return;
    }
    const browserWindow = globalThis as typeof globalThis & {
      SpeechRecognition?: new () => BrowserRecognition;
      webkitSpeechRecognition?: new () => BrowserRecognition;
    };
    this.BrowserApi = browserWindow.SpeechRecognition ?? browserWindow.webkitSpeechRecognition;
    this.provider = this.BrowserApi ? 'browser' : 'none';
  }

  get canRecognize(): boolean { return this.provider === 'browser' || this.provider === 'plugin'; }
  get canRecord(): boolean { return this.provider !== 'none'; }

  requestAccess(): Promise<void> {
    const api = platform();
    if (!api?.authorize) return Promise.resolve();
    return new Promise((resolve, reject) => {
      api.authorize?.({ scope: 'scope.record', success: resolve,
        fail: () => reject(new Error('Allow microphone access in your device settings.')) });
    });
  }

  capture(limit: number, onStarted: () => void): Promise<VoiceSample> {
    if (!this.canRecord || this.locked || this.active) return Promise.reject(new Error('The microphone is busy or unavailable. Try again.'));
    let resolve!: Active['resolve'];
    let reject!: Active['reject'];
    const promise = new Promise<VoiceSample>((ok, bad) => { resolve = ok; reject = bad; });
    const active: Active = {
      onStarted, limit, resolve, reject, text: '', cancelled: false,
      timer: setTimeout(() => this.timeout(active), 7000),
    };
    this.active = active;
    try {
      if (this.BrowserApi) {
        const recognition = new this.BrowserApi();
        this.browser = recognition;
        recognition.lang = 'en-US';
        recognition.continuous = true;
        recognition.interimResults = false;
        recognition.onstart = () => this.started(active);
        recognition.onresult = ({ results }) => {
          active.text = Array.from(results).filter((result) => result.isFinal !== false)
            .map((result) => result[0].transcript).join(' ');
        };
        recognition.onerror = ({ error }) => {
          if (error === 'no-speech' && active.text.trim()) this.finished(active);
          else this.fail(active, recognitionMessage(error));
        };
        recognition.onend = () => this.finished(active);
        recognition.start();
      } else if (this.provider === 'plugin') {
        (this.manager as WechatRecognition).start({ lang: 'en_US', duration: limit * 1000 });
      } else {
        (this.manager as WechatRecorder).start({ duration: limit * 1000, format: 'mp3', sampleRate: 16000,
          numberOfChannels: 1, encodeBitRate: 48000 });
      }
    } catch {
      this.fail(active, 'Could not start the microphone.');
    }
    return promise;
  }

  stop(): void {
    const active = this.active;
    if (!active || active.stoppedAt !== undefined) return;
    active.stoppedAt = Date.now();
    if (active.startedAt !== undefined) this.finishInput(active);
  }

  cancel(): void {
    const active = this.active;
    if (!active || active.cancelled) return;
    active.cancelled = true;
    active.reject(new Error('Recording canceled.'));
    this.stop();
  }

  private started(active?: Active): void {
    if (!active || this.active !== active) return;
    active.startedAt = Date.now();
    if (active.stoppedAt !== undefined) this.finishInput(active);
    else {
      clearTimeout(active.timer);
      active.timer = setTimeout(() => this.timeout(active), active.limit * 1000 + 3500);
      active.onStarted();
    }
  }

  private finishInput(active: Active): void {
    clearTimeout(active.timer);
    active.timer = setTimeout(() => this.timeout(active), 10000);
    try {
      if (this.browser) {
        if (active.cancelled) this.browser.abort();
        else this.browser.stop();
      } else {
        this.manager?.stop();
      }
    } catch {
      this.timeout(active);
    }
  }

  private timeout(active: Active): void {
    if (this.active !== active) return;
    const recognition = this.browser;
    // The native singleton does not identify callbacks by capture. Keep a timed-out
    // instance unavailable until it reports that its previous capture has ended.
    this.locked = Boolean(this.manager);
    this.fail(active, active.stoppedAt === undefined ? 'The microphone timed out. Try again.'
      : 'Speech recognition timed out after recording. Check your connection and try again.');
    try {
      recognition?.abort();
      this.manager?.stop();
    } catch {
      // The platform may already have closed the capture.
    }
  }

  private finished(active?: Active, result?: WechatResult): void {
    if (result?.tempFilePath) {
      try { platform()?.getFileSystemManager?.().unlink({ filePath: result.tempFilePath, fail: () => {} }); }
      catch { /* Platform-managed temporary storage will expire. */ }
    }
    if (!active) { this.locked = false; return; }
    if (this.active !== active) return;
    this.reset(active);
    const elapsed = active.startedAt === undefined
      ? 0 : Math.max(0, ((active.stoppedAt ?? Date.now()) - active.startedAt) / 1000);
    const duration = result?.duration && this.provider === 'record' ? result.duration / 1000 : elapsed;
    active.resolve({ text: (result?.result ?? active.text).trim(), duration });
  }

  private fail(active: Active | undefined, message: string): void {
    if (!active) { this.locked = false; return; }
    if (this.active !== active) return;
    this.reset(active);
    active.reject(new Error(message));
  }

  private reset(active: Active): void {
    clearTimeout(active.timer);
    this.active = undefined;
    this.browser = undefined;
  }
}
