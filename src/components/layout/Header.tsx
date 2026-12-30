import { useEffect, useState } from 'react';
import { FileText, Menu, X } from 'lucide-react';
import { SITE_CONFIG, TOOL_ITEMS } from '@/config/site';

export interface HeaderProps {
  currentPath: string;
}

function normalizePath(path: string): string {
  const cleaned = path.replace(/\/+$/, '');
  return cleaned === '' ? '/' : cleaned;
}

export default function Header({ currentPath }: HeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const normalizedCurrent = normalizePath(currentPath);

  useEffect(() => {
    if (!menuOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [menuOpen]);

  return (
    <header className="sticky top-0 z-50 border-b border-[#E2E8F0] bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <a
          href="/"
          className="inline-flex items-center gap-2.5 rounded-lg py-1 pr-2 text-[#0F172A] transition-opacity hover:opacity-90"
          aria-label={`${SITE_CONFIG.name} — Página inicial`}
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB]">
            <FileText className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
          </span>
          <span className="text-lg font-bold tracking-tight text-[#0F172A]">
            {SITE_CONFIG.name}
          </span>
        </a>

        <nav className="hidden items-center gap-1 md:flex" aria-label="Ferramentas principais">
          {TOOL_ITEMS.map((item) => {
            const isActive = normalizedCurrent === normalizePath(item.href);

            return (
              <a
                key={item.href}
                href={item.href}
                aria-current={isActive ? 'page' : undefined}
                className={`rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-blue-50/90 text-[#2563EB]'
                    : 'text-[#64748B] hover:bg-slate-100 hover:text-[#0F172A]'
                }`}
              >
                {item.navLabel}
              </a>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-expanded={menuOpen}
          aria-controls="mobile-nav"
          aria-label={menuOpen ? 'Fechar menu de navegação' : 'Abrir menu de navegação'}
          className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#E2E8F0] bg-white text-[#0F172A] transition-colors hover:bg-slate-50 md:hidden"
        >
          {menuOpen ? (
            <X className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
          ) : (
            <Menu className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
          )}
        </button>
      </div>

      {menuOpen && (
        <nav
          id="mobile-nav"
          aria-label="Navegação mobile"
          className="border-t border-[#E2E8F0] bg-white px-4 py-3 shadow-sm md:hidden"
        >
          <ul className="flex flex-col gap-1">
            {TOOL_ITEMS.map((item) => {
              const isActive = normalizedCurrent === normalizePath(item.href);

              return (
                <li key={item.href}>
                  <a
                    href={item.href}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => setMenuOpen(false)}
                    className={`flex min-h-[44px] items-center justify-between rounded-xl px-3.5 py-3 text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-blue-50 text-[#2563EB]'
                        : 'text-[#0F172A] hover:bg-slate-100'
                    }`}
                  >
                    <span>{item.navLabel}</span>
                    <span className="text-xs font-normal text-[#64748B]">{item.badge}</span>
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
    </header>
  );
}
