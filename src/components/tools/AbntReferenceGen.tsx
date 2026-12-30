import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  Check,
  ClipboardCopy,
  FileDown,
  FileText,
  Globe,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Video,
} from 'lucide-react';
import PrivacyBadge from '@/components/ui/PrivacyBadge';
import {
  buildArticleReference,
  buildBookReference,
  buildReferencesClipboardHtml,
  buildReferencesPlainText,
  buildWebsiteReference,
  buildYoutubeReference,
  getTodayIsoDate,
  REFERENCE_TYPE_LABELS,
  sortReferencesAlphabetically,
  type ArticleRefInput,
  type BookRefInput,
  type FormattedReference,
  type ReferenceSegment,
  type ReferenceType,
  type WebsiteRefInput,
  type YoutubeRefInput,
} from '@/lib/abnt-references';
import { exportAbntReferencesDocx, type AbntFont } from '@/lib/docx-builder';

const STORAGE_KEY = 'facilitadoc:abnt-references:v1';
const STORAGE_PREF_KEY = 'facilitadoc:abnt-references:persist';

const TAB_CONFIG: ReadonlyArray<{
  id: ReferenceType;
  label: string;
  icon: typeof Globe;
}> = [
  { id: 'website', label: 'Site / Artigo Online', icon: Globe },
  { id: 'book', label: 'Livro', icon: BookOpen },
  { id: 'article', label: 'Artigo Científico', icon: FileText },
  { id: 'youtube', label: 'Vídeo do YouTube', icon: Video },
];

const INITIAL_WEBSITE: WebsiteRefInput = {
  author: '',
  isOrganization: false,
  title: '',
  siteName: '',
  year: '',
  url: '',
  accessDate: '',
};

const INITIAL_BOOK: BookRefInput = {
  authors: '',
  isOrganization: false,
  title: '',
  subtitle: '',
  edition: '',
  city: '',
  publisher: '',
  year: '',
};

const INITIAL_ARTICLE: ArticleRefInput = {
  authors: '',
  isOrganization: false,
  title: '',
  journal: '',
  location: '',
  volume: '',
  number: '',
  pages: '',
  year: '',
};

const INITIAL_YOUTUBE: YoutubeRefInput = {
  title: '',
  channelName: '',
  year: '',
  url: '',
  accessDate: '',
};

function RenderSegments({ segments }: { segments: readonly ReferenceSegment[] }) {
  return (
    <>
      {segments.map((seg, idx) => {
        if (seg.bold && seg.italic) {
          return (
            <strong key={idx} className="font-bold italic">
              {seg.text}
            </strong>
          );
        }
        if (seg.bold) {
          return (
            <strong key={idx} className="font-bold">
              {seg.text}
            </strong>
          );
        }
        if (seg.italic) {
          return (
            <em key={idx} className="italic">
              {seg.text}
            </em>
          );
        }
        return <span key={idx}>{seg.text}</span>;
      })}
    </>
  );
}

async function writeRichClipboard(html: string, plainText: string): Promise<boolean> {
  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.write === 'function' &&
    typeof ClipboardItem !== 'undefined'
  ) {
    try {
      const item = new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([plainText], { type: 'text/plain' }),
      });
      await navigator.clipboard.write([item]);
      return true;
    } catch {
      // cai para fallback de texto puro
    }
  }

  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    try {
      await navigator.clipboard.writeText(plainText);
      return true;
    } catch {
      return false;
    }
  }

  return false;
}

export default function AbntReferenceGen() {
  const formIdPrefix = useId();
  const copyTimerRef = useRef<number | null>(null);

  const [activeTab, setActiveTab] = useState<ReferenceType>('website');
  const [website, setWebsite] = useState<WebsiteRefInput>(INITIAL_WEBSITE);
  const [book, setBook] = useState<BookRefInput>(INITIAL_BOOK);
  const [article, setArticle] = useState<ArticleRefInput>(INITIAL_ARTICLE);
  const [youtube, setYoutube] = useState<YoutubeRefInput>(INITIAL_YOUTUBE);

  const [references, setReferences] = useState<FormattedReference[]>([]);
  const [persistEnabled, setPersistEnabled] = useState<boolean>(true);
  const [storageReady, setStorageReady] = useState<boolean>(false);
  const [exportFont, setExportFont] = useState<AbntFont>('Arial');

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  // Carrega dados salvos do localStorage apenas no cliente (hydration-safe)
  useEffect(() => {
    try {
      const savedPref = window.localStorage.getItem(STORAGE_PREF_KEY);
      const shouldPersist = savedPref === null ? true : savedPref === '1';
      setPersistEnabled(shouldPersist);

      if (shouldPersist) {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as unknown;
          if (Array.isArray(parsed)) {
            setReferences(sortReferencesAlphabetically(parsed as FormattedReference[]));
          }
        }
      }
    } catch {
      // ignora erro de acesso a storage (ex.: modo privado restritivo)
    } finally {
      setStorageReady(true);
    }

    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  // Persiste lista quando ativado
  useEffect(() => {
    if (!storageReady) return;
    try {
      window.localStorage.setItem(STORAGE_PREF_KEY, persistEnabled ? '1' : '0');
      if (persistEnabled) {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(references));
      } else {
        window.localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // ignora erro de quota/acesso
    }
  }, [references, persistEnabled, storageReady]);

  const currentPreview = useMemo<FormattedReference>(() => {
    if (activeTab === 'website') return buildWebsiteReference(website, 'preview');
    if (activeTab === 'book') return buildBookReference(book, 'preview');
    if (activeTab === 'article') return buildArticleReference(article, 'preview');
    return buildYoutubeReference(youtube, 'preview');
  }, [activeTab, website, book, article, youtube]);

  const hasPreviewContent = currentPreview.plainText.length > 0;
  const sortedList = useMemo(() => sortReferencesAlphabetically(references), [references]);

  const flashCopied = (key: string, message: string) => {
    setCopiedKey(key);
    setStatusMessage(message);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedKey(null);
      copyTimerRef.current = null;
    }, 2400);
  };

  const handleLoadExample = () => {
    setErrorMessage('');
    const today = getTodayIsoDate();

    if (activeTab === 'website') {
      setWebsite({
        author: 'Instituto Brasileiro de Geografia e Estatística',
        isOrganization: true,
        title: 'Censo Demográfico 2022: população e domicílios',
        siteName: 'IBGE',
        year: '2023',
        url: 'https://www.ibge.gov.br/estatisticas/sociais/populacao.html',
        accessDate: today,
      });
    } else if (activeTab === 'book') {
      setBook({
        authors: 'Antônio Carlos Gil',
        isOrganization: false,
        title: 'Como elaborar projetos de pesquisa',
        subtitle: '',
        edition: '6',
        city: 'São Paulo',
        publisher: 'Atlas',
        year: '2017',
      });
    } else if (activeTab === 'article') {
      setArticle({
        authors: 'Ana Paula Silva\nCarlos Eduardo Souza Júnior\nMariana Costa\nRafael Almeida',
        isOrganization: false,
        title: 'Uso de tecnologias digitais no ensino superior brasileiro',
        journal: 'Revista Brasileira de Educação',
        location: 'Rio de Janeiro',
        volume: '28',
        number: '1',
        pages: '1-22',
        year: '2023',
      });
    } else {
      setYoutube({
        title: 'Como fazer capa e referências nas normas ABNT',
        channelName: 'FacilitaDoc Educação',
        year: String(new Date().getFullYear()),
        url: 'https://www.youtube.com/watch?v=exemploABNT',
        accessDate: today,
      });
    }

    setStatusMessage('Exemplo preenchido! Confira o resultado formatado e clique em "Adicionar à lista".');
  };

  const handleClearCurrentForm = () => {
    setErrorMessage('');
    if (activeTab === 'website') setWebsite(INITIAL_WEBSITE);
    else if (activeTab === 'book') setBook(INITIAL_BOOK);
    else if (activeTab === 'article') setArticle(INITIAL_ARTICLE);
    else setYoutube(INITIAL_YOUTUBE);
  };

  const handleAddReference = () => {
    setErrorMessage('');
    if (!hasPreviewContent) {
      setErrorMessage('Preencha os campos da referência antes de adicionar à lista.');
      return;
    }

    let created: FormattedReference;
    if (activeTab === 'website') created = buildWebsiteReference(website);
    else if (activeTab === 'book') created = buildBookReference(book);
    else if (activeTab === 'article') created = buildArticleReference(article);
    else created = buildYoutubeReference(youtube);

    setReferences((prev) => sortReferencesAlphabetically([...prev, created]));
    handleClearCurrentForm();
    setStatusMessage('Referência adicionada e lista ordenada alfabeticamente!');
  };

  const handleCopySingle = async (ref: FormattedReference, key: string) => {
    setErrorMessage('');
    const html = buildReferencesClipboardHtml([ref], exportFont);
    const ok = await writeRichClipboard(html, ref.plainText);
    if (!ok) {
      setErrorMessage('Não foi possível copiar automaticamente. Selecione o texto e use Ctrl+C.');
      return;
    }
    flashCopied(key, 'Referência copiada com formatação!');
  };

  const handleCopyAllRich = async () => {
    setErrorMessage('');
    if (sortedList.length === 0) {
      setErrorMessage('Adicione pelo menos uma referência à lista.');
      return;
    }

    const html = buildReferencesClipboardHtml(sortedList, exportFont);
    const plain = buildReferencesPlainText(sortedList);
    const ok = await writeRichClipboard(html, plain);
    if (!ok) {
      setErrorMessage('Não foi possível copiar automaticamente. Tente baixar em Word (.docx).');
      return;
    }
    flashCopied('all', 'Lista copiada com negrito e itálico! Cole direto no Word ou Google Docs.');
  };

  const handleRemoveReference = (id: string) => {
    setReferences((prev) => prev.filter((item) => item.id !== id));
    setStatusMessage('Referência removida da lista.');
  };

  const handleClearList = () => {
    setReferences([]);
    setStatusMessage('Lista de referências limpa.');
  };

  const handleDownloadListDocx = async () => {
    setErrorMessage('');
    if (sortedList.length === 0) {
      setErrorMessage('Adicione pelo menos uma referência antes de baixar o Word.');
      return;
    }

    setIsExporting(true);
    try {
      await exportAbntReferencesDocx(sortedList, { font: exportFont });
      setStatusMessage(
        `Arquivo referencias-abnt-facilitadoc.docx baixado em ${exportFont} 12!`,
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Erro ao gerar o arquivo Word.',
      );
    } finally {
      setIsExporting(false);
    }
  };

  const inputClass =
    'mt-1.5 w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]/60 px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] transition-colors focus:border-[#2563EB] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20';

  return (
    <div className="space-y-6">
      {/* Formulário com abas */}
      <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-xs sm:p-6">
        <div
          role="tablist"
          aria-label="Tipo de fonte bibliográfica"
          className="grid grid-cols-2 gap-2 border-b border-[#E2E8F0] pb-4 lg:grid-cols-4"
        >
          {TAB_CONFIG.map((tab) => {
            const Icon = tab.icon;
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => {
                  setErrorMessage('');
                  setActiveTab(tab.id);
                }}
                className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold transition-colors sm:text-sm ${
                  isSelected
                    ? 'bg-[#2563EB] text-white shadow-xs'
                    : 'bg-[#F8FAFC] text-[#64748B] hover:bg-slate-100 hover:text-[#0F172A]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-medium text-[#64748B]">
            Campos de <strong>{REFERENCE_TYPE_LABELS[activeTab]}</strong> (ABNT NBR 6023:2018)
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleLoadExample}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-[#2563EB] transition-colors hover:border-[#2563EB] hover:bg-blue-50 sm:min-h-[36px]"
            >
              <Sparkles className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
              <span>Preencher exemplo</span>
            </button>
            <button
              type="button"
              onClick={handleClearCurrentForm}
              className="min-h-[44px] rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#64748B] transition-colors hover:bg-slate-50 hover:text-[#0F172A] sm:min-h-[36px]"
            >
              Limpar
            </button>
          </div>
        </div>

        {/* === ABA 1: SITE / ARTIGO ONLINE === */}
        {activeTab === 'website' && (
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor={`${formIdPrefix}-web-author`}
                  className="text-sm font-medium text-[#0F172A]"
                >
                  Autor(es) ou Organização{' '}
                  <span className="text-xs font-normal text-[#64748B]">(opcional; 1 por linha)</span>
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[#475569]">
                  <input
                    type="checkbox"
                    checked={Boolean(website.isOrganization)}
                    onChange={(e) =>
                      setWebsite((prev) => ({ ...prev, isOrganization: e.target.checked }))
                    }
                    className="h-3.5 w-3.5 rounded border-slate-300 text-[#2563EB] focus:ring-[#2563EB]"
                  />
                  <span>É organização/entidade (ex.: IBGE)</span>
                </label>
              </div>
              <input
                id={`${formIdPrefix}-web-author`}
                type="text"
                value={website.author}
                onChange={(e) => setWebsite((prev) => ({ ...prev, author: e.target.value }))}
                placeholder="Ex.: Maria Clara Silva ou Ministério da Educação"
                className={inputClass}
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor={`${formIdPrefix}-web-title`}
                className="block text-sm font-medium text-[#0F172A]"
              >
                Título da página ou artigo
              </label>
              <input
                id={`${formIdPrefix}-web-title`}
                type="text"
                value={website.title}
                onChange={(e) => setWebsite((prev) => ({ ...prev, title: e.target.value }))}
                placeholder="Ex.: Censo Demográfico 2022: população e domicílios"
                className={inputClass}
              />
            </div>

            <div>
              <label
                htmlFor={`${formIdPrefix}-web-site`}
                className="block text-sm font-medium text-[#0F172A]"
              >
                Nome do site
              </label>
              <input
                id={`${formIdPrefix}-web-site`}
                type="text"
                value={website.siteName}
                onChange={(e) => setWebsite((prev) => ({ ...prev, siteName: e.target.value }))}
                placeholder="Ex.: IBGE, G1, Scielo"
                className={inputClass}
              />
            </div>

            <div>
              <label
                htmlFor={`${formIdPrefix}-web-year`}
                className="block text-sm font-medium text-[#0F172A]"
              >
                Ano de publicação
              </label>
              <input
                id={`${formIdPrefix}-web-year`}
                type="text"
                inputMode="numeric"
                maxLength={4}
                value={website.year}
                onChange={(e) =>
                  setWebsite((prev) => ({
                    ...prev,
                    year: e.target.value.replace(/\D/g, '').slice(0, 4),
                  }))
                }
                placeholder="Ex.: 2026"
                className={inputClass}
              />
            </div>

            <div>
              <label
                htmlFor={`${formIdPrefix}-web-url`}
                className="block text-sm font-medium text-[#0F172A]"
              >
                URL (endereço completo)
              </label>
              <input
                id={`${formIdPrefix}-web-url`}
                type="url"
                value={website.url}
                onChange={(e) => setWebsite((prev) => ({ ...prev, url: e.target.value }))}
                placeholder="https://..."
                className={inputClass}
              />
            </div>

            <div>
              <label
                htmlFor={`${formIdPrefix}-web-date`}
                className="block text-sm font-medium text-[#0F172A]"
              >
                Data de acesso
              </label>
              <div className="mt-1.5 flex gap-2">
                <input
                  id={`${formIdPrefix}-web-date`}
                  type="date"
                  value={website.accessDate}
                  onChange={(e) =>
                    setWebsite((prev) => ({ ...prev, accessDate: e.target.value }))
                  }
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]/60 px-3 py-2.5 text-sm text-[#0F172A] focus:border-[#2563EB] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20"
                />
                <button
                  type="button"
                  onClick={() =>
                    setWebsite((prev) => ({ ...prev, accessDate: getTodayIsoDate() }))
                  }
                  className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-[#2563EB] transition-colors hover:border-[#2563EB] hover:bg-blue-50"
                >
                  <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Hoje</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* === ABA 2: LIVRO === */}
        {activeTab === 'book' && (
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor={`${formIdPrefix}-book-authors`}
                  className="text-sm font-medium text-[#0F172A]"
                >
                  Autor(es){' '}
                  <span className="text-xs font-normal text-[#64748B]">
                    (1 por linha; 4+ usa et al.)
                  </span>
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[#475569]">
                  <input
                    type="checkbox"
                    checked={Boolean(book.isOrganization)}
                    onChange={(e) =>
                      setBook((prev) => ({ ...prev, isOrganization: e.target.checked }))
                    }
                    className="h-3.5 w-3.5 rounded border-slate-300 text-[#2563EB] focus:ring-[#2563EB]"
                  />
                  <span>É organização/entidade</span>
                </label>
              </div>
              <textarea
                id={`${formIdPrefix}-book-authors`}
                rows={2}
                value={book.authors}
                onChange={(e) => setBook((prev) => ({ ...prev, authors: e.target.value }))}
                placeholder="Ex.: Antônio Carlos Gil"
                className={inputClass}
              />
            </div>

            <div>
              <label
                htmlFor={`${formIdPrefix}-book-title`}
                className="block text-sm font-medium text-[#0F172A]"
              >
                Título do livro
              </label>
              <input
                id={`${formIdPrefix}-book-title`}
                type="text"
                value={book.title}
                onChange={(e) => setBook((prev) => ({ ...prev, title: e.target.value }))}
                placeholder="Ex.: Como elaborar projetos de pesquisa"
                className={inputClass}
              />
            </div>

            <div>
              <label
                htmlFor={`${formIdPrefix}-book-subtitle`}
                className="block text-sm font-medium text-[#0F172A]"
              >
                Subtítulo <span className="text-xs font-normal text-[#64748B]">(opcional)</span>
              </label>
              <input
                id={`${formIdPrefix}-book-subtitle`}
                type="text"
                value={book.subtitle ?? ''}
                onChange={(e) => setBook((prev) => ({ ...prev, subtitle: e.target.value }))}
                placeholder="Ex.: guia prático para estudantes"
                className={inputClass}
              />
            </div>

            <div>
              <label
                htmlFor={`${formIdPrefix}-book-edition`}
                className="block text-sm font-medium text-[#0F172A]"
              >
                Edição <span className="text-xs font-normal text-[#64748B]">(opcional)</span>
              </label>
              <input
                id={`${formIdPrefix}-book-edition`}
                type="text"
                value={book.edition ?? ''}
                onChange={(e) => setBook((prev) => ({ ...prev, edition: e.target.value }))}
                placeholder="Ex.: 6"
                className={inputClass}
              />
            </div>

            <div>
              <label
                htmlFor={`${formIdPrefix}-book-city`}
                className="block text-sm font-medium text-[#0F172A]"
              >
                Cidade
              </label>
              <input
                id={`${formIdPrefix}-book-city`}
                type="text"
                value={book.city}
                onChange={(e) => setBook((prev) => ({ ...prev, city: e.target.value }))}
                placeholder="Ex.: São Paulo"
                className={inputClass}
              />
            </div>

            <div>
              <label
                htmlFor={`${formIdPrefix}-book-publisher`}
                className="block text-sm font-medium text-[#0F172A]"
              >
                Editora
              </label>
              <input
                id={`${formIdPrefix}-book-publisher`}
                type="text"
                value={book.publisher}
                onChange={(e) => setBook((prev) => ({ ...prev, publisher: e.target.value }))}
                placeholder="Ex.: Atlas"
                className={inputClass}
              />
            </div>

            <div>
              <label
                htmlFor={`${formIdPrefix}-book-year`}
                className="block text-sm font-medium text-[#0F172A]"
              >
                Ano
              </label>
              <input
                id={`${formIdPrefix}-book-year`}
                type="text"
                inputMode="numeric"
                maxLength={4}
                value={book.year}
                onChange={(e) =>
                  setBook((prev) => ({
                    ...prev,
                    year: e.target.value.replace(/\D/g, '').slice(0, 4),
                  }))
                }
                placeholder="Ex.: 2017"
                className={inputClass}
              />
            </div>
          </div>
        )}

        {/* === ABA 3: ARTIGO CIENTÍFICO === */}
        {activeTab === 'article' && (
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="sm:col-span-2 lg:col-span-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor={`${formIdPrefix}-art-authors`}
                  className="text-sm font-medium text-[#0F172A]"
                >
                  Autor(es){' '}
                  <span className="text-xs font-normal text-[#64748B]">
                    (1 por linha; 4+ usa et al.)
                  </span>
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[#475569]">
                  <input
                    type="checkbox"
                    checked={Boolean(article.isOrganization)}
                    onChange={(e) =>
                      setArticle((prev) => ({ ...prev, isOrganization: e.target.checked }))
                    }
                    className="h-3.5 w-3.5 rounded border-slate-300 text-[#2563EB] focus:ring-[#2563EB]"
                  />
                  <span>É organização/entidade</span>
                </label>
              </div>
              <textarea
                id={`${formIdPrefix}-art-authors`}
                rows={2}
                value={article.authors}
                onChange={(e) => setArticle((prev) => ({ ...prev, authors: e.target.value }))}
                placeholder={'Ex.:\nAna Paula Silva\nCarlos Eduardo Souza Júnior'}
                className={inputClass}
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label
                htmlFor={`${formIdPrefix}-art-title`}
                className="block text-sm font-medium text-[#0F172A]"
              >
                Título do artigo
              </label>
              <input
                id={`${formIdPrefix}-art-title`}
                type="text"
                value={article.title}
                onChange={(e) => setArticle((prev) => ({ ...prev, title: e.target.value }))}
                placeholder="Ex.: Uso de tecnologias digitais no ensino superior brasileiro"
                className={inputClass}
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor={`${formIdPrefix}-art-journal`}
                className="block text-sm font-medium text-[#0F172A]"
              >
                Nome da revista / periódico
              </label>
              <input
                id={`${formIdPrefix}-art-journal`}
                type="text"
                value={article.journal}
                onChange={(e) => setArticle((prev) => ({ ...prev, journal: e.target.value }))}
                placeholder="Ex.: Revista Brasileira de Educação"
                className={inputClass}
              />
            </div>

            <div>
              <label
                htmlFor={`${formIdPrefix}-art-location`}
                className="block text-sm font-medium text-[#0F172A]"
              >
                Local <span className="text-xs font-normal text-[#64748B]">(opcional)</span>
              </label>
              <input
                id={`${formIdPrefix}-art-location`}
                type="text"
                value={article.location ?? ''}
                onChange={(e) => setArticle((prev) => ({ ...prev, location: e.target.value }))}
                placeholder="Ex.: Rio de Janeiro"
                className={inputClass}
              />
            </div>

            <div>
              <label
                htmlFor={`${formIdPrefix}-art-vol`}
                className="block text-sm font-medium text-[#0F172A]"
              >
                Volume
              </label>
              <input
                id={`${formIdPrefix}-art-vol`}
                type="text"
                value={article.volume ?? ''}
                onChange={(e) => setArticle((prev) => ({ ...prev, volume: e.target.value }))}
                placeholder="Ex.: 28"
                className={inputClass}
              />
            </div>

            <div>
              <label
                htmlFor={`${formIdPrefix}-art-num`}
                className="block text-sm font-medium text-[#0F172A]"
              >
                Número
              </label>
              <input
                id={`${formIdPrefix}-art-num`}
                type="text"
                value={article.number ?? ''}
                onChange={(e) => setArticle((prev) => ({ ...prev, number: e.target.value }))}
                placeholder="Ex.: 1"
                className={inputClass}
              />
            </div>

            <div>
              <label
                htmlFor={`${formIdPrefix}-art-pages`}
                className="block text-sm font-medium text-[#0F172A]"
              >
                Páginas
              </label>
              <input
                id={`${formIdPrefix}-art-pages`}
                type="text"
                value={article.pages ?? ''}
                onChange={(e) => setArticle((prev) => ({ ...prev, pages: e.target.value }))}
                placeholder="Ex.: 1-22"
                className={inputClass}
              />
            </div>

            <div>
              <label
                htmlFor={`${formIdPrefix}-art-year`}
                className="block text-sm font-medium text-[#0F172A]"
              >
                Ano
              </label>
              <input
                id={`${formIdPrefix}-art-year`}
                type="text"
                inputMode="numeric"
                maxLength={4}
                value={article.year}
                onChange={(e) =>
                  setArticle((prev) => ({
                    ...prev,
                    year: e.target.value.replace(/\D/g, '').slice(0, 4),
                  }))
                }
                placeholder="Ex.: 2023"
                className={inputClass}
              />
            </div>
          </div>
        )}

        {/* === ABA 4: VÍDEO DO YOUTUBE === */}
        {activeTab === 'youtube' && (
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label
                htmlFor={`${formIdPrefix}-yt-title`}
                className="block text-sm font-medium text-[#0F172A]"
              >
                Título do vídeo
              </label>
              <input
                id={`${formIdPrefix}-yt-title`}
                type="text"
                value={youtube.title}
                onChange={(e) => setYoutube((prev) => ({ ...prev, title: e.target.value }))}
                placeholder="Ex.: Como fazer capa e referências nas normas ABNT"
                className={inputClass}
              />
            </div>

            <div>
              <label
                htmlFor={`${formIdPrefix}-yt-channel`}
                className="block text-sm font-medium text-[#0F172A]"
              >
                Nome do canal
              </label>
              <input
                id={`${formIdPrefix}-yt-channel`}
                type="text"
                value={youtube.channelName}
                onChange={(e) => setYoutube((prev) => ({ ...prev, channelName: e.target.value }))}
                placeholder="Ex.: Canal Ciência Fácil"
                className={inputClass}
              />
            </div>

            <div>
              <label
                htmlFor={`${formIdPrefix}-yt-year`}
                className="block text-sm font-medium text-[#0F172A]"
              >
                Ano de publicação
              </label>
              <input
                id={`${formIdPrefix}-yt-year`}
                type="text"
                inputMode="numeric"
                maxLength={4}
                value={youtube.year}
                onChange={(e) =>
                  setYoutube((prev) => ({
                    ...prev,
                    year: e.target.value.replace(/\D/g, '').slice(0, 4),
                  }))
                }
                placeholder="Ex.: 2026"
                className={inputClass}
              />
            </div>

            <div>
              <label
                htmlFor={`${formIdPrefix}-yt-url`}
                className="block text-sm font-medium text-[#0F172A]"
              >
                URL do vídeo
              </label>
              <input
                id={`${formIdPrefix}-yt-url`}
                type="url"
                value={youtube.url}
                onChange={(e) => setYoutube((prev) => ({ ...prev, url: e.target.value }))}
                placeholder="https://www.youtube.com/watch?v=..."
                className={inputClass}
              />
            </div>

            <div>
              <label
                htmlFor={`${formIdPrefix}-yt-date`}
                className="block text-sm font-medium text-[#0F172A]"
              >
                Data de acesso
              </label>
              <div className="mt-1.5 flex gap-2">
                <input
                  id={`${formIdPrefix}-yt-date`}
                  type="date"
                  value={youtube.accessDate}
                  onChange={(e) =>
                    setYoutube((prev) => ({ ...prev, accessDate: e.target.value }))
                  }
                  className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]/60 px-3 py-2.5 text-sm text-[#0F172A] focus:border-[#2563EB] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20"
                />
                <button
                  type="button"
                  onClick={() =>
                    setYoutube((prev) => ({ ...prev, accessDate: getTodayIsoDate() }))
                  }
                  className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-[#2563EB] transition-colors hover:border-[#2563EB] hover:bg-blue-50"
                >
                  <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Hoje</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Preview instantâneo + Ações */}
        <div className="mt-6 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
            Pré-visualização instantânea
          </span>
          <p className="mt-2 min-h-[2rem] break-words text-left text-sm leading-relaxed text-[#0F172A]">
            {hasPreviewContent ? (
              <RenderSegments segments={currentPreview.segments} />
            ) : (
              <span className="text-[#94A3B8]">
                Preencha os campos acima ou clique em &ldquo;Preencher exemplo&rdquo; para ver a
                referência formatada na hora.
              </span>
            )}
          </p>

          <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={handleAddReference}
              disabled={!hasPreviewContent}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
              <span>Adicionar à lista</span>
            </button>

            <button
              type="button"
              onClick={() => void handleCopySingle(currentPreview, 'preview')}
              disabled={!hasPreviewContent}
              className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                copiedKey === 'preview'
                  ? 'border-[#059669] bg-emerald-50 text-[#059669]'
                  : 'border-[#E2E8F0] bg-white text-[#0F172A] hover:border-[#CBD5E1] hover:bg-slate-50'
              }`}
            >
              {copiedKey === 'preview' ? (
                <>
                  <Check className="h-4 w-4" strokeWidth={2.4} aria-hidden="true" />
                  <span>Copiada!</span>
                </>
              ) : (
                <>
                  <ClipboardCopy className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                  <span>Copiar esta referência</span>
                </>
              )}
            </button>
          </div>
        </div>

        {errorMessage && (
          <p
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 sm:text-sm"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </p>
        )}

        <div aria-live="polite" className="min-h-[1.25rem]">
          {statusMessage && !errorMessage && (
            <p className="mt-3 text-xs font-medium text-[#059669] sm:text-sm">{statusMessage}</p>
          )}
        </div>
      </div>

      {/* Lista acumulada de referências */}
      <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-xs sm:p-6">
        <div className="flex flex-col gap-3 border-b border-[#E2E8F0] pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-[#0F172A] sm:text-lg">
              Sua lista de referências ({sortedList.length})
            </h2>
            <p className="text-xs text-[#64748B]">
              Ordenada automaticamente em ordem alfabética (ABNT NBR 6023:2018).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#475569]">
              <input
                type="checkbox"
                checked={persistEnabled}
                onChange={(e) => setPersistEnabled(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-[#2563EB] focus:ring-[#2563EB]"
              />
              <span>Salvar no navegador</span>
            </label>

            {sortedList.length > 0 && (
              <button
                type="button"
                onClick={handleClearList}
                className="min-h-[44px] rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#64748B] transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 sm:min-h-[36px]"
              >
                Limpar lista
              </button>
            )}
          </div>
        </div>

        {sortedList.length === 0 ? (
          <div className="py-10 text-center text-sm text-[#64748B]">
            Nenhuma referência adicionada ainda. Preencha uma fonte acima e clique em{' '}
            <strong>Adicionar à lista</strong>.
          </div>
        ) : (
          <>
            <ul className="mt-4 space-y-3">
              {sortedList.map((ref) => (
                <li
                  key={ref.id}
                  className="flex flex-col gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 sm:flex-row sm:items-start sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <span className="inline-block rounded-full border border-[#E2E8F0] bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#64748B]">
                      {REFERENCE_TYPE_LABELS[ref.type]}
                    </span>
                    <p className="mt-2 break-words text-left text-sm leading-relaxed text-[#0F172A]">
                      <RenderSegments segments={ref.segments} />
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleCopySingle(ref, ref.id)}
                      title="Copiar esta referência"
                      aria-label="Copiar referência"
                      className={`inline-flex h-11 w-11 items-center justify-center rounded-lg border transition-colors sm:h-9 sm:w-9 ${
                        copiedKey === ref.id
                          ? 'border-[#059669] bg-emerald-50 text-[#059669]'
                          : 'border-[#E2E8F0] bg-white text-[#475569] hover:border-[#2563EB] hover:text-[#2563EB]'
                      }`}
                    >
                      {copiedKey === ref.id ? (
                        <Check className="h-4 w-4" strokeWidth={2.4} aria-hidden="true" />
                      ) : (
                        <ClipboardCopy className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveReference(ref.id)}
                      title="Remover referência"
                      aria-label="Remover referência"
                      className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#64748B] transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 sm:h-9 sm:w-9"
                    >
                      <Trash2 className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>

            <div className="mt-5 flex flex-col gap-3 border-t border-[#E2E8F0] pt-5 lg:flex-row lg:items-center lg:justify-between">
              <button
                type="button"
                onClick={() => void handleCopyAllRich()}
                className={`inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold shadow-xs transition-colors ${
                  copiedKey === 'all'
                    ? 'bg-emerald-50 text-[#059669] ring-1 ring-[#059669]'
                    : 'bg-[#2563EB] text-white hover:bg-[#1D4ED8]'
                }`}
              >
                {copiedKey === 'all' ? (
                  <>
                    <Check className="h-4 w-4" strokeWidth={2.4} aria-hidden="true" />
                    <span>Copiado com formatação!</span>
                  </>
                ) : (
                  <>
                    <ClipboardCopy className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                    <span>Copiar com formatação (para Word)</span>
                  </>
                )}
              </button>

              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                <div
                  role="radiogroup"
                  aria-label="Fonte do arquivo Word"
                  className="inline-flex rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-1"
                >
                  {(['Arial', 'Times New Roman'] as const).map((option) => (
                    <button
                      key={option}
                      type="button"
                      role="radio"
                      aria-checked={exportFont === option}
                      onClick={() => setExportFont(option)}
                      className={`min-h-[44px] flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors sm:min-h-[36px] sm:flex-none ${
                        exportFont === option
                          ? 'bg-white text-[#0F172A] shadow-xs'
                          : 'text-[#64748B] hover:text-[#0F172A]'
                      }`}
                    >
                      {option === 'Arial' ? 'Arial 12' : 'Times 12'}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => void handleDownloadListDocx()}
                  disabled={isExporting}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#059669] px-5 py-3 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#047857] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isExporting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />
                      <span>Gerando .docx...</span>
                    </>
                  ) : (
                    <>
                      <FileDown className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                      <span>Baixar lista em Word (.docx)</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      <div className="flex justify-center sm:justify-start">
        <PrivacyBadge />
      </div>
    </div>
  );
}
