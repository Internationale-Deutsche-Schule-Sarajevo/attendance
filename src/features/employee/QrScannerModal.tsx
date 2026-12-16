import jsQR from 'jsqr';
import { Camera, CheckCircle2, ClipboardPaste, RefreshCw, ShieldAlert, X } from 'lucide-react';
import { signalFeedback } from '../../lib/feedback';

const SCAN_TITLES = { DOLAZAK: 'Dolazak evidentiran', IZLAZAK: 'Izlazak evidentiran', POVRATAK: 'Povratak evidentiran' } as const;
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { IdssAccentStripe } from '../../components/IdssBrandBar';
import { deriveNextQrEventType } from '../../domain/attendanceLogic';
import { QR_EVENT_LABELS, QR_SUCCESS_MESSAGES } from '../../domain/bosnianDictionary';
import { auth } from '../../lib/firebase/client';
import { qrApiUrl } from '../../lib/qrApi';
import {
  CAMERA_PROBLEM_TITLES,
  cameraHelpSteps,
  classifyCameraError,
  detectDevice,
  initialCameraStep,
  type CameraProblem,
  type PermissionState3,
} from '../../lib/cameraReadiness';
import type {
  EmployeeProfile,
  QrEventRecord,
  QrValidationResponse,
  RecordingRegime,
} from '../../types';

interface QrScannerModalProps {
  open: boolean;
  onClose: () => void;
  employee: EmployeeProfile;
  todayEvents: QrEventRecord[];
  regime?: RecordingRegime;
  onSuccessRecorded: () => Promise<void>;
}

export function QrScannerModal({
  open,
  onClose,
  employee,
  todayEvents,
  regime,
  onSuccessRecorded,
}: QrScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processingRef = useRef(false);
  const rafRef = useRef<number>(0);

  const [cameraState, setCameraState] = useState<'loading' | 'active' | CameraProblem>('loading');
  const device = useMemo(() => detectDevice(navigator.userAgent, navigator.maxTouchPoints ?? 0), []);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [statusKind, setStatusKind] = useState<'info' | 'success' | 'error'>('info');
  const [submitting, setSubmitting] = useState(false);
  const [manualTokenInput, setManualTokenInput] = useState('');
  const [showTokenPaste, setShowTokenPaste] = useState(false);

  const nextEventType = deriveNextQrEventType(todayEvents);

  const stopCamera = useCallback(() => {
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const handleQrPayload = useCallback(
    async (rawQrText: string) => {
      if (processingRef.current) return;
      processingRef.current = true;
      setSubmitting(true);
      setStatusKind('info');
      setStatusMessage('Provjera QR koda i serverskog vremena u toku...');

      const idempotencyKey = `idemp-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      const deviceRef = `${navigator.platform || 'Web'}/${navigator.userAgent.slice(0, 48)}`;

      try {
        const currentUser = auth.currentUser;
        if (!currentUser) {
          throw new Error('Korisnička sesija nije aktivna.');
        }
        const idToken = await currentUser.getIdToken();

        const resp = await fetch(qrApiUrl('/api/qr/validate'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            rawQrText,
            idempotencyKey,
            deviceRef,
          }),
        });

        const data = (await resp.json()) as QrValidationResponse & { error?: string };

        if (!resp.ok || !data.accepted || !data.eventType) {
          // The QR server has already logged the rejection (S02); nothing is written here.
          const reasonMessage = data.reasonMessage || data.error || 'QR kod nije važeći.';
          setStatusKind('error');
          setStatusMessage(reasonMessage);
          signalFeedback({ kind: 'error', title: 'Skeniranje odbijeno', detail: reasonMessage });
          processingRef.current = false;
          setSubmitting(false);
          return;
        }

        // The event and the daily record were written by the QR server in one transaction.
        stopCamera();
        setStatusKind('success');
        setStatusMessage(
          `${QR_SUCCESS_MESSAGES[data.eventType]} (Serversko vrijeme: ${data.localTimeHHmm})`,
        );
        signalFeedback({ kind: 'success', title: SCAN_TITLES[data.eventType], detail: `Vrijeme: ${data.localTimeHHmm}` });
        await onSuccessRecorded();
      } catch (err) {
        setStatusKind('error');
        signalFeedback({ kind: 'error', title: 'Skeniranje nije uspjelo', detail: 'Provjerite internet vezu i pokušajte ponovo.' });
        setStatusMessage(
          err instanceof Error
            ? `Nije moguće evidentirati događaj. Pokušajte ponovo. (${err.message})`
            : 'Nije moguće evidentirati događaj. Pokušajte ponovo.',
        );
        processingRef.current = false;
      } finally {
        setSubmitting(false);
      }
    },
    [employee, nextEventType, onSuccessRecorded, regime, stopCamera, todayEvents],
  );

  // Keep latest handler in a ref so camera stream does not restart on background state refreshes
  const handleQrPayloadRef = useRef(handleQrPayload);
  useEffect(() => {
    handleQrPayloadRef.current = handleQrPayload;
  }, [handleQrPayload]);

  const startCamera = useCallback(async () => {
    if (!window.isSecureContext) {
      setCameraState('INSECURE_PAGE');
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraState('UNSUPPORTED');
      return;
    }

    stopCamera();
    setCameraState('loading');

    const tryAcquireStream = async (): Promise<MediaStream> => {
      try {
        return await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
      } catch (firstErr) {
        // Retry with generic camera constraint in case device rejects facingMode constraint
        const errName = firstErr instanceof DOMException ? firstErr.name : '';
        if (errName === 'NotAllowedError' || errName === 'SecurityError') {
          throw firstErr;
        }
        return await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      }
    };

    try {
      const stream = await tryAcquireStream();
      streamRef.current = stream;

      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play().catch(() => undefined);
      }
      setCameraState('active');

      const scanFrame = () => {
        const v = videoRef.current;
        const c = canvasRef.current;
        if (v && c && v.readyState >= 2 && v.videoWidth > 0 && !processingRef.current) {
          c.width = v.videoWidth;
          c.height = v.videoHeight;
          const ctx = c.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(v, 0, 0, c.width, c.height);
            const imgData = ctx.getImageData(0, 0, c.width, c.height);
            const decoded = jsQR(imgData.data, imgData.width, imgData.height);
            if (decoded && decoded.data) {
              void handleQrPayloadRef.current(decoded.data);
            }
          }
        }
        rafRef.current = window.requestAnimationFrame(scanFrame);
      };
      rafRef.current = window.requestAnimationFrame(scanFrame);
    } catch (err) {
      const errName = err instanceof DOMException ? err.name : '';
      setCameraState(classifyCameraError(errName, await readCameraPermission()));
    }
  }, [stopCamera]);

  // Ensure stream attaches cleanly whenever video element becomes active
  useEffect(() => {
    if (cameraState === 'active' && videoRef.current && streamRef.current && videoRef.current.srcObject !== streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      void videoRef.current.play().catch(() => undefined);
    }
  }, [cameraState]);

  useEffect(() => {
    if (!open) {
      stopCamera();
      processingRef.current = false;
      setStatusMessage(null);
      return;
    }

    // DL-021: decide before touching the camera. Already allowed → start; never asked →
    // show "Uključi kameru" (a tap, which iPhone requires); blocked → device steps.
    let cancelled = false;
    let permStatus: PermissionStatus | null = null;
    const resumeIfAllowed = () => {
      if (!cancelled && !streamRef.current && !processingRef.current) {
        void readCameraPermission().then((p) => {
          if (p === 'granted' && !cancelled && !streamRef.current) void startCamera();
        });
      }
    };
    void readCameraPermission().then((permission) => {
      if (cancelled) return;
      const step = initialCameraStep({
        secureContext: window.isSecureContext,
        hasGetUserMedia: Boolean(navigator.mediaDevices?.getUserMedia),
        permission,
      });
      if (step === 'START') void startCamera();
      else setCameraState(step);
    });
    if (navigator.permissions?.query) {
      void navigator.permissions
        .query({ name: 'camera' as PermissionName })
        .then((status) => {
          permStatus = status;
          status.onchange = resumeIfAllowed;
        })
        .catch(() => undefined);
    }
    // Safari has no permission change event: check again when the user comes back and every 2 s.
    const poll = window.setInterval(resumeIfAllowed, 2000);
    window.addEventListener('focus', resumeIfAllowed);
    document.addEventListener('visibilitychange', resumeIfAllowed);
    return () => {
      cancelled = true;
      window.clearInterval(poll);
      window.removeEventListener('focus', resumeIfAllowed);
      document.removeEventListener('visibilitychange', resumeIfAllowed);
      if (permStatus) permStatus.onchange = null;
      stopCamera();
    };
  }, [open, startCamera, stopCamera]);

  // Fallback native camera capture / image QR decode when live stream is blocked by browser/iframe policy
  const handleQrImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setStatusKind('info');
    setStatusMessage('Očitavanje QR koda sa fotografije...');

    try {
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Nije moguće obraditi sliku.');
      }
      ctx.drawImage(bitmap, 0, 0);
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const decoded = jsQR(imgData.data, imgData.width, imgData.height);
      bitmap.close();

      if (!decoded || !decoded.data) {
        setStatusKind('error');
        setStatusMessage('Na fotografiji nije pronađen važeći QR kod. Pokušajte ponovo jasnije.');
        return;
      }

      await handleQrPayloadRef.current(decoded.data);
    } catch {
      setStatusKind('error');
      setStatusMessage('Greška pri očitavanju QR koda sa slike.');
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#000000]/65 p-0 sm:p-4">
      <div className="w-full max-w-lg rounded-t-2xl sm:rounded-xl border border-slate-200 bg-white overflow-hidden shadow-2xl max-h-[92dvh] flex flex-col">
        <IdssAccentStripe />
        <div className="p-5 sm:p-6 overflow-y-auto flex-1 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6">
          <div className="flex items-center justify-between gap-4 border-b border-slate-200 pb-3">
            <div>
              <h2 className="text-lg font-bold text-[#000000]">
                Skeniranje QR koda — {QR_EVENT_LABELS[nextEventType]}
              </h2>
              <p className="text-xs text-slate-600">
                Sljedeći očekivani događaj: {QR_EVENT_LABELS[nextEventType]}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Zatvori skener"
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 min-h-[44px] min-w-[44px] flex items-center justify-center"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="mt-4">
            {/* Keep video element mounted so stream attaches reliably across state transitions */}
            <div
              className={`relative overflow-hidden rounded-xl border-2 border-[#000000] bg-[#000000] ${
                cameraState === 'active' ? 'block' : 'hidden'
              }`}
            >
              <video
                ref={videoRef}
                muted
                playsInline
                autoPlay
                className="h-64 w-full object-cover"
              />
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-44 w-44 rounded-xl border-2 border-[#FFCB29]" />
              </div>
              <canvas ref={canvasRef} className="hidden" />
            </div>

            {cameraState === 'loading' && (
              <div className="flex h-64 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-sm font-medium text-[#000000]">
                Pokretanje kamere...
              </div>
            )}

            {cameraState !== 'loading' && cameraState !== 'active' && (
              <div className="rounded-xl border border-[#FFCB29] bg-[#FFCB29]/20 p-4 text-sm text-[#000000] space-y-3">
                <div className="flex items-start gap-2.5">
                  <Camera className="h-5 w-5 text-[#000000] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">{CAMERA_PROBLEM_TITLES[cameraState]}</p>
                    {cameraHelpSteps(cameraState, device).length > 0 && (
                      <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs leading-relaxed">
                        {cameraHelpSteps(cameraState, device).map((step) => (
                          <li key={step}>{step}</li>
                        ))}
                      </ol>
                    )}
                  </div>
                </div>

                {cameraState === 'NEEDS_PERMISSION' ? (
                  <button
                    type="button"
                    onClick={() => void startCamera()}
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#035EA1] px-4 py-3 text-sm font-bold text-white hover:bg-[#024b82] min-h-[48px]"
                  >
                    <Camera className="h-5 w-5" />
                    Uključi kameru
                  </button>
                ) : (
                  cameraState !== 'NO_CAMERA' && cameraState !== 'INSECURE_PAGE' && cameraState !== 'UNSUPPORTED' && (
                    <button
                      type="button"
                      onClick={() => void startCamera()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#000000]/25 bg-white px-3.5 py-2 text-xs font-semibold text-[#000000] hover:bg-slate-50 min-h-[44px]"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Pokušaj ponovo
                    </button>
                  )
                )}

                <div className="border-t border-[#000000]/10 pt-3">
                  <p className="text-xs text-[#000000]/80">
                    Ili bez dozvole: fotografišite QR kod kamerom telefona. Server ga provjerava isto.
                  </p>
                  <label className="mt-2 inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-[#035EA1] bg-white px-4 py-2.5 text-xs font-semibold text-[#035EA1] hover:bg-[#035EA1]/5 min-h-[44px]">
                    <Camera className="h-4 w-4" />
                    Fotografiši QR kod
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={(e) => void handleQrImageUpload(e)}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>
            )}

            {statusMessage && (
              <div
                role="status"
                className={`mt-4 flex items-start gap-2.5 rounded-lg border p-3.5 text-sm ${
                  statusKind === 'success'
                    ? 'border-[#08ABE6] bg-[#08ABE6]/10 text-[#000000]'
                    : statusKind === 'error'
                      ? 'border-[#E8262C]/40 bg-[#E8262C]/5 text-[#E8262C]'
                      : 'border-slate-200 bg-slate-50 text-[#000000]'
                }`}
              >
                {statusKind === 'success' ? (
                  <CheckCircle2 className="h-5 w-5 text-[#035EA1] shrink-0 mt-0.5" />
                ) : (
                  <ShieldAlert className="h-5 w-5 text-[#E8262C] shrink-0 mt-0.5" />
                )}
                <span>{statusMessage}</span>
              </div>
            )}

            {employee.role === 'admin' && (
            <div className="mt-4 border-t border-slate-200 pt-3">
              <button
                type="button"
                onClick={() => setShowTokenPaste((prev) => !prev)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#035EA1] hover:underline min-h-[44px]"
              >
                <ClipboardPaste className="h-4 w-4" />
                {showTokenPaste
                  ? 'Sakrij provjeru potpisanog QR tokena'
                  : 'Unos potpisanog kiosk QR tokena (testiranje bez kamere)'}
              </button>

              {showTokenPaste && (
                <div className="mt-2 space-y-2">
                  <textarea
                    value={manualTokenInput}
                    onChange={(e) => setManualTokenInput(e.target.value)}
                    rows={3}
                    placeholder='Zalijepite JSON sadržaj aktivnog kiosk QR koda...'
                    className="w-full rounded-lg border border-slate-300 p-2.5 text-xs font-mono text-[#000000] focus:border-[#035EA1] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={submitting || manualTokenInput.trim().length < 10}
                    onClick={() => void handleQrPayload(manualTokenInput.trim())}
                    className="w-full rounded-lg bg-[#035EA1] py-2.5 text-xs font-semibold text-white hover:bg-[#024b82] disabled:opacity-50 min-h-[44px]"
                  >
                    {submitting ? 'Provjera u toku...' : 'Potvrdi potpisani QR token na serveru'}
                  </button>
                </div>
              )}
            </div>
            )}
          </div>

          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-[#000000] hover:bg-slate-50 min-h-[44px]"
            >
              Zatvori
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** The browser's own camera answer; 'unknown' where the Permissions API has no camera entry. */
async function readCameraPermission(): Promise<PermissionState3> {
  try {
    if (!navigator.permissions?.query) return 'unknown';
    const status = await navigator.permissions.query({ name: 'camera' as PermissionName });
    return status.state;
  } catch {
    return 'unknown';
  }
}
