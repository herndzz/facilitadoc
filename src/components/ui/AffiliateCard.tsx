import { BookOpen, ExternalLink, Printer, Sparkles } from 'lucide-react';

export interface AffiliateCardProps {
  title?: string;
  description?: string;
  ctaLabel?: string;
  href: string;
  badge?: string;
  disclaimer?: string;
  icon?: 'printer' | 'book' | 'sparkles';
  className?: string;
}

const iconMap = {
  printer: Printer,
  book: BookOpen,
  sparkles: Sparkles,
} as const;

export default function AffiliateCard({
  title = 'Imprime trabalhos e apostilas com frequência?',
  description = 'Impressoras tanque de tinta reduzem drasticamente o custo por folha colorida ou preto e branco — ideais para quem imprime TCCs, resumos e documentos em casa.',
  ctaLabel = 'Ver modelos recomendados',
  href,
  badge = 'Recomendação útil',
  disclaimer = 'Link de afiliado: você não paga nada a mais e ajuda a manter o FacilitaDoc 100% gratuito.',
  icon = 'printer',
  className = '',
}: AffiliateCardProps) {
  const Icon = iconMap[icon];

  return (
    <aside
      aria-label={badge}
      className={`rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6 shadow-xs ${className}`.trim()}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB]">
            <Icon className="h-5 w-5" strokeWidth={1.9} aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <span className="inline-block text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
              {badge}
            </span>
            <h3 className="text-base font-semibold leading-snug text-[#0F172A]">{title}</h3>
            <p className="max-w-2xl text-sm leading-relaxed text-[#64748B]">{description}</p>
            {disclaimer && (
              <p className="pt-1 text-xs leading-relaxed text-[#94A3B8]">{disclaimer}</p>
            )}
          </div>
        </div>

        <a
          href={href}
          target="_blank"
          rel="sponsored noopener noreferrer"
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2.5 text-sm font-semibold text-[#0F172A] transition-colors hover:border-[#2563EB] hover:bg-blue-50 hover:text-[#2563EB]"
        >
          <span>{ctaLabel}</span>
          <ExternalLink className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
        </a>
      </div>
    </aside>
  );
}
