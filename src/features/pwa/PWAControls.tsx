import { Download, Smartphone, WifiOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { IdssAccentStripe } from '../../components/IdssBrandBar';
import { usePWAInstall } from './usePWAInstall';

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return isOnline;
}

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="no-print inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0 min-h-[40px]"
      >
        <Download className="h-4 w-4 text-[#035EA1]" />
        Instaliraj aplikaciju
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="no-print inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0 min-h-[40px]"
        >
          <Smartphone className="h-4 w-4 text-[#035EA1]" />
          Instalacija (iOS)
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#000000]/60 p-0 sm:p-4">
            <div className="w-full max-w-sm rounded-t-2xl sm:rounded-xl border border-slate-200 bg-white overflow-hidden shadow-xl">
              <IdssAccentStripe />
              <div className="p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:pb-6">
                <h3 className="text-lg font-bold text-[#000000]">
                  Instalacija na iPhone ili iPad
                </h3>
                <ol className="mt-3 space-y-2 text-sm text-slate-700 list-decimal pl-5">
                  <li>Dodirnite ikonu <strong>Dijeli (Share)</strong> u Safari traci.</li>
                  <li>Pomaknite prema dolje i odaberite <strong>Dodaj na početni ekran (Add to Home Screen)</strong>.</li>
                  <li>Potvrdite naziv <strong>IDSS Evid.</strong> i dodirnite <strong>Dodaj</strong>.</li>
                </ol>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="mt-5 w-full rounded-lg bg-[#035EA1] py-2.5 text-sm font-semibold text-white hover:bg-[#024b82] min-h-[44px]"
                >
                  Zatvori
                </button>
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="no-print fixed bottom-20 md:bottom-4 left-4 right-4 sm:right-auto z-50 flex items-center gap-2.5 rounded-xl border border-[#FFCB29] bg-[#FFCB29]/95 px-3.5 py-2.5 text-xs font-semibold text-[#000000] shadow-md"
    >
      <WifiOff className="h-4 w-4 text-[#000000] shrink-0" />
      <span>Offline režim — prikazani su keširani podaci. QR skeniranje zahtijeva vezu sa serverom.</span>
    </div>
  );
}
