import { useState } from 'react';

export const IDSS_LOGO_PATH = '/assets/aistudio/IDSS_Logo_RGB_Primarna_verzija_54b4cc05.png';
/** White IDSS emblem on a transparent background (Director, 2026-12-16); needs a dark tile. */
export const IDSS_EMBLEM_WHITE_PATH = '/IDSS_LOGO_TRANS.png';

/** The white IDSS emblem on a school-blue tile, used on the sign-in screen and in the admin sidebar. */
export function IdssEmblemTile({ className = '' }: { className?: string }) {
  return (
    <div
      className={`flex items-center justify-center bg-[#035EA1] ${className}`}
      aria-hidden="true"
    >
      <img src={IDSS_EMBLEM_WHITE_PATH} alt="" className="h-3/4 w-3/4 object-contain" />
    </div>
  );
}

export function IdssAccentStripe({ className = '' }: { className?: string }) {
  return (
    <div className={`grid w-full grid-cols-5 h-1 ${className}`} aria-hidden="true">
      <div className="bg-[#000000]" />
      <div className="bg-[#E8262C]" />
      <div className="bg-[#FFCB29]" />
      <div className="bg-[#035EA1]" />
      <div className="bg-[#08ABE6]" />
    </div>
  );
}

export function IdssLogo({
  className = 'h-9 w-auto',
  compactFallback = false,
}: {
  className?: string;
  compactFallback?: boolean;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <span className="inline-flex items-center gap-2 font-bold tracking-tight text-[#000000]">
        <span className="grid grid-cols-2 gap-0.5 shrink-0" aria-hidden="true">
          <span className="h-2.5 w-2.5 bg-[#000000]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#E8262C]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#08ABE6]" />
          <span className="h-2.5 w-2.5 rounded-sm bg-[#FFCB29]" />
        </span>
        {!compactFallback && <span>Internationale Deutsche Schule Sarajevo</span>}
      </span>
    );
  }

  return (
    <img
      src={IDSS_LOGO_PATH}
      alt="Internationale Deutsche Schule Sarajevo"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-contain select-none ${className}`}
    />
  );
}

