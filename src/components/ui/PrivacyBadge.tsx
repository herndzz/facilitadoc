import { Lock } from 'lucide-react';

export interface PrivacyBadgeProps {
  className?: string;
  compact?: boolean;
}

export default function PrivacyBadge({ className = '', compact = false }: PrivacyBadgeProps) {
  const paddingClass = compact ? 'px-3 py-2 text-xs' : 'px-4 py-2.5 text-xs sm:text-sm';

  return (
    <div
      role="note"
      className={`inline-flex items-start sm:items-center gap-2.5 rounded-xl border border-[#E2E8F0] bg-white text-left leading-relaxed text-[#475569] shadow-xs ${paddingClass} ${className}`.trim()}
    >
      <Lock
        className="mt-0.5 sm:mt-0 h-4 w-4 shrink-0 text-[#059669]"
        strokeWidth={2}
        aria-hidden="true"
      />
      <span>
        Seus arquivos não são enviados para nenhum servidor. Todo o processamento acontece no seu
        dispositivo.
      </span>
    </div>
  );
}
