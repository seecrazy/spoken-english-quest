interface OpenContext {
  postMessage(value: object): void;
}
interface Ad {
  show(): Promise<void>;
  load(): Promise<void>;
  onClose(listener: (event: { isEnded: boolean }) => void): void;
  offClose(listener: (event: { isEnded: boolean }) => void): void;
}
interface WechatSocial {
  getLaunchOptionsSync?(): { query?: Record<string, string> };
  shareAppMessage?(options: { title: string; query: string; imageUrl?: string }): void;
  getOpenDataContext?(): OpenContext;
  setUserCloudStorage?(options: { KVDataList: { key: string; value: string }[] }): void;
  createRewardedVideoAd?(options: { adUnitId: string }): Ad;
}
declare const wx: WechatSocial | undefined;
declare const GameGlobal: { eqgPlatform?: Options } | undefined;
interface Options {
  recognition?: boolean;
  rankings?: boolean;
  rewardAdUnit?: string;
}
function api(): WechatSocial | undefined { return typeof wx === 'undefined' ? undefined : wx; }
export function wechatOptions(): Options {
  return typeof GameGlobal === 'undefined' ? {} : GameGlobal.eqgPlatform ?? {};
}
export function launchQuery(): Record<string, string> {
  const native = api()?.getLaunchOptionsSync?.().query;
  if (native) return native;
  const query: Record<string, string> = {};
  if (typeof location !== 'undefined') {
    new URLSearchParams(location.search).forEach((value, key) => { query[key] = value; });
  }
  return query;
}
export function share(title: string, query: string): boolean {
  const host = api();
  if (host?.shareAppMessage) { host.shareAppMessage({ title, query, imageUrl: 'share.jpg' }); return true; }
  if (typeof navigator !== 'undefined' && navigator.share && typeof location !== 'undefined') {
    const url = new URL(location.href);
    url.search = query;
    void navigator.share({ title, url: url.href }).catch(() => {});
    return true;
  }
  return false;
}
export function rankingContext(): OpenContext | undefined {
  return wechatOptions().rankings ? api()?.getOpenDataContext?.() : undefined;
}
export function publishRank(stars: number, variants: number, highest: string): void {
  if (!wechatOptions().rankings) return;
  api()?.setUserCloudStorage?.({ KVDataList: Object.entries({ eqgStars: stars, eqgVariants: variants, eqgHighest: highest })
    .map(([key, value]) => ({ key, value: String(value) })) });
}
let ad: Ad | undefined;
let playing = false;
export function supportsReward(): boolean {
  return Boolean(wechatOptions().rewardAdUnit && api()?.createRewardedVideoAd);
}
export async function reward(): Promise<boolean> {
  if (!supportsReward() || playing) return false;
  try {
    ad ??= api()!.createRewardedVideoAd!({ adUnitId: wechatOptions().rewardAdUnit! });
    playing = true;
    const video = ad;
    return await new Promise<boolean>((resolve) => {
      const finish = (event: { isEnded: boolean }) => {
        video.offClose(finish);
        resolve(event.isEnded === true);
      };
      video.onClose(finish);
      void video.show().catch(() => video.load().then(() => video.show())).catch(() => finish({ isEnded: false }));
    });
  } catch {
    return false;
  } finally {
    playing = false;
  }
}
