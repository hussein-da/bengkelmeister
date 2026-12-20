import { withBase } from '../router';

// controller- und handmodelle liegen im eigenen build (public/models/xr, aus @webxr-input-profiles/assets, MIT).
// @react-three/xr lädt sie sonst von cdn.jsdelivr.net, das verbietet die csp (connect-src 'self'): dann sieht man im
// headset weder controller noch hände. die adresse muss absolut sein, der lader rechnet mit new URL(…, basis)
export const XR_ASSET_DIR = '/models/xr/';

// profile, die hier liegen. alles andere fällt auf den controller der quest 3 zurück
export const XR_PROFILES = ['meta-quest-touch-plus', 'meta-quest-touch-pro', 'oculus-touch-v3', 'oculus-touch-v2', 'generic-hand'] as const;

export function xrAssetOptions(): { baseAssetPath: string; defaultControllerProfileId: string; defaultXRHandProfileId: string } {
  const origin = typeof location === 'undefined' ? 'http://localhost/' : location.href;
  return {
    baseAssetPath: new URL(withBase(XR_ASSET_DIR), origin).href,
    defaultControllerProfileId: 'meta-quest-touch-plus',
    defaultXRHandProfileId: 'generic-hand',
  };
}
