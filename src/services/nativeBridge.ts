import { Capacitor } from '@capacitor/core';
import {
  AdMob,
  BannerAdPosition,
  BannerAdSize,
} from '@capacitor-community/admob';
import { ADMOB_CONFIG, adController } from './ads';

let nativeAdMobWired = false;

export function initNativeCapacitorBridge(): void {
  if (nativeAdMobWired) return;
  nativeAdMobWired = true;

  if (!Capacitor.isNativePlatform()) {
    return;
  }

  let sdkInitialized = false;
  const ensureSdkInit = async () => {
    if (sdkInitialized) return;
    sdkInitialized = true;
    try {
      await AdMob.initialize({
        initializeForTesting: false,
      });
    } catch {
      // Safe no-op if SDK init fails or already initialized
    }
  };

  adController.registerNativeBridge({
    initialize: async () => {
      await ensureSdkInit();
    },
    isReady: () => true,
    showBanner: async ({ position, adUnitId }) => {
      await ensureSdkInit();
      await AdMob.showBanner({
        adId: adUnitId || ADMOB_CONFIG.bannerUnitId,
        adSize: BannerAdSize.ADAPTIVE_BANNER,
        position:
          position === 'top'
            ? BannerAdPosition.TOP_CENTER
            : BannerAdPosition.BOTTOM_CENTER,
        margin: 0,
        isTesting: false,
      });
      return { heightPx: 56 };
    },
    hideBanner: async () => {
      await AdMob.hideBanner();
    },
    isInterstitialReady: () => true,
    showInterstitial: async ({ adUnitId }) => {
      await ensureSdkInit();
      try {
        await AdMob.prepareInterstitial({
          adId: adUnitId || ADMOB_CONFIG.interstitialUnitId,
          isTesting: false,
        });
        await AdMob.showInterstitial();
        return { shown: true };
      } catch {
        return { shown: false, reason: 'error' };
      }
    },
    isRewardedReady: () => true,
    showRewarded: async ({ placement, adUnitId }) => {
      await ensureSdkInit();
      try {
        await AdMob.prepareRewardVideoAd({
          adId: adUnitId || ADMOB_CONFIG.rewardedUnitId,
          isTesting: false,
        });
        const reward = await AdMob.showRewardVideoAd();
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
  });
}
