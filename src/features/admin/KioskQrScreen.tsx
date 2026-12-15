import { Check, Copy, RefreshCw, ShieldCheck } from 'lucide-react';
import QRCode from 'qrcode';
import { useCallback, useEffect, useState } from 'react';
import { IdssAccentStripe, IdssLogo } from '../../components/IdssBrandBar';
import { INSTITUTION_NAME } from '../../domain/bosnianDictionary';
import { auth } from '../../lib/firebase/client';
import { qrApiUrl } from '../../lib/qrApi';
import type { SignedQrTokenPayload } from '../../types';

export function KioskQrScreen() {
  const [tokenPayload, setTokenPayload] = useState<(SignedQrTokenPayload & { ttlSeconds: number }) | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [secondsLeft, setSecondsLeft] = useState<number>(45);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const fetchNewQrToken = useCallback(async () => {
    setError(null);
    try {
      const currentUser = auth.currentUser;
      if (!currentUser) return;
      const idToken = await currentUser.getIdToken();
      const resp = await fetch(`${qrApiUrl('/api/qr/token')}?kioskId=ULAZ_SKOLA_01`, {
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
      });
      if (!resp.ok) {
        throw new Error('Neuspjelo izdavanje dinamičkog QR koda sa servera.');
      }
      const data = (await resp.json()) as SignedQrTokenPayload & { ttlSeconds: number };
      setTokenPayload(data);
      const serialized = JSON.stringify({
        v: data.v,
        tokenId: data.tokenId,
        kioskId: data.kioskId,
        issuedAtMs: data.issuedAtMs,
        expiresAtMs: data.expiresAtMs,
        sig: data.sig,
      });
      const url = await QRCode.toDataURL(serialized, {
        width: 360,
        margin: 2,
        color: {
          dark: '#000000',
          light: '#FFFFFF',
        },
      });
      setQrDataUrl(url);
      setSecondsLeft(Math.max(1, Math.round((data.expiresAtMs - Date.now()) / 1000)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Greška pri generisanju QR koda.');
    }
  }, []);

  useEffect(() => {
    void fetchNewQrToken();
    const refreshTimer = window.setInterval(() => {
      void fetchNewQrToken();
    }, 35_000);
    return () => window.clearInterval(refreshTimer);
  }, [fetchNewQrToken]);

  useEffect(() => {
    const countdown = window.setInterval(() => {
      if (!tokenPayload) return;
      const rem = Math.max(0, Math.ceil((tokenPayload.expiresAtMs - Date.now()) / 1000));
      setSecondsLeft(rem);
    }, 500);
    return () => window.clearInterval(countdown);
  }, [tokenPayload]);

  const copyPayload = async () => {
    if (!tokenPayload) return;
    const serialized = JSON.stringify({
      v: tokenPayload.v,
      tokenId: tokenPayload.tokenId,
      kioskId: tokenPayload.kioskId,
      issuedAtMs: tokenPayload.issuedAtMs,
      expiresAtMs: tokenPayload.expiresAtMs,
      sig: tokenPayload.sig,
    });
    try {
      await navigator.clipboard.writeText(serialized);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Preglednik nije dozvolio automatsko kopiranje u međuspremnik.');
    }
  };

  const progressPct = tokenPayload
    ? Math.max(0, Math.min(100, Math.round((secondsLeft / Math.max(1, tokenPayload.ttlSeconds)) * 100)))
    : 100;

  return (
    <div className="w-full overflow-hidden rounded-xl border border-slate-200 bg-white">
      <IdssAccentStripe />
      <div className="grid w-full lg:grid-cols-12 items-stretch">
        {/* Left: Live QR Display Terminal */}
        <div className="lg:col-span-7 flex flex-col items-center justify-center p-6 sm:p-10 text-center bg-white">
          <IdssLogo className="h-10 sm:h-12 w-auto mb-5" />

          {qrDataUrl ? (
            <div className="rounded-xl border-2 border-[#000000] bg-white p-4">
              <img
                src={qrDataUrl}
                alt="Dinamički QR kod za prijavu prisustva u IDSS"
                className="h-64 w-64 sm:h-80 sm:w-80"
              />
            </div>
          ) : (
            <div className="flex h-72 w-72 items-center justify-center rounded-xl border border-slate-200 bg-[#F7F8FA] text-sm text-slate-600">
              Generisanje potpisanog QR koda...
            </div>
          )}

          {/* Live TTL visual progress bar in IDSS Cobalt / Crimson when low */}
          <div className="mt-5 w-full max-w-xs">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                className={`h-full transition-all duration-300 ${
                  secondsLeft <= 10 ? 'bg-[#E8262C]' : 'bg-[#035EA1]'
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <div className="mt-2 flex items-center justify-between text-xs text-slate-600 tabular-nums">
              <span className="font-mono">{tokenPayload?.tokenId ?? '...'}</span>
              <span className={secondsLeft <= 10 ? 'font-bold text-[#E8262C]' : 'font-bold text-[#035EA1]'}>
                Važi još {secondsLeft}s
              </span>
            </div>
          </div>
        </div>

        {/* Right: Institutional Terminal Instructions & Controls */}
        <div className="lg:col-span-5 flex flex-col justify-between border-t lg:border-t-0 lg:border-l border-slate-200 bg-[#F7F8FA] p-6 sm:p-8">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-[#035EA1]">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>{INSTITUTION_NAME} · Ulazni terminal ULAZ_SKOLA_01</span>
            </div>

            <h2 className="mt-3 text-2xl font-extrabold tracking-tight text-[#000000] text-balance">
              Dinamički QR kod za evidenciju prisustva
            </h2>
            <p className="mt-2 text-sm text-slate-700 leading-relaxed">
              Zaposlenici skeniraju ovaj kod putem službene IDSS Attendance aplikacije na svom
              telefonu za evidentiranje dolaska, izlaska ili povratka.
            </p>

            {error && (
              <div className="mt-4 rounded-lg border border-[#E8262C]/40 bg-[#E8262C]/5 p-3 text-xs font-medium text-[#000000]">
                {error}
              </div>
            )}

            <div className="mt-6 space-y-3 border-t border-slate-200 pt-5 text-xs text-slate-700">
              <p>
                <strong className="text-[#000000]">Rotacija tokena:</strong> Novi potpisani QR kod
                automatski se preuzima svakih 35 sekundi (važenje 45s).
              </p>
              <p>
                <strong className="text-[#000000]">Zaštita privatnosti:</strong> QR kod ne sadrži
                lične podatke zaposlenika i odbija ponovljeno skeniranje u roku od 10 sekundi.
              </p>
              <p>
                <strong className="text-[#000000]">Autoritativno vrijeme:</strong> Vremenski žig
                dolaska/izlaska generiše isključivo server u zoni Europe/Sarajevo.
              </p>
            </div>
          </div>

          <div className="mt-6 flex flex-col gap-2.5 border-t border-slate-200 pt-5">
            <button
              type="button"
              onClick={() => void fetchNewQrToken()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#000000] bg-white px-4 py-2.5 text-xs font-bold text-[#000000] hover:bg-slate-100 min-h-[44px]"
            >
              <RefreshCw className="h-4 w-4" />
              Osvježi QR kod odmah
            </button>
            <button
              type="button"
              onClick={() => void copyPayload()}
              disabled={!tokenPayload}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#035EA1] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#024b82] disabled:opacity-50 min-h-[44px]"
            >
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? 'Token kopiran' : 'Kopiraj QR token (testiranje bez kamere)'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
