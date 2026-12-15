import { useState } from 'react';

export const IDSS_LOGO_PATH = '/assets/aistudio/IDSS_Logo_RGB_Primarna_verzija_54b4cc05.png';
/** White IDSS emblem on a transparent background (Director, 2026-12-16); needs a dark tile. */
export const IDSS_EMBLEM_WHITE_PATH = '/IDSS_LOGO_TRANS.png';

/** The white IDSS emblem on a school-blue tile, used in the admin dashboard sidebar. */
export function IdssEmblemTile({ className = '' }: { className?: string }) {
  return (
    <div
      className={`flex items-center justify-center rounded-md bg-[#035EA1] ${className}`}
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

/**
 * Geometric 4x4 grid inspired directly by the official IDSS emblem
 * using only the five authorized school colors (#000000, #E8262C, #035EA1, #FFCB29, #08ABE6).
 */
export function IdssBauhausMosaic({ className = '' }: { className?: string }) {
  return (
    <div
      className={`grid grid-cols-4 gap-2.5 ${className}`}
      aria-hidden="true"
    >
      <div className="aspect-square rounded-md bg-[#000000]" />
      <div className="aspect-square rounded-full bg-[#E8262C]" />
      <div className="aspect-square rounded-full border-[5px] border-[#FFCB29] bg-transparent" />
      <div className="flex items-center justify-center">
        <div className="h-3/5 w-3/5 rounded-full bg-[#035EA1]" />
      </div>

      <div className="aspect-square rounded-full bg-[#08ABE6]" />
      <div className="aspect-square rounded-md border-[5px] border-[#035EA1] bg-transparent" />
      <div className="aspect-square rounded-full bg-[#035EA1]" />
      <div className="aspect-square rounded-full bg-[#E8262C]" />

      <div className="aspect-square rounded-full bg-[#035EA1]" />
      <div className="aspect-square rounded-full bg-[#035EA1]" />
      <div className="aspect-square rounded-md border-[5px] border-[#FFCB29] bg-transparent" />
      <div className="aspect-square rounded-full bg-[#08ABE6]" />

      <div className="aspect-square rounded-md bg-[#08ABE6]" />
      <div className="aspect-square rounded-full border-[5px] border-[#FFCB29] bg-transparent" />
      <div className="aspect-square rounded-full bg-[#035EA1]" />
      <div className="flex items-center justify-center">
        <div className="h-3/5 w-3/5 rounded-full bg-[#035EA1]" />
      </div>
    </div>
  );
}
