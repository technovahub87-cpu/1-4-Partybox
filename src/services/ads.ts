import { useEffect, useState } from 'react';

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

export interface NativeAdBridge {
  isReady?: () => boolean;
  showBanner?: (options: { screen: BannerScreen; position: 'top' | 'bottom' }) => Promise<{ heightPx?: number } | void> | { heightPx?: number } | void;
  hideBanner?: () => Promise<void> | void;
  isInterstitialReady?: () => boolean;
  showInterstitial?: (reason: InterstitialReason) => Promise<{ shown: boolean; reason?: 'no_fill' | 'error' }>;
  isRewardedReady?: () => boolean;
  showRewarded?: (placement: RewardedPlacement) => Promise<RewardedResult>;
}

declare global {
  interface Window {
    __PARTYBOX_NATIVE_ADS__?: NativeAdBridge;
    AndroidAds?: NativeAdBridge;
  }
}

const INTERSTITIAL_COOLDOWN_MS = 90_000;
const MATCHES_BETWEEN_INTERSTITIALS = 2;
const DEFAULT_NATIVE_BANNER_HEIGHT_PX = 56;

const INITIAL_BANNER_STATE: BannerState = {
  visible: false,
  screen: null,
  position: 'bottom',
  heightPx: 0,
  nativeActive: false,
};

class AdController {
  private bridge: NativeAdBridge | null = null;
  private bannerState: BannerState = { ...INITIAL_BANNER_STATE };
  private listeners = new Set<(state: BannerState) => void>();
  private completedMatchesCount = 0;
  private matchesSinceLastInterstitial = 0;
  private lastInterstitialAt = 0;
  private currentMatchCompleted = false;
  private interstitialInFlight = false;
  private rewardedInFlight = false;

  private resolveBridge(): NativeAdBridge | null {
    if (this.bridge) return this.bridge;
    if (typeof window !== 'undefined') {
      const globalBridge = window.__PARTYBOX_NATIVE_ADS__ ?? window.AndroidAds ?? null;
      if (globalBridge) {
        this.bridge = globalBridge;
        return globalBridge;
      }
    }
    return null;
  }

  public registerNativeBridge(bridge: NativeAdBridge | null): void {
    this.bridge = bridge;
    // Re-evaluate current banner visibility when a native bridge attaches or detaches
    if (this.bannerState.screen) {
      this.setBannerPlacement(this.bannerState.screen, true);
    } else {
      this.hideBanner();
    }
  }

  public hasNativeBridge(): boolean {
    const bridge = this.resolveBridge();
    if (!bridge) return false;
    return bridge.isReady ? bridge.isReady() : true;
  }

  public getBannerState(): BannerState {
    return this.bannerState;
  }

  public subscribeBannerState(listener: (state: BannerState) => void): () => void {
    this.listeners.add(listener);
    listener(this.bannerState);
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
    this.listeners.forEach((fn) => fn(next));
  }

  /**
   * Show or hide the banner strictly on menu/mode/lobby screens.
   * Never active during SPLASH, active gameplay (PLAYING), or blocking modals.
   */
  public setBannerPlacement(screen: BannerScreen | null, allowed = true): void {
    if (!screen || !allowed) {
      this.hideBanner();
      return;
    }

    // In Lobby, place banner at top or leave room cleanly above the bottom PlayerAvatarDock
    const position: 'top' | 'bottom' = screen === 'LOBBY' ? 'top' : 'bottom';
    const bridge = this.resolveBridge();
    const nativeReady = Boolean(bridge && (bridge.isReady ? bridge.isReady() : true) && bridge.showBanner);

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
      const result = bridge.showBanner({ screen, position });
      if (result && typeof (result as Promise<unknown>).then === 'function') {
        void (result as Promise<{ heightPx?: number } | void>)
          .then((res) => {
            this.emitBannerState({
              visible: true,
              screen,
              position,
              heightPx: res?.heightPx ?? DEFAULT_NATIVE_BANNER_HEIGHT_PX,
              nativeActive: true,
            });
          })
          .catch(() => {
            this.emitBannerState({ ...INITIAL_BANNER_STATE });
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
    const bridge = this.resolveBridge();
    if (bridge?.hideBanner) {
      try {
        void bridge.hideBanner();
      } catch {
        // Ignore bridge cleanup error
      }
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
   * Triggers an interstitial ONLY at a natural post-match break point,
   * subject to minimum match count and time cooldown.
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

    const bridge = this.resolveBridge();
    if (!bridge?.showInterstitial || (bridge.isReady && !bridge.isReady())) {
      return { shown: false, reason: 'no_bridge' };
    }

    if (bridge.isInterstitialReady && !bridge.isInterstitialReady()) {
      return { shown: false, reason: 'no_fill' };
    }

    this.interstitialInFlight = true;
    try {
      const outcome = await bridge.showInterstitial(reason);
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
   * Returns true only when a native rewarded ad bridge is loaded & ready for opt-in.
   */
  public canShowRewarded(): boolean {
    const bridge = this.resolveBridge();
    if (!bridge?.showRewarded) return false;
    if (bridge.isReady && !bridge.isReady()) return false;
    return bridge.isRewardedReady ? bridge.isRewardedReady() : true;
  }

  /**
   * Strict user opt-in rewarded ad trigger.
   * Grants reward ONLY inside the completion callback when status === 'rewarded'.
   */
  public async requestRewardedAd(
    placement: RewardedPlacement,
    onRewardEarned: (result: RewardedResult) => void
  ): Promise<RewardedResult> {
    if (this.rewardedInFlight) {
      return { status: 'unavailable', placement };
    }

    const bridge = this.resolveBridge();
    if (!bridge?.showRewarded || (bridge.isReady && !bridge.isReady())) {
      return { status: 'unavailable', placement };
    }

    if (bridge.isRewardedReady && !bridge.isRewardedReady()) {
      return { status: 'no_fill', placement };
    }

    this.rewardedInFlight = true;
    try {
      const result = await bridge.showRewarded(placement);
      if (result.status === 'rewarded') {
        onRewardEarned(result);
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
