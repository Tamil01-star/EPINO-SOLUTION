import React from 'react';
import {
  AppWindow,
  ArrowRight,
  Bot,
  Code2,
  Globe,
  GraduationCap,
  Layers,
  LayoutDashboard,
  Palette,
  Workflow,
} from 'lucide-react';
import { ServiceItem } from '../types/project';

const ICON_MAP = {
  Globe,
  Layers,
  AppWindow,
  Bot,
  LayoutDashboard,
  GraduationCap,
  Workflow,
  Palette,
  Code2,
};

interface ServiceCardProps {
  service: ServiceItem;
  onLearnMore?: (service: ServiceItem) => void;
  compact?: boolean;
}

export const ServiceCard: React.FC<ServiceCardProps> = ({
  service,
  onLearnMore,
  compact = false,
}) => {
  const Icon = ICON_MAP[service.iconName];

  return (
    <div className="epino-card flex h-full flex-col p-6">
      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#EEF4FF] text-[#2457D6]">
        <Icon className="h-5.5 w-5.5" />
      </div>

      <h3 className="mt-4 text-lg font-bold text-[#17233D]">{service.title}</h3>

      <p className="mt-2 text-sm leading-relaxed text-[#64748B]">
        {compact ? service.shortSummary : service.description}
      </p>

      {!compact && (
        <ul className="mt-4 space-y-1.5 border-t border-[#E5EAF2] pt-4">
          {service.deliverables.map((item) => (
            <li key={item} className="flex items-center gap-2 text-xs font-medium text-[#17233D]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#2457D6]" />
              {item}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-auto pt-5">
        <button
          type="button"
          onClick={() => onLearnMore?.(service)}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#2457D6] transition-colors hover:text-[#1D48B8]"
        >
          Learn More
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
