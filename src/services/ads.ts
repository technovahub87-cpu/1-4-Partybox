import { useEffect, useState } from 'react';

export const ADMOB_CONFIG = {
  provider: 'admob',
  appId: 'ca-app-pub-3360182976868388~7864244112',
  bannerUnitId: 'ca-app-pub-3360182976868388/2883555184',
  interstitialUnitId: 'ca-app-pub-3360182976868388/4452446862',
  rewardedUnitId: 'ca-app-pub-3360182976868388/3494588415',
} as const;

export type BannerScreen = 'MAIN' | 'PLAYER_SELECT' | 'LOBBY';

export type RewardedPlacement =
  | 'bonus_trophy'
  | 'party_bonus_point'
  | 'rematch_boost';

export type InterstitialReason =
  | 'match_complete_exit'
  | 'match_complete_next'
  | 'party_cup_complete';

export type RewardedStatus = 'rewarded' | 'dismissed' | 'no_fill' | 'unavailable';

export interface RewardedResult {
  status: RewardedStatus;
  placement: RewardedPlacement;
  rewardType?: string;
  rewardAmount?: number;
}

export interface InterstitialResult {
  shown: boolean;
  reason: 'shown' | 'cooldown' | 'frequency_cap' | 'no_bridge' | 'no_fill' | 'not_ready' | 'error';
}

export interface BannerState {
  visible: boolean;
  screen: BannerScreen | null;
  position: 'top' | 'bottom';
  heightPx: number;
  nativeActive: boolean;
}

export interface NativeBannerOptions {
  screen: BannerScreen;
  position: 'top' | 'bottom';
  adUnitId: string;
  appId: string;
}

export interface NativeInterstitialOptions {
  reason: InterstitialReason;
  adUnitId: string;
  appId: string;
}

export interface NativeRewardedOptions {
  placement: RewardedPlacement;
  adUnitId: string;
  appId: string;
}

export interface NativeAdBridge {
  initialize?: (options: { appId: string }) => Promise<void> | void;
  isReady?: () => boolean;
  showBanner?: (
    options: NativeBannerOptions
  ) => Promise<{ heightPx?: number } | void> | { heightPx?: number } | void;
  hideBanner?: () => Promise<void> | void;
  isInterstitialReady?: () => boolean;
  showInterstitial?: (
    options: NativeInterstitialOptions
  ) => Promise<{ shown: boolean; reason?: 'no_fill' | 'error' }>;
  isRewardedReady?: () => boolean;
  showRewarded?: (options: NativeRewardedOptions) => Promise<RewardedResult>;
}

interface CapacitorAdMobPlugin {
  initialize?: (options?: Record<string, unknown>) => Promise<void>;
  showBanner?: (options: Record<string, unknown>) => Promise<void>;
  hideBanner?: () => Promise<void>;
  prepareInterstitial?: (options: Record<string, unknown>) => Promise<void>;
  showInterstitial?: () => Promise<void>;
  prepareRewardVideoAd?: (options: Record<string, unknown>) => Promise<void>;
  showRewardVideoAd?: () => Promise<{ type?: string; amount?: number } | void>;
}

declare global {
  interface Window {
    __PARTYBOX_NATIVE_ADS__?: NativeAdBridge;
    AndroidAds?: NativeAdBridge;
    Capacitor?: {
      isNativePlatform?: () => boolean;
      Plugins?: {
        AdMob?: CapacitorAdMobPlugin;
      };
    };
  }
}

const INTERSTITIAL_COOLDOWN_MS = 90_000;
const MATCHES_BETWEEN_INTERSTITIALS = 2;
const DEFAULT_NATIVE_BANNER_HEIGHT_PX = 56;
const BANNER_CALL_TIMEOUT_MS = 4_000;
const INTERSTITIAL_CALL_TIMEOUT_MS = 15_000;
const REWARDED_CALL_TIMEOUT_MS = 45_000;

const INITIAL_BANNER_STATE: BannerState = {
  visible: false,
  screen: null,
  position: 'bottom',
  heightPx: 0,
  nativeActive: false,
};

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, fallbackValue: T): Promise<T> {
  return new Promise<T>((resolve) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(fallbackValue);
      }
    }, timeoutMs);

    promise
      .then((value) => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve(value);
        }
      })
      .catch(() => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve(fallbackValue);
        }
      });
  });
}

function createCapacitorAdMobAdapter(plugin: CapacitorAdMobPlugin): NativeAdBridge {
  let initialized = false;

  const ensureInit = async () => {
    if (initialized) return;
    initialized = true;
    try {
      await plugin.initialize?.({
        initializeForTesting: false,
      });
    } catch {
      // Safe no-op if SDK init fails or already initialized
    }
  };

  return {
    initialize: async () => {
      await ensureInit();
    },
    isReady: () => Boolean(plugin.showBanner || plugin.showInterstitial || plugin.showRewardVideoAd),
    showBanner: async ({ position, adUnitId }) => {
      await ensureInit();
      if (!plugin.showBanner) return;
      await plugin.showBanner({
        adId: adUnitId,
        position: position === 'top' ? 'TOP_CENTER' : 'BOTTOM_CENTER',
        margin: 0,
        isTesting: false,
      });
      return { heightPx: DEFAULT_NATIVE_BANNER_HEIGHT_PX };
    },
    hideBanner: async () => {
      if (!plugin.hideBanner) return;
      await plugin.hideBanner();
    },
    isInterstitialReady: () => Boolean(plugin.showInterstitial),
    showInterstitial: async ({ adUnitId }) => {
      await ensureInit();
      if (!plugin.prepareInterstitial || !plugin.showInterstitial) {
        return { shown: false, reason: 'no_fill' };
      }
      try {
        await plugin.prepareInterstitial({ adId: adUnitId, isTesting: false });
        await plugin.showInterstitial();
        return { shown: true };
      } catch {
        return { shown: false, reason: 'error' };
      }
    },
    isRewardedReady: () => Boolean(plugin.showRewardVideoAd),
    showRewarded: async ({ placement, adUnitId }) => {
      await ensureInit();
      if (!plugin.prepareRewardVideoAd || !plugin.showRewardVideoAd) {
        return { status: 'unavailable', placement };
      }
      try {
        await plugin.prepareRewardVideoAd({ adId: adUnitId, isTesting: false });
        const reward = await plugin.showRewardVideoAd();
        if (reward && (reward.amount === undefined || reward.amount > 0)) {
          return {
            status: 'rewarded',
            placement,
            rewardType: reward.type ?? 'trophy',
            rewardAmount: reward.amount ?? 1,
          };
        }
        return { status: 'dismissed', placement };
      } catch {
        return { status: 'unavailable', placement };
      }
    },
  };
}

class AdController {
  private bridge: NativeAdBridge | null = null;
  private initialized = false;
  private bannerState: BannerState = { ...INITIAL_BANNER_STATE };
  private listeners = new Set<(state: BannerState) => void>();
  private completedMatchesCount = 0;
  private matchesSinceLastInterstitial = 0;
  private lastInterstitialAt = 0;
  private currentMatchCompleted = false;
  private interstitialInFlight = false;
  private rewardedInFlight = false;

  public getAdMobConfig() {
    return ADMOB_CONFIG;
  }

  private resolveBridge(): NativeAdBridge | null {
    if (this.bridge) return this.bridge;
    if (typeof window !== 'undefined') {
      const explicitBridge = window.__PARTYBOX_NATIVE_ADS__ ?? window.AndroidAds ?? null;
      if (explicitBridge) {
        this.bridge = explicitBridge;
        this.safeInitializeBridge(explicitBridge);
        return explicitBridge;
      }

      const capAdMob = window.Capacitor?.Plugins?.AdMob;
      const isNativeCap = window.Capacitor?.isNativePlatform
        ? window.Capacitor.isNativePlatform()
        : Boolean(capAdMob);
      if (capAdMob && isNativeCap) {
        const adapter = createCapacitorAdMobAdapter(capAdMob);
        this.bridge = adapter;
        this.safeInitializeBridge(adapter);
        return adapter;
      }
    }
    return null;
  }

  private safeInitializeBridge(bridge: NativeAdBridge): void {
    if (this.initialized || !bridge.initialize) return;
    this.initialized = true;
    try {
      const res = bridge.initialize({ appId: ADMOB_CONFIG.appId });
      if (res && typeof (res as Promise<void>).catch === 'function') {
        void (res as Promise<void>).catch(() => {
          // Ignore async SDK init errors safely
        });
      }
    } catch {
      // Ignore sync SDK init errors safely
    }
  }

  public registerNativeBridge(bridge: NativeAdBridge | null): void {
    this.bridge = bridge;
    this.initialized = false;
    if (bridge) {
      this.safeInitializeBridge(bridge);
    }
    if (this.bannerState.screen) {
      this.setBannerPlacement(this.bannerState.screen, true);
    } else {
      this.hideBanner();
    }
  }

  public hasNativeBridge(): boolean {
    try {
      const bridge = this.resolveBridge();
      if (!bridge) return false;
      return bridge.isReady ? Boolean(bridge.isReady()) : true;
    } catch {
      return false;
    }
  }

  public getBannerState(): BannerState {
    return this.bannerState;
  }

  public subscribeBannerState(listener: (state: BannerState) => void): () => void {
    this.listeners.add(listener);
    try {
      listener(this.bannerState);
    } catch {
      // Ignore subscriber render error
    }
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitBannerState(next: BannerState): void {
    if (
      next.visible === this.bannerState.visible &&
      next.screen === this.bannerState.screen &&
      next.position === this.bannerState.position &&
      next.heightPx === this.bannerState.heightPx &&
      next.nativeActive === this.bannerState.nativeActive
    ) {
      return;
    }
    this.bannerState = next;
    this.listeners.forEach((fn) => {
      try {
        fn(next);
      } catch {
        // Ignore subscriber error
      }
    });
  }

  /**
   * Show or hide the AdMob Banner strictly on menu/mode/lobby screens.
   * Never active during SPLASH, active gameplay (PLAYING), or blocking modals.
   */
  public setBannerPlacement(screen: BannerScreen | null, allowed = true): void {
    if (!screen || !allowed) {
      this.hideBanner();
      return;
    }

    // Keep native banners below app content on every screen; a top banner can cover Android status icons.
    const position: 'top' | 'bottom' = 'bottom';
    let bridge: NativeAdBridge | null = null;
    let nativeReady = false;

    try {
      bridge = this.resolveBridge();
      nativeReady = Boolean(
        bridge && (bridge.isReady ? bridge.isReady() : true) && bridge.showBanner
      );
    } catch {
      nativeReady = false;
    }

    if (!nativeReady || !bridge?.showBanner) {
      // Safe web/preview fallback: no fake banner placeholders or empty banner gaps
      this.emitBannerState({
        visible: false,
        screen,
        position,
        heightPx: 0,
        nativeActive: false,
      });
      return;
    }

    try {
      const result = bridge.showBanner({
        screen,
        position,
        adUnitId: ADMOB_CONFIG.bannerUnitId,
        appId: ADMOB_CONFIG.appId,
      });

      if (result && typeof (result as Promise<unknown>).then === 'function') {
        const safePromise = withTimeout<{ heightPx?: number } | void | null>(
          result as Promise<{ heightPx?: number } | void>,
          BANNER_CALL_TIMEOUT_MS,
          null
        );
        void safePromise.then((res) => {
          if (res === null) {
            this.emitBannerState({ ...INITIAL_BANNER_STATE });
            return;
          }
          this.emitBannerState({
            visible: true,
            screen,
            position,
            heightPx: res?.heightPx ?? DEFAULT_NATIVE_BANNER_HEIGHT_PX,
            nativeActive: true,
          });
        });
      } else {
        const syncRes = result as { heightPx?: number } | void;
        this.emitBannerState({
          visible: true,
          screen,
          position,
          heightPx: syncRes?.heightPx ?? DEFAULT_NATIVE_BANNER_HEIGHT_PX,
          nativeActive: true,
        });
      }
    } catch {
      this.emitBannerState({ ...INITIAL_BANNER_STATE });
    }
  }

  public hideBanner(): void {
    try {
      const bridge = this.resolveBridge();
      if (bridge?.hideBanner) {
        const res = bridge.hideBanner();
        if (res && typeof (res as Promise<void>).catch === 'function') {
          void (res as Promise<void>).catch(() => {
            // Ignore async banner hide error
          });
        }
      }
    } catch {
      // Ignore bridge cleanup error
    }
    this.emitBannerState({ ...INITIAL_BANNER_STATE });
  }

  /**
   * Marks the start of a fresh gameplay round so premature exits never trigger interstitials.
   */
  public markMatchStarted(): void {
    this.currentMatchCompleted = false;
  }

  /**
   * Records a genuinely completed match/round.
   */
  public recordMatchCompleted(): void {
    if (this.currentMatchCompleted) return;
    this.currentMatchCompleted = true;
    this.completedMatchesCount += 1;
    this.matchesSinceLastInterstitial += 1;
  }

  /**
   * Triggers an AdMob Interstitial ONLY at a natural post-match break point,
   * subject to minimum match count, cooldown, and safe timeout protection.
   */
  public async maybeShowPostMatchInterstitial(
    reason: InterstitialReason
  ): Promise<InterstitialResult> {
    if (!this.currentMatchCompleted) {
      return { shown: false, reason: 'not_ready' };
    }

    if (this.interstitialInFlight || this.rewardedInFlight) {
      return { shown: false, reason: 'cooldown' };
    }

    if (this.matchesSinceLastInterstitial < MATCHES_BETWEEN_INTERSTITIALS) {
      return { shown: false, reason: 'frequency_cap' };
    }

    const now = Date.now();
    if (this.lastInterstitialAt > 0 && now - this.lastInterstitialAt < INTERSTITIAL_COOLDOWN_MS) {
      return { shown: false, reason: 'cooldown' };
    }

    let bridge: NativeAdBridge | null = null;
    try {
      bridge = this.resolveBridge();
      if (!bridge?.showInterstitial || (bridge.isReady && !bridge.isReady())) {
        return { shown: false, reason: 'no_bridge' };
      }

      if (bridge.isInterstitialReady && !bridge.isInterstitialReady()) {
        return { shown: false, reason: 'no_fill' };
      }
    } catch {
      return { shown: false, reason: 'error' };
    }

    this.interstitialInFlight = true;
    try {
      const outcome = await withTimeout<{ shown: boolean; reason?: 'no_fill' | 'error' }>(
        Promise.resolve(
          bridge.showInterstitial({
            reason,
            adUnitId: ADMOB_CONFIG.interstitialUnitId,
            appId: ADMOB_CONFIG.appId,
          })
        ),
        INTERSTITIAL_CALL_TIMEOUT_MS,
        { shown: false, reason: 'error' }
      );

      if (outcome.shown) {
        this.lastInterstitialAt = Date.now();
        this.matchesSinceLastInterstitial = 0;
        this.currentMatchCompleted = false;
        return { shown: true, reason: 'shown' };
      }
      return {
        shown: false,
        reason: outcome.reason === 'error' ? 'error' : 'no_fill',
      };
    } catch {
      return { shown: false, reason: 'error' };
    } finally {
      this.interstitialInFlight = false;
    }
  }

  /**
   * Returns true only when a native AdMob rewarded ad bridge is loaded & ready for opt-in.
   */
  public canShowRewarded(): boolean {
    try {
      const bridge = this.resolveBridge();
      if (!bridge?.showRewarded) return false;
      if (bridge.isReady && !bridge.isReady()) return false;
      return bridge.isRewardedReady ? Boolean(bridge.isRewardedReady()) : true;
    } catch {
      return false;
    }
  }

  /**
   * Strict user opt-in AdMob Rewarded trigger.
   * Grants reward ONLY inside the completion callback when status === 'rewarded'.
   */
  public async requestRewardedAd(
    placement: RewardedPlacement,
    onRewardEarned: (result: RewardedResult) => void
  ): Promise<RewardedResult> {
    if (this.rewardedInFlight) {
      return { status: 'unavailable', placement };
    }

    let bridge: NativeAdBridge | null = null;
    try {
      bridge = this.resolveBridge();
      if (!bridge?.showRewarded || (bridge.isReady && !bridge.isReady())) {
        return { status: 'unavailable', placement };
      }

      if (bridge.isRewardedReady && !bridge.isRewardedReady()) {
        return { status: 'no_fill', placement };
      }
    } catch {
      return { status: 'unavailable', placement };
    }

    this.rewardedInFlight = true;
    try {
      const result = await withTimeout<RewardedResult>(
        Promise.resolve(
          bridge.showRewarded({
            placement,
            adUnitId: ADMOB_CONFIG.rewardedUnitId,
            appId: ADMOB_CONFIG.appId,
          })
        ),
        REWARDED_CALL_TIMEOUT_MS,
        { status: 'unavailable', placement }
      );

      if (result.status === 'rewarded') {
        try {
          onRewardEarned(result);
        } catch {
          // Never allow reward callback issues to crash game state
        }
      }
      return result;
    } catch {
      return { status: 'unavailable', placement };
    } finally {
      this.rewardedInFlight = false;
    }
  }

  public getSessionStats(): {
    completedMatchesCount: number;
    matchesSinceLastInterstitial: number;
  } {
    return {
      completedMatchesCount: this.completedMatchesCount,
      matchesSinceLastInterstitial: this.matchesSinceLastInterstitial,
    };
  }
}

export const adController = new AdController();

export function useAdBannerState(): BannerState {
  const [state, setState] = useState<BannerState>(() => adController.getBannerState());

  useEffect(() => {
    return adController.subscribeBannerState(setState);
  }, []);

  return state;
}
