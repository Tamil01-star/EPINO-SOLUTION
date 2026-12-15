import React from 'react';

interface EpinoLogoProps {
  compact?: boolean;
  variant?: 'horizontal' | 'full';
}

export const EpinoLogo: React.FC<EpinoLogoProps> = ({
  compact = false,
  variant = 'horizontal',
}) => {
  if (variant === 'full') {
    return (
      <img
        src="/epino-logo-full.png"
        alt="EPINO Solutions"
        className="h-auto w-40 object-contain select-none"
      />
    );
  }

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <img
        src="/epino-logo-mark.png"
        alt="EPINO logo"
        className="h-10 w-10 shrink-0 rounded-lg object-contain"
      />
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
