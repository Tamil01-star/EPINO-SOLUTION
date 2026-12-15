import React from 'react';

interface EpinoLogoProps {
  compact?: boolean;
}

export const EpinoLogo: React.FC<EpinoLogoProps> = ({ compact = false }) => {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#17233D] shadow-sm ring-1 ring-[#2457D6]/20">
        <svg
          className="h-5 w-5"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M5 5.5H19V8.8H9V10.7H16.8V13.8H9V15.7H19V19H5V5.5Z"
            fill="#FFFFFF"
          />
          <rect x="15.5" y="10.7" width="3.5" height="3.1" rx="0.6" fill="#4779ED" />
        </svg>
      </div>
      <div className="flex flex-col leading-none">
        <span className="font-['Plus_Jakarta_Sans'] text-[19px] font-extrabold tracking-[0.14em] text-[#17233D]">
          EPINO
        </span>
        {!compact && (
          <span className="mt-0.5 text-[10px] font-semibold tracking-[0.26em] text-[#2457D6] uppercase">
            Solutions
          </span>
        )}
      </div>
    </div>
  );
};
