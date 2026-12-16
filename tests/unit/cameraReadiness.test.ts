import { describe, expect, it } from 'vitest';
import {
  CAMERA_PROBLEM_TITLES,
  cameraHelpSteps,
  classifyCameraError,
  detectDevice,
  initialCameraStep,
  type CameraProblem,
} from '../../src/lib/cameraReadiness';

const UA = {
  iphoneSafari:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  iphoneChrome:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
  ipadAsMac:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  androidChrome:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  samsung:
    'Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36',
  windowsChrome:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  windowsEdge:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
  macFirefox: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14.7; rv:133.0) Gecko/20100101 Firefox/133.0',
};

describe('detectDevice', () => {
  it('recognises phones, iPad-as-Mac and desktops', () => {
    expect(detectDevice(UA.iphoneSafari).platform).toBe('IOS_SAFARI');
    expect(detectDevice(UA.iphoneChrome).platform).toBe('IOS_CHROME');
    expect(detectDevice(UA.ipadAsMac, 5).platform).toBe('IOS_SAFARI');
    expect(detectDevice(UA.ipadAsMac, 0).platform).toBe('MAC');
    expect(detectDevice(UA.androidChrome).platform).toBe('ANDROID_CHROME');
    expect(detectDevice(UA.samsung).platform).toBe('ANDROID_SAMSUNG');
    expect(detectDevice(UA.windowsChrome)).toEqual({ platform: 'WINDOWS', browser: 'CHROME' });
    expect(detectDevice(UA.windowsEdge)).toEqual({ platform: 'WINDOWS', browser: 'EDGE' });
    expect(detectDevice(UA.macFirefox)).toEqual({ platform: 'MAC', browser: 'FIREFOX' });
  });
});

describe('initialCameraStep', () => {
  const base = { secureContext: true, hasGetUserMedia: true };
  it('starts only when already allowed; asks by tap otherwise', () => {
    expect(initialCameraStep({ ...base, permission: 'granted' })).toBe('START');
    expect(initialCameraStep({ ...base, permission: 'prompt' })).toBe('NEEDS_PERMISSION');
    expect(initialCameraStep({ ...base, permission: 'unknown' })).toBe('NEEDS_PERMISSION');
    expect(initialCameraStep({ ...base, permission: 'denied' })).toBe('BLOCKED_BY_BROWSER');
  });
  it('insecure page and missing API are reported before anything else', () => {
    expect(initialCameraStep({ secureContext: false, hasGetUserMedia: true, permission: 'granted' })).toBe('INSECURE_PAGE');
    expect(initialCameraStep({ secureContext: true, hasGetUserMedia: false, permission: 'granted' })).toBe('UNSUPPORTED');
  });
});

describe('classifyCameraError', () => {
  it('tells browser block from operating-system block', () => {
    expect(classifyCameraError('NotAllowedError', 'denied')).toBe('BLOCKED_BY_BROWSER');
    expect(classifyCameraError('NotAllowedError', 'unknown')).toBe('BLOCKED_BY_BROWSER');
    expect(classifyCameraError('NotAllowedError', 'granted')).toBe('BLOCKED_BY_SYSTEM');
  });
  it('camera busy, missing, insecure', () => {
    expect(classifyCameraError('NotReadableError', 'granted')).toBe('IN_USE');
    expect(classifyCameraError('NotFoundError', 'granted')).toBe('NO_CAMERA');
    expect(classifyCameraError('OverconstrainedError', 'granted')).toBe('NO_CAMERA');
    expect(classifyCameraError('SecurityError', 'prompt')).toBe('INSECURE_PAGE');
  });
});

describe('cameraHelpSteps', () => {
  it('gives device-specific steps for a browser block', () => {
    expect(cameraHelpSteps('BLOCKED_BY_BROWSER', detectDevice(UA.iphoneSafari)).join(' ')).toMatch(/aA/);
    expect(cameraHelpSteps('BLOCKED_BY_BROWSER', detectDevice(UA.androidChrome)).join(' ')).toMatch(/Chrome → Dozvole/);
    expect(cameraHelpSteps('BLOCKED_BY_BROWSER', detectDevice(UA.samsung)).join(' ')).toMatch(/Samsung Internet/);
    expect(cameraHelpSteps('BLOCKED_BY_SYSTEM', detectDevice(UA.windowsChrome)).join(' ')).toMatch(/Privatnost i sigurnost → Kamera/);
    expect(cameraHelpSteps('BLOCKED_BY_SYSTEM', detectDevice(UA.macFirefox)).join(' ')).toMatch(/Firefox/);
  });
  it('every problem has a Bosnian title and no "iframe" wording', () => {
    const problems: CameraProblem[] = ['NEEDS_PERMISSION', 'BLOCKED_BY_BROWSER', 'BLOCKED_BY_SYSTEM', 'IN_USE', 'NO_CAMERA', 'INSECURE_PAGE', 'UNSUPPORTED'];
    for (const p of problems) {
      expect(CAMERA_PROBLEM_TITLES[p].length).toBeGreaterThan(10);
      for (const ua of Object.values(UA)) {
        expect([CAMERA_PROBLEM_TITLES[p], ...cameraHelpSteps(p, detectDevice(ua))].join(' ')).not.toMatch(/iframe|okvir/i);
      }
    }
  });
});
