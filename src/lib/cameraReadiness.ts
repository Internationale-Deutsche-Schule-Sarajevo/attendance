/**
 * Camera readiness for the QR scanner (DL-021). Pure functions: they decide what state the
 * camera is in and which short, device-specific steps to show. A web page can never turn a
 * camera on by itself; the user's one-time "Dozvoli" per device is always needed.
 */

export type DevicePlatform =
  | 'IOS_SAFARI'
  | 'IOS_CHROME'
  | 'IOS_OTHER'
  | 'ANDROID_CHROME'
  | 'ANDROID_SAMSUNG'
  | 'ANDROID_OTHER'
  | 'WINDOWS'
  | 'MAC'
  | 'OTHER';

export type DesktopBrowser = 'CHROME' | 'EDGE' | 'FIREFOX' | 'SAFARI' | 'OTHER';

export interface DeviceInfo {
  platform: DevicePlatform;
  browser: DesktopBrowser;
}

/** Readiness the scanner shows. ACTIVE is set by the scanner once the stream runs. */
export type CameraProblem =
  | 'NEEDS_PERMISSION' // never asked yet: show the big "Uključi kameru" button
  | 'BLOCKED_BY_BROWSER' // the user (or a policy) said no in the browser
  | 'BLOCKED_BY_SYSTEM' // the browser may, but the operating system blocks the camera
  | 'IN_USE' // another app holds the camera
  | 'NO_CAMERA' // no camera on this device
  | 'INSECURE_PAGE' // not https / localhost: browsers refuse the camera
  | 'UNSUPPORTED'; // very old browser

export type PermissionState3 = 'granted' | 'prompt' | 'denied' | 'unknown';

export function detectDevice(userAgent: string, maxTouchPoints = 0): DeviceInfo {
  const ua = userAgent;
  // iPadOS 13+ reports itself as a Mac; touch points give it away.
  const isIos = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1);
  const browser: DesktopBrowser = /Edg\//.test(ua)
    ? 'EDGE'
    : /Firefox\/|FxiOS/.test(ua)
      ? 'FIREFOX'
      : /Chrome\/|CriOS/.test(ua)
        ? 'CHROME'
        : /Safari\//.test(ua)
          ? 'SAFARI'
          : 'OTHER';
  if (isIos) {
    if (/CriOS/.test(ua)) return { platform: 'IOS_CHROME', browser };
    if (/FxiOS|EdgiOS|OPiOS/.test(ua)) return { platform: 'IOS_OTHER', browser };
    return { platform: 'IOS_SAFARI', browser: 'SAFARI' };
  }
  if (/Android/.test(ua)) {
    if (/SamsungBrowser/.test(ua)) return { platform: 'ANDROID_SAMSUNG', browser };
    if (/Chrome\//.test(ua) && !/EdgA|OPR|Firefox/.test(ua)) return { platform: 'ANDROID_CHROME', browser };
    return { platform: 'ANDROID_OTHER', browser };
  }
  if (/Windows/.test(ua)) return { platform: 'WINDOWS', browser };
  if (/Macintosh|Mac OS X/.test(ua)) return { platform: 'MAC', browser };
  return { platform: 'OTHER', browser };
}

/** Maps a getUserMedia failure to a problem. `permission` is the browser's own answer. */
export function classifyCameraError(errorName: string, permission: PermissionState3): CameraProblem {
  switch (errorName) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
      // The browser already allows the site, yet access fails: the operating system blocks it.
      return permission === 'granted' ? 'BLOCKED_BY_SYSTEM' : 'BLOCKED_BY_BROWSER';
    case 'SecurityError':
      return 'INSECURE_PAGE';
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return 'IN_USE';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
      return 'NO_CAMERA';
    default:
      return 'NO_CAMERA';
  }
}

/** What to do when the scanner opens, before any camera call. */
export function initialCameraStep(opts: {
  secureContext: boolean;
  hasGetUserMedia: boolean;
  permission: PermissionState3;
}): 'START' | CameraProblem {
  if (!opts.secureContext) return 'INSECURE_PAGE';
  if (!opts.hasGetUserMedia) return 'UNSUPPORTED';
  if (opts.permission === 'granted') return 'START';
  if (opts.permission === 'denied') return 'BLOCKED_BY_BROWSER';
  // 'prompt' or unknown (older Safari): ask from a tap, which iPhone requires anyway.
  return 'NEEDS_PERMISSION';
}

export const CAMERA_PROBLEM_TITLES: Record<CameraProblem, string> = {
  NEEDS_PERMISSION: 'Za skeniranje je potrebna kamera.',
  BLOCKED_BY_BROWSER: 'Kamera je blokirana u pregledniku.',
  BLOCKED_BY_SYSTEM: 'Kamera je isključena u postavkama uređaja.',
  IN_USE: 'Kameru trenutno koristi druga aplikacija.',
  NO_CAMERA: 'Na ovom uređaju nije pronađena kamera.',
  INSECURE_PAGE: 'Kamera radi samo na sigurnoj adresi aplikacije.',
  UNSUPPORTED: 'Ovaj preglednik ne podržava kameru u aplikaciji.',
};

/** Short numbered steps for exactly this device. Empty list = no steps, only the fallback. */
export function cameraHelpSteps(problem: CameraProblem, device: DeviceInfo): string[] {
  const { platform, browser } = device;
  if (problem === 'NEEDS_PERMISSION') {
    return ['Dodirnite „Uključi kameru“.', 'Kada preglednik pita, odaberite „Dozvoli“.'];
  }
  if (problem === 'IN_USE') {
    return [
      'Zatvorite druge aplikacije koje koriste kameru (npr. Teams, Zoom, Viber poziv, aplikacija Kamera).',
      'Dodirnite „Pokušaj ponovo“.',
    ];
  }
  if (problem === 'INSECURE_PAGE') {
    return ['Otvorite aplikaciju preko službene adrese koja počinje sa https://.'];
  }
  if (problem === 'UNSUPPORTED') {
    return ['Ažurirajte preglednik ili otvorite aplikaciju u Chromeu ili Safariju.'];
  }
  if (problem === 'NO_CAMERA') return [];

  if (problem === 'BLOCKED_BY_SYSTEM') {
    if (platform === 'WINDOWS') {
      return [
        'Otvorite Postavke sistema Windows → Privatnost i sigurnost → Kamera.',
        'Uključite „Pristup kameri“ i „Dozvoli aplikacijama za radnu površinu pristup kameri“.',
        'Vratite se ovdje — kamera se pokreće sama.',
      ];
    }
    if (platform === 'MAC') {
      return [
        'Otvorite Postavke sistema → Privatnost i sigurnost → Kamera.',
        `Uključite ${browser === 'SAFARI' ? 'Safari' : browser === 'FIREFOX' ? 'Firefox' : browser === 'EDGE' ? 'Microsoft Edge' : 'Google Chrome'}, zatim ponovo otvorite preglednik.`,
      ];
    }
    if (platform.startsWith('ANDROID')) {
      const app = platform === 'ANDROID_SAMSUNG' ? 'Samsung Internet' : 'Chrome';
      return [
        `Otvorite Postavke telefona → Aplikacije → ${app} → Dozvole → Kamera.`,
        'Odaberite „Dozvoli samo dok se aplikacija koristi“.',
        'Vratite se ovdje — kamera se pokreće sama.',
      ];
    }
    if (platform.startsWith('IOS')) {
      const app = platform === 'IOS_CHROME' ? 'Chrome' : 'Safari';
      return [`Otvorite Postavke iPhonea → ${app} → uključite „Kamera“.`, 'Vratite se ovdje i dodirnite „Pokušaj ponovo“.'];
    }
  }

  // BLOCKED_BY_BROWSER
  switch (platform) {
    case 'IOS_SAFARI':
      return [
        'U adresnoj traci dodirnite „aA“ (ili ikonu stranice) → „Postavke web stranice“.',
        'Kod „Kamera“ odaberite „Dozvoli“.',
        'Dodirnite „Pokušaj ponovo“. Ako opcije nema: Postavke iPhonea → Safari → Kamera → Dozvoli.',
      ];
    case 'IOS_CHROME':
      return ['Otvorite Postavke iPhonea → Chrome → uključite „Kamera“.', 'Vratite se ovdje i dodirnite „Pokušaj ponovo“.'];
    case 'IOS_OTHER':
      return ['Otvorite Postavke iPhonea → odaberite ovaj preglednik → uključite „Kamera“.', 'Vratite se ovdje i dodirnite „Pokušaj ponovo“.'];
    case 'ANDROID_CHROME':
      return [
        'Dodirnite ikonu lijevo od adrese (podešavanja ili lokot) → „Dozvole“.',
        'Kod „Kamera“ odaberite „Dozvoli“.',
        'Kamera se pokreće sama. Ako ne: Postavke telefona → Aplikacije → Chrome → Dozvole → Kamera.',
      ];
    case 'ANDROID_SAMSUNG':
      return [
        'Dodirnite ikonu lokota u adresnoj traci → „Dozvole“ → „Kamera“ → „Dozvoli“.',
        'Ako ne pomaže: Postavke telefona → Aplikacije → Samsung Internet → Dozvole → Kamera.',
      ];
    case 'ANDROID_OTHER':
      return ['Otvorite postavke ovog preglednika → Dozvole web stranica → Kamera → Dozvoli.', 'Vratite se ovdje i dodirnite „Pokušaj ponovo“.'];
    default:
      if (browser === 'FIREFOX') {
        return ['Kliknite ikonu kamere ili lokota lijevo od adrese.', 'Uklonite blokadu za „Kamera“ i osvježite stranicu.'];
      }
      if (browser === 'SAFARI') {
        return ['U meniju Safari odaberite „Postavke za ovu web stranicu“.', 'Kod „Kamera“ odaberite „Dozvoli“.'];
      }
      return [
        'Kliknite ikonu lijevo od adrese (lokot ili podešavanja).',
        'Kod „Kamera“ odaberite „Dozvoli“.',
        'Kamera se pokreće sama.',
      ];
  }
}
