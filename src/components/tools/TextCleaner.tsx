import { useEffect, useId, useRef, useState } from 'react';
import {
  Check,
  ClipboardCopy,
  FileDown,
  Loader2,
  RotateCcw,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import PrivacyBadge from '@/components/ui/PrivacyBadge';
import { exportTextToAbntDocx, type AbntFont } from '@/lib/docx-builder';
import { cleanText, getTextStats, type CaseMode } from '@/lib/text-utils';

const MESSY_EXAMPLE_TEXT = `A   metodologia  científica  é  um  conjunto  de  procedi-
mentos   utilizados   para   orientar   o   desenvolvi-
mento  de  pesquisas  acadêmicas  [1].    Mais  detalhes
podem  ser  consultados  em  https://exemplo.com.br/artigo-abnt
antes  da  entrega  final  do  trabalho  [23].

Segundo  as  normas  da  ABNT  (p.
12),  a  clareza  na  escrita  e  a  padronização
visual  facilitam  a  leitura  pela  banca  avaliadora  [4, 5].
    ESSE   PARÁGRAFO   VEIO   TODO   EM   MAIÚSCULAS   e   com
tabs		extras   no   meio   da   frase   [carece de fontes].`;

interface ToggleRowProps {
  id: string;
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

function ToggleRow({ id, label, description, checked, onChange }: ToggleRowProps) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`group flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
        checked
          ? 'border-blue-200 bg-blue-50/50 text-[#0F172A]'
          : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B] hover:border-[#CBD5E1] hover:text-[#0F172A]'
      }`}
    >
      <div className="min-w-0">
        <span className="block text-sm font-medium leading-snug">{label}</span>
        {description && (
          <span className="mt-0.5 block text-xs leading-snug text-[#64748B]">{description}</span>
        )}
      </div>
      <span
        aria-hidden="true"
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
          checked ? 'bg-[#2563EB]' : 'bg-slate-300'
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform ${
            checked ? 'translate-x-[18px]' : 'translate-x-[3px]'
          }`}
        />
      </span>
    </button>
  );
}

export default function TextCleaner() {
  const textareaId = useId();
  const caseSelectId = useId();
  const copyTimeoutRef = useRef<number | null>(null);

  const [text, setText] = useState('');
  const [previousText, setPreviousText] = useState<string | null>(null);

  const [fixPdfLines, setFixPdfLines] = useState(true);
  const [removeSpaces, setRemoveSpaces] = useState(true);
  const [removeNoise, setRemoveNoise] = useState(true);
  const [caseMode, setCaseMode] = useState<CaseMode>('none');

  const [selectedFont, setSelectedFont] = useState<AbntFont>('Arial');
  const [firstLineIndent, setFirstLineIndent] = useState(true);

  const [copied, setCopied] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const stats = getTextStats(text);
  const hasText = stats.words > 0;

  useEffect(() => {
    return () => {
      if (copyTimeoutRef.current !== null) {
        window.clearTimeout(copyTimeoutRef.current);
      }
    };
  }, []);

  const clearFeedback = () => {
    setErrorMessage('');
  };

  const handleLoadExample = () => {
    clearFeedback();
    setPreviousText(text.trim().length > 0 ? text : null);
    setText(MESSY_EXAMPLE_TEXT);
    setCopied(false);
    setStatusMessage('Exemplo bagunçado inserido. Clique em "Limpar Texto" para testar.');
  };

  const handleClearField = () => {
    clearFeedback();
    if (text.length > 0) {
      setPreviousText(text);
    }
    setText('');
    setCopied(false);
    setStatusMessage('Campo limpo.');
  };

  const handleUndo = () => {
    if (previousText === null) return;
    clearFeedback();
    setText(previousText);
    setPreviousText(null);
    setCopied(false);
    setStatusMessage('Alteração desfeita.');
  };

  const handleCleanText = () => {
    clearFeedback();
    if (!text.trim()) {
      setErrorMessage('Cole ou digite um texto antes de limpar.');
      return;
    }

    const cleaned = cleanText(text, {
      fixPdfLines,
      removeSpaces,
      removeNoise,
      caseMode,
    });

    if (cleaned === text) {
      setStatusMessage('O texto já está limpo de acordo com as opções marcadas.');
      return;
    }

    setPreviousText(text);
    setText(cleaned);
    setCopied(false);
    setStatusMessage('Texto limpo com sucesso. Pronto para copiar ou baixar em Word.');
  };

  const handleCopy = async () => {
    clearFeedback();
    if (!text.trim()) {
      setErrorMessage('Não há texto para copiar.');
      return;
    }

    let success = false;

    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(text);
        success = true;
      } catch {
        success = false;
      }
    }

    if (!success) {
      try {
        const temp = document.createElement('textarea');
        temp.value = text;
        temp.setAttribute('readonly', '');
        temp.style.position = 'fixed';
        temp.style.opacity = '0';
        document.body.appendChild(temp);
        temp.select();
        const docWithLegacyCopy = document as Document & {
          execCommand?: (commandId: string) => boolean;
        };
        success = Boolean(docWithLegacyCopy.execCommand?.('copy'));
        document.body.removeChild(temp);
      } catch {
        success = false;
      }
    }

    if (!success) {
      setErrorMessage('Não foi possível copiar automaticamente. Selecione o texto e use Ctrl+C.');
      return;
    }

    setCopied(true);
    setStatusMessage('Texto copiado para a área de transferência.');

    if (copyTimeoutRef.current !== null) {
      window.clearTimeout(copyTimeoutRef.current);
    }
    copyTimeoutRef.current = window.setTimeout(() => {
      setCopied(false);
      copyTimeoutRef.current = null;
    }, 2500);
  };

  const handleExportDocx = async () => {
    clearFeedback();
    if (!text.trim()) {
      setErrorMessage('Cole ou digite um texto antes de baixar o arquivo Word.');
      return;
    }

    setIsExporting(true);
    setStatusMessage('Gerando arquivo Word (.docx) na ABNT...');

    try {
      await exportTextToAbntDocx(text, {
        font: selectedFont,
        firstLineIndent,
      });
      setStatusMessage(
        `Arquivo documento-abnt-facilitadoc.docx gerado em ${selectedFont} 12 com sucesso.`,
      );
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Erro ao gerar o arquivo Word. Tente novamente.';
      setErrorMessage(message);
      setStatusMessage('');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-xs sm:p-6">
        {/* Topo da área de texto */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <label
            htmlFor={textareaId}
            className="text-sm font-semibold text-[#0F172A] sm:text-base"
          >
            Cole seu texto bagunçado abaixo
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleLoadExample}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-[#2563EB] transition-colors hover:border-[#2563EB] hover:bg-blue-50 sm:min-h-[36px]"
            >
              <Sparkles className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
              <span>Colar exemplo bagunçado</span>
            </button>

            {previousText !== null && (
              <button
                type="button"
                onClick={handleUndo}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-medium text-[#475569] transition-colors hover:bg-slate-50 hover:text-[#0F172A] sm:min-h-[36px]"
              >
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                <span>Desfazer</span>
              </button>
            )}

            {text.length > 0 && (
              <button
                type="button"
                onClick={handleClearField}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-medium text-[#64748B] transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 sm:min-h-[36px]"
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                <span>Limpar campo</span>
              </button>
            )}
          </div>
        </div>

        {/* Textarea principal */}
        <div className="mt-3">
          <textarea
            id={textareaId}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              if (errorMessage) setErrorMessage('');
              if (copied) setCopied(false);
            }}
            placeholder="Cole aqui o texto copiado de PDF, site, e-mail ou Wikipedia..."
            spellCheck={true}
            className="min-h-[220px] w-full resize-y rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]/50 px-4 py-3.5 text-sm leading-relaxed text-[#0F172A] placeholder:text-[#94A3B8] transition-colors focus:border-[#2563EB] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 sm:min-h-[260px] sm:text-[0.95rem]"
          />
        </div>

        {/* Estatísticas em tempo real */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums">
            <span>
              <strong className="font-semibold text-[#0F172A]">{stats.words}</strong>{' '}
              {stats.words === 1 ? 'palavra' : 'palavras'}
            </span>
            <span>
              <strong className="font-semibold text-[#0F172A]">{stats.characters}</strong>{' '}
              {stats.characters === 1 ? 'caractere' : 'caracteres'}
            </span>
            <span>
              <strong className="font-semibold text-[#0F172A]">{stats.paragraphs}</strong>{' '}
              {stats.paragraphs === 1 ? 'parágrafo' : 'parágrafos'}
            </span>
          </div>

          <span className="text-[11px] text-[#94A3B8]">
            Dica: você também pode editar o texto direto na caixa acima.
          </span>
        </div>

        {/* Opções de limpeza */}
        <div className="mt-5 border-t border-[#E2E8F0] pt-5">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <ToggleRow
              id="toggle-pdf-lines"
              label="Consertar quebras de linha de PDF"
              checked={fixPdfLines}
              onChange={setFixPdfLines}
            />
            <ToggleRow
              id="toggle-extra-spaces"
              label="Tirar espaços extras"
              checked={removeSpaces}
              onChange={setRemoveSpaces}
            />
            <ToggleRow
              id="toggle-noise"
              label="Remover links e colchetes [1]"
              checked={removeNoise}
              onChange={setRemoveNoise}
            />
            <ToggleRow
              id="toggle-first-line"
              label="Recuo de 1,25 cm no parágrafo (Word)"
              checked={firstLineIndent}
              onChange={setFirstLineIndent}
            />
          </div>

          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
              <label
                htmlFor={caseSelectId}
                className="shrink-0 text-sm font-medium text-[#0F172A]"
              >
                Maiúsculas / Minúsculas:
              </label>
              <select
                id={caseSelectId}
                value={caseMode}
                onChange={(event) => setCaseMode(event.target.value as CaseMode)}
                className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm text-[#0F172A] transition-colors focus:border-[#2563EB] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20"
              >
                <option value="none">Manter original</option>
                <option value="sentence">Frase normal (primeira letra maiúscula)</option>
                <option value="title">Título (Iniciais em Maiúscula)</option>
                <option value="upper">TUDO MAIÚSCULO</option>
                <option value="lower">tudo minúsculo</option>
              </select>
            </div>
          </div>
        </div>

        {/* Barra de ações principais */}
        <div className="mt-5 flex flex-col gap-3 border-t border-[#E2E8F0] pt-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={handleCleanText}
              disabled={!hasText}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-5 py-3 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Wand2 className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
              <span>Limpar Texto</span>
            </button>

            <button
              type="button"
              onClick={handleCopy}
              disabled={!hasText}
              className={`inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                copied
                  ? 'border-[#059669] bg-emerald-50 text-[#059669]'
                  : 'border-[#E2E8F0] bg-white text-[#0F172A] hover:border-[#CBD5E1] hover:bg-slate-50'
              }`}
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4" strokeWidth={2.4} aria-hidden="true" />
                  <span>Copiado!</span>
                </>
              ) : (
                <>
                  <ClipboardCopy className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                  <span>Copiar texto limpo</span>
                </>
              )}
            </button>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div
              role="radiogroup"
              aria-label="Escolha a fonte do documento Word"
              className="inline-flex rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-1"
            >
              {(['Arial', 'Times New Roman'] as const).map((font) => {
                const isSelected = selectedFont === font;
                const label = font === 'Arial' ? 'Arial 12' : 'Times 12';
                return (
                  <button
                    key={font}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => setSelectedFont(font)}
                    className={`min-h-[44px] flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors sm:min-h-[36px] sm:flex-none ${
                      isSelected
                        ? 'bg-white text-[#0F172A] shadow-xs'
                        : 'text-[#64748B] hover:text-[#0F172A]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleExportDocx}
              disabled={!hasText || isExporting}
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
                  <span>Baixar em Word (.docx) na ABNT</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Feedback acessível */}
        {errorMessage && (
          <p
            role="alert"
            className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 sm:text-sm"
          >
            {errorMessage}
          </p>
        )}

        <div aria-live="polite" className="min-h-[1.25rem]">
          {statusMessage && !errorMessage && (
            <p className="mt-3 text-xs font-medium text-[#059669] sm:text-sm">{statusMessage}</p>
          )}
        </div>
      </div>

      {/* Selo de privacidade logo abaixo da área de ação */}
      <div className="flex justify-center sm:justify-start">
        <PrivacyBadge />
      </div>
    </div>
  );
}
