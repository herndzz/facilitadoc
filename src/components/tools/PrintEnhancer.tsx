import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileDown,
  FileImage,
  FileText,
  Layers,
  Loader2,
  RotateCw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import PrivacyBadge from '@/components/ui/PrivacyBadge';
import {
  canvasToBlob,
  downloadBlob,
  enhanceDocumentForPrint,
  FILTER_PRESETS,
  loadAndResizeImage,
  rotateCanvas,
  type EnhanceDocumentOptions,
  type FilterMode,
  type PresetId,
  type RotationDegrees,
} from '@/lib/image-filters';
import {
  A4_HEIGHT_MM,
  A4_WIDTH_MM,
  buildDocumentsOnA4Pdf,
  buildSingleImagesPdf,
  computeA4SlotPlacements,
  downloadPdfBytes,
  getPdfPageCount,
  LARGE_PDF_PAGE_WARNING,
  renderPdfPagesToCanvases,
  SAFE_MARGIN_MM,
  type A4LayoutMode,
  type A4ScaleMode,
} from '@/lib/pdf-builder';

type ActiveTab = 'enhance' | 'a4-sheet';
type PreviewView = 'split' | 'after' | 'before';

interface EnhancedPage {
  sourceCanvas: HTMLCanvasElement;
  previewBeforeUrl: string;
}

interface A4PhotoItem {
  id: string;
  name: string;
  canvas: HTMLCanvasElement;
  rotation: RotationDegrees;
  previewUrl: string;
}

interface ProgressState {
  active: boolean;
  label: string;
  current: number;
  total: number;
}

interface PendingLargePdf {
  file: File;
  totalPages: number;
}

const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

function isAcceptedImage(file: File): boolean {
  return (
    ACCEPTED_IMAGE_TYPES.includes(file.type) ||
    /\.(jpe?g|png|webp)$/i.test(file.name)
  );
}

function isPdfFile(file: File): boolean {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
}

function nextRotation(current: RotationDegrees): RotationDegrees {
  return (((current + 90) % 360) as RotationDegrees);
}

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export default function PrintEnhancer() {
  const enhanceInputId = useId();
  const a4InputId = useId();
  const whiteningId = useId();
  const contrastId = useId();

  const [activeTab, setActiveTab] = useState<ActiveTab>('enhance');

  // --- Estado Aba 1: Clarear Documento ---
  const [enhanceFileName, setEnhanceFileName] = useState<string>('');
  const [enhanceIsPdf, setEnhanceIsPdf] = useState(false);
  const [pages, setPages] = useState<EnhancedPage[]>([]);
  const [currentPageIndex, setCurrentPageIndex] = useState(0);
  const [pendingLargePdf, setPendingLargePdf] = useState<PendingLargePdf | null>(null);

  const [mode, setMode] = useState<FilterMode>('bw-economic');
  const [whitening, setWhitening] = useState<number>(72);
  const [contrast, setContrast] = useState<number>(68);
  const [activePreset, setActivePreset] = useState<PresetId | null>('notebook-photo');

  const [previewAfterUrl, setPreviewAfterUrl] = useState<string>('');
  const [previewAfterCanvas, setPreviewAfterCanvas] = useState<HTMLCanvasElement | null>(null);
  const [previewView, setPreviewView] = useState<PreviewView>('split');
  const [splitPercent, setSplitPercent] = useState<number>(50);
  const [isDraggingEnhance, setIsDraggingEnhance] = useState(false);
  const [isFilteringPreview, setIsFilteringPreview] = useState(false);
  const previewJobIdRef = useRef(0);

  // --- Estado Aba 2: Juntar Frente e Verso (A4) ---
  const [a4Items, setA4Items] = useState<A4PhotoItem[]>([]);
  const [a4Layout, setA4Layout] = useState<A4LayoutMode>('stacked-2');
  const [a4Scale, setA4Scale] = useState<A4ScaleMode>('real-rg');
  const [a4AutoBrighten, setA4AutoBrighten] = useState<boolean>(true);
  const [isDraggingA4, setIsDraggingA4] = useState(false);

  // --- Estado geral ---
  const [progress, setProgress] = useState<ProgressState>({
    active: false,
    label: '',
    current: 0,
    total: 0,
  });
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  const currentPage = pages[currentPageIndex] ?? null;

  // Atualiza preview da página atual ao mudar filtro ou página (com debounce suave)
  useEffect(() => {
    if (!currentPage) {
      setPreviewAfterUrl('');
      setPreviewAfterCanvas(null);
      return;
    }

    const jobId = previewJobIdRef.current + 1;
    previewJobIdRef.current = jobId;
    setIsFilteringPreview(true);

    const timer = window.setTimeout(async () => {
      try {
        const processed = await enhanceDocumentForPrint(currentPage.sourceCanvas, {
          mode,
          whitening,
          contrast,
        });

        if (previewJobIdRef.current !== jobId) return;

        const dataUrl = processed.toDataURL('image/jpeg', 0.9);
        setPreviewAfterCanvas(processed);
        setPreviewAfterUrl(dataUrl);
      } catch (err) {
        if (previewJobIdRef.current !== jobId) return;
        setErrorMessage(
          err instanceof Error ? err.message : 'Erro ao aplicar o filtro na imagem.',
        );
      } finally {
        if (previewJobIdRef.current === jobId) {
          setIsFilteringPreview(false);
        }
      }
    }, 110);

    return () => {
      window.clearTimeout(timer);
    };
  }, [currentPage, mode, whitening, contrast]);

  // Posicionamentos em tempo real para o preview da folha A4
  const a4Placements = useMemo(
    () =>
      computeA4SlotPlacements(
        a4Items.map((item) => ({
          width: item.canvas.width,
          height: item.canvas.height,
          rotation: item.rotation,
        })),
        a4Layout,
        a4Scale,
        SAFE_MARGIN_MM,
      ),
    [a4Items, a4Layout, a4Scale],
  );

  const safeMarginLeftPct = (SAFE_MARGIN_MM / A4_WIDTH_MM) * 100;
  const safeMarginTopPct = (SAFE_MARGIN_MM / A4_HEIGHT_MM) * 100;
  const safeMarginWidthPct = ((A4_WIDTH_MM - SAFE_MARGIN_MM * 2) / A4_WIDTH_MM) * 100;
  const safeMarginHeightPct = ((A4_HEIGHT_MM - SAFE_MARGIN_MM * 2) / A4_HEIGHT_MM) * 100;

  const progressPercent =
    progress.total > 0 ? Math.min(100, Math.round((progress.current / progress.total) * 100)) : 0;

  const resetMessages = () => {
    setErrorMessage('');
    setSuccessMessage('');
  };

  // --- Handlers Aba 1 ---
  const processPdfFile = async (file: File, maxPages?: number) => {
    resetMessages();
    setPendingLargePdf(null);
    setProgress({
      active: true,
      label: 'Lendo páginas do PDF no navegador...',
      current: 0,
      total: 1,
    });

    try {
      const result = await renderPdfPagesToCanvases(file, {
        maxDimension: 1800,
        maxPages,
        onProgress: (current, total) => {
          setProgress({
            active: true,
            label: `Convertendo página ${current} de ${total}...`,
            current,
            total,
          });
        },
      });

      const loadedPages: EnhancedPage[] = result.canvases.map((canvas) => ({
        sourceCanvas: canvas,
        previewBeforeUrl: canvas.toDataURL('image/jpeg', 0.85),
      }));

      setEnhanceFileName(file.name);
      setEnhanceIsPdf(true);
      setPages(loadedPages);
      setCurrentPageIndex(0);
      setPreviewView('split');

      if (maxPages && result.totalPages > maxPages) {
        setSuccessMessage(
          `As primeiras ${result.processedPages} de ${result.totalPages} páginas foram carregadas. Ajuste o clareamento e baixe seu PDF.`,
        );
      } else {
        setSuccessMessage(
          `${result.processedPages} ${
            result.processedPages === 1 ? 'página carregada' : 'páginas carregadas'
          }. Ajuste os controles para economizar tinta.`,
        );
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Não foi possível ler este PDF. Verifique se o arquivo não está protegido por senha.',
      );
    } finally {
      setProgress({ active: false, label: '', current: 0, total: 0 });
    }
  };

  const handleEnhanceFile = async (file: File) => {
    resetMessages();
    setPendingLargePdf(null);

    if (isPdfFile(file)) {
      setProgress({
        active: true,
        label: 'Analisando arquivo PDF...',
        current: 0,
        total: 1,
      });

      try {
        const totalPages = await getPdfPageCount(file);
        if (totalPages > LARGE_PDF_PAGE_WARNING) {
          setProgress({ active: false, label: '', current: 0, total: 0 });
          setPendingLargePdf({ file, totalPages });
          return;
        }
        await processPdfFile(file);
      } catch (err) {
        setProgress({ active: false, label: '', current: 0, total: 0 });
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Não foi possível abrir o PDF selecionado.',
        );
      }
      return;
    }

    if (!isAcceptedImage(file)) {
      setErrorMessage('Formato não suportado. Envie uma imagem JPG, PNG, WebP ou um arquivo PDF.');
      return;
    }

    setProgress({
      active: true,
      label: 'Carregando imagem no navegador...',
      current: 1,
      total: 1,
    });

    try {
      const canvas = await loadAndResizeImage(file, 2000);
      setEnhanceFileName(file.name);
      setEnhanceIsPdf(false);
      setPages([
        {
          sourceCanvas: canvas,
          previewBeforeUrl: canvas.toDataURL('image/jpeg', 0.88),
        },
      ]);
      setCurrentPageIndex(0);
      setPreviewView('split');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Erro ao carregar a imagem selecionada.',
      );
    } finally {
      setProgress({ active: false, label: '', current: 0, total: 0 });
    }
  };

  const handleEnhanceInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) {
      void handleEnhanceFile(file);
    }
  };

  const handleEnhanceDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDraggingEnhance(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      void handleEnhanceFile(file);
    }
  };

  const handleApplyPreset = (presetId: PresetId) => {
    const preset = FILTER_PRESETS.find((item) => item.id === presetId);
    if (!preset) return;
    setActivePreset(preset.id);
    setMode(preset.options.mode);
    setWhitening(preset.options.whitening);
    setContrast(preset.options.contrast);
  };

  const handleResetEnhance = () => {
    resetMessages();
    setPendingLargePdf(null);
    setPages([]);
    setEnhanceFileName('');
    setEnhanceIsPdf(false);
    setCurrentPageIndex(0);
    setPreviewAfterUrl('');
    setPreviewAfterCanvas(null);
  };

  const handleDownloadEnhancedPng = async () => {
    resetMessages();
    if (!currentPage) return;

    setProgress({
      active: true,
      label: 'Preparando imagem PNG em alta resolução...',
      current: 1,
      total: 1,
    });

    try {
      const processed =
        previewAfterCanvas ??
        (await enhanceDocumentForPrint(currentPage.sourceCanvas, {
          mode,
          whitening,
          contrast,
        }));
      const blob = await canvasToBlob(processed, 'image/png', 1);
      const suffix = pages.length > 1 ? `-pagina-${currentPageIndex + 1}` : '';
      downloadBlob(blob, `documento-clareado-facilitadoc${suffix}.png`);
      setSuccessMessage('Imagem PNG baixada com sucesso! Confira a dica de economia abaixo.');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Erro ao gerar a imagem PNG.',
      );
    } finally {
      setProgress({ active: false, label: '', current: 0, total: 0 });
    }
  };

  const handleDownloadEnhancedPdf = async () => {
    resetMessages();
    if (pages.length === 0) return;

    const totalSteps = pages.length * 2;
    setProgress({
      active: true,
      label: 'Aplicando clareamento nas páginas...',
      current: 0,
      total: totalSteps,
    });

    try {
      const options: EnhanceDocumentOptions = { mode, whitening, contrast };
      const processedCanvases: HTMLCanvasElement[] = [];

      for (let i = 0; i < pages.length; i += 1) {
        setProgress({
          active: true,
          label: `Clareando página ${i + 1} de ${pages.length}...`,
          current: i + 1,
          total: totalSteps,
        });

        const canvas =
          i === currentPageIndex && previewAfterCanvas
            ? previewAfterCanvas
            : await enhanceDocumentForPrint(pages[i].sourceCanvas, options);
        processedCanvases.push(canvas);
      }

      const pdfBytes = await buildSingleImagesPdf(processedCanvases, (current, total) => {
        setProgress({
          active: true,
          label: `Montando PDF A4 (${current} de ${total})...`,
          current: pages.length + current,
          total: totalSteps,
        });
      });

      downloadPdfBytes(pdfBytes, 'documento-clareado-facilitadoc.pdf');
      setSuccessMessage(
        'PDF pronto para imprimir baixado com sucesso! Confira a dica para economizar tinta logo abaixo.',
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Erro ao gerar o PDF clareado.',
      );
    } finally {
      setProgress({ active: false, label: '', current: 0, total: 0 });
    }
  };

  // --- Handlers Aba 2 (A4) ---
  const handleAddA4Files = async (fileList: FileList | File[]) => {
    resetMessages();
    const files = Array.from(fileList).filter(isAcceptedImage);

    if (files.length === 0) {
      setErrorMessage('Envie imagens JPG, PNG ou WebP (ex.: fotos da frente e do verso).');
      return;
    }

    const availableSlots = Math.max(0, 4 - a4Items.length);
    if (availableSlots === 0) {
      setErrorMessage('Limite de 4 imagens por folha A4 atingido. Remova uma foto para adicionar outra.');
      return;
    }

    const selected = files.slice(0, availableSlots);
    const ignored = files.length - selected.length;

    setProgress({
      active: true,
      label: `Carregando ${selected.length} ${selected.length === 1 ? 'foto' : 'fotos'}...`,
      current: 0,
      total: selected.length,
    });

    try {
      const added: A4PhotoItem[] = [];
      for (let i = 0; i < selected.length; i += 1) {
        const file = selected[i];
        const canvas = await loadAndResizeImage(file, 2000);
        added.push({
          id: createId(),
          name: file.name,
          canvas,
          rotation: 0,
          previewUrl: canvas.toDataURL('image/jpeg', 0.85),
        });
        setProgress({
          active: true,
          label: `Carregando foto ${i + 1} de ${selected.length}...`,
          current: i + 1,
          total: selected.length,
        });
      }

      const nextCount = a4Items.length + added.length;
      setA4Items((prev) => [...prev, ...added]);
      if (nextCount > 2) {
        setA4Layout('grid-2x2');
      }
      if (ignored > 0) {
        setSuccessMessage(
          `Máximo de 4 fotos por folha A4: ${ignored} ${ignored === 1 ? 'imagem extra foi ignorada' : 'imagens extras foram ignoradas'}.`,
        );
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Erro ao carregar uma ou mais imagens.',
      );
    } finally {
      setProgress({ active: false, label: '', current: 0, total: 0 });
    }
  };

  const handleA4InputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (files && files.length > 0) {
      void handleAddA4Files(files);
    }
    event.target.value = '';
  };

  const handleA4Drop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDraggingA4(false);
    if (event.dataTransfer.files && event.dataTransfer.files.length > 0) {
      void handleAddA4Files(event.dataTransfer.files);
    }
  };

  const handleRotateA4Item = (id: string) => {
    setA4Items((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const rotated = nextRotation(item.rotation);
        const rotatedCanvas = rotateCanvas(item.canvas, rotated);
        return {
          ...item,
          rotation: rotated,
          previewUrl: rotatedCanvas.toDataURL('image/jpeg', 0.8),
        };
      }),
    );
  };

  const handleMoveA4Item = (index: number, direction: -1 | 1) => {
    setA4Items((prev) => {
      const targetIndex = index + direction;
      if (targetIndex < 0 || targetIndex >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(targetIndex, 0, moved);
      return copy;
    });
  };

  const handleRemoveA4Item = (id: string) => {
    setA4Items((prev) => prev.filter((item) => item.id !== id));
  };

  const handleDownloadA4Pdf = async () => {
    resetMessages();
    if (a4Items.length === 0) {
      setErrorMessage('Adicione pelo menos 1 foto (ideal 2 a 4) para gerar a folha A4.');
      return;
    }

    const activeCount = Math.min(a4Items.length, a4Layout === 'stacked-2' ? 2 : 4);
    setProgress({
      active: true,
      label: 'Montando folha A4 pronta para impressão...',
      current: 0,
      total: activeCount,
    });

    try {
      const pdfBytes = await buildDocumentsOnA4Pdf(
        a4Items.map((item) => ({ canvas: item.canvas, rotation: item.rotation })),
        a4Layout,
        {
          scaleMode: a4Scale,
          marginMm: SAFE_MARGIN_MM,
          enhance: a4AutoBrighten
            ? { mode: 'color-bright', whitening: 55, contrast: 45 }
            : null,
          onProgress: (current, total) => {
            setProgress({
              active: true,
              label: `Processando documento ${current} de ${total}...`,
              current,
              total,
            });
          },
        },
      );

      downloadPdfBytes(pdfBytes, 'documentos-folha-a4-facilitadoc.pdf');
      setSuccessMessage(
        'Folha A4 baixada com sucesso! Margens seguras de 15 mm aplicadas — confira a dica de economia abaixo.',
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Erro ao montar o PDF da folha A4.',
      );
    } finally {
      setProgress({ active: false, label: '', current: 0, total: 0 });
    }
  };

  const activeA4Limit = a4Layout === 'stacked-2' ? 2 : 4;
  const getA4SlotLabel = (index: number) => {
    if (a4Layout === 'stacked-2') {
      return index === 0 ? 'Frente' : 'Verso';
    }
    return `Documento ${index + 1}`;
  };

  return (
    <div className="space-y-4">
      {/* Abas principais */}
      <div
        role="tablist"
        aria-label="Modos de impressão econômica"
        className="grid grid-cols-1 gap-2 rounded-2xl border border-[#E2E8F0] bg-white p-1.5 shadow-xs sm:grid-cols-2"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'enhance'}
          onClick={() => {
            resetMessages();
            setActiveTab('enhance');
          }}
          className={`flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold transition-colors ${
            activeTab === 'enhance'
              ? 'bg-[#2563EB] text-white shadow-xs'
              : 'text-[#64748B] hover:bg-slate-50 hover:text-[#0F172A]'
          }`}
        >
          <Sparkles className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
          <span>Clarear Documento / Economizar Tinta</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'a4-sheet'}
          onClick={() => {
            resetMessages();
            setActiveTab('a4-sheet');
          }}
          className={`flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold transition-colors ${
            activeTab === 'a4-sheet'
              ? 'bg-[#2563EB] text-white shadow-xs'
              : 'text-[#64748B] hover:bg-slate-50 hover:text-[#0F172A]'
          }`}
        >
          <Layers className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
          <span>Juntar Frente e Verso (RG/CPF) no A4</span>
        </button>
      </div>

      {/* Selo de privacidade em destaque próximo ao upload */}
      <div className="flex justify-center sm:justify-start">
        <PrivacyBadge />
      </div>

      {/* Barra de progresso global */}
      {progress.active && (
        <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-4">
          <div className="flex items-center justify-between gap-3 text-sm font-medium text-[#0F172A]">
            <span className="inline-flex items-center gap-2">
              <Loader2
                className="h-4 w-4 animate-spin text-[#2563EB]"
                strokeWidth={2}
                aria-hidden="true"
              />
              {progress.label}
            </span>
            <span className="tabular-nums text-xs font-semibold text-[#2563EB]">
              {progressPercent}%
            </span>
          </div>
          <div
            role="progressbar"
            aria-valuenow={progressPercent}
            aria-valuemin={0}
            aria-valuemax={100}
            className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-blue-100"
          >
            <div
              className="h-full rounded-full bg-[#2563EB] transition-all duration-150"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>
      )}

      {/* Alertas de erro e sucesso */}
      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      {successMessage && (
        <div
          aria-live="polite"
          className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          <CheckCircle2
            className="mt-0.5 h-4 w-4 shrink-0 text-[#059669]"
            strokeWidth={2}
            aria-hidden="true"
          />
          <span>{successMessage}</span>
        </div>
      )}

      {/* ===== ABA 1: CLAREAR DOCUMENTO ===== */}
      {activeTab === 'enhance' && (
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-xs sm:p-6">
          {/* Aviso de PDF grande (> 20 páginas) */}
          {pendingLargePdf && (
            <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
              <div className="flex items-start gap-2.5">
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0 text-amber-600"
                  strokeWidth={2}
                  aria-hidden="true"
                />
                <div className="space-y-3">
                  <p className="leading-relaxed">
                    Este PDF tem <strong>{pendingLargePdf.totalPages} páginas</strong>. Como tudo
                    acontece na memória do seu dispositivo, processar muitas páginas pode ficar
                    mais lento em celulares. Como deseja continuar?
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void processPdfFile(pendingLargePdf.file, LARGE_PDF_PAGE_WARNING)}
                      className="min-h-[44px] rounded-lg bg-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
                    >
                      Processar primeiras {LARGE_PDF_PAGE_WARNING} páginas (recomendado)
                    </button>
                    <button
                      type="button"
                      onClick={() => void processPdfFile(pendingLargePdf.file)}
                      className="min-h-[44px] rounded-lg border border-amber-300 bg-white px-3.5 py-2 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-100"
                    >
                      Processar todas ({pendingLargePdf.totalPages})
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingLargePdf(null)}
                      className="min-h-[44px] rounded-lg px-3 py-2 text-xs font-medium text-amber-800 hover:underline"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {!currentPage ? (
            <div
              onDragOver={(event) => {
                event.preventDefault();
                setIsDraggingEnhance(true);
              }}
              onDragLeave={() => setIsDraggingEnhance(false)}
              onDrop={handleEnhanceDrop}
              className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-12 text-center transition-colors sm:py-16 ${
                isDraggingEnhance
                  ? 'border-[#2563EB] bg-blue-50/70'
                  : 'border-[#CBD5E1] bg-[#F8FAFC] hover:border-[#2563EB] hover:bg-blue-50/30'
              }`}
            >
              <input
                id={enhanceInputId}
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf,.pdf"
                onChange={handleEnhanceInputChange}
                className="sr-only"
              />
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-[#2563EB]">
                <Upload className="h-7 w-7" strokeWidth={1.8} aria-hidden="true" />
              </span>
              <h2 className="mt-4 text-base font-bold text-[#0F172A] sm:text-lg">
                Arraste sua foto ou PDF aqui
              </h2>
              <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[#64748B] sm:text-sm">
                Aceita <strong>JPG, PNG, WebP ou PDF</strong>. Reduzimos automaticamente fotos muito
                pesadas para até 2000 px para rodar rápido no celular.
              </p>
              <label
                htmlFor={enhanceInputId}
                className="mt-5 inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#2563EB] px-5 py-3 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#1D4ED8]"
              >
                <FileImage className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                <span>Escolher foto ou PDF</span>
              </label>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Coluna de controles */}
              <div className="space-y-5 lg:col-span-5">
                <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#0F172A]">
                      {enhanceFileName}
                    </p>
                    <p className="text-xs text-[#64748B]">
                      {enhanceIsPdf
                        ? `${pages.length} ${pages.length === 1 ? 'página' : 'páginas'} do PDF`
                        : 'Imagem pronta para ajuste'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleResetEnhance}
                    className="min-h-[44px] shrink-0 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-xs font-medium text-[#475569] transition-colors hover:bg-slate-100 hover:text-[#0F172A] sm:min-h-[36px]"
                  >
                    Trocar arquivo
                  </button>
                </div>

                {/* Presets rápidos */}
                <div>
                  <span className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                    Presets rápidos
                  </span>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:grid-cols-1">
                    {FILTER_PRESETS.map((preset) => {
                      const isSelected = activePreset === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => handleApplyPreset(preset.id)}
                          className={`min-h-[44px] rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                            isSelected
                              ? 'border-[#2563EB] bg-blue-50/70 text-[#0F172A]'
                              : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:border-[#CBD5E1]'
                          }`}
                        >
                          <span className="block text-sm font-semibold">{preset.label}</span>
                          <span className="mt-0.5 block text-xs text-[#64748B]">
                            {preset.description}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Modo de filtro */}
                <div>
                  <span className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                    Modo de cor
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setActivePreset(null);
                        setMode('bw-economic');
                      }}
                      className={`min-h-[44px] rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors ${
                        mode === 'bw-economic'
                          ? 'border-[#2563EB] bg-[#2563EB] text-white'
                          : 'border-[#E2E8F0] bg-white text-[#475569] hover:bg-slate-50'
                      }`}
                    >
                      Fundo Branco Econômico (P&amp;B)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActivePreset(null);
                        setMode('color-bright');
                      }}
                      className={`min-h-[44px] rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors ${
                        mode === 'color-bright'
                          ? 'border-[#2563EB] bg-[#2563EB] text-white'
                          : 'border-[#E2E8F0] bg-white text-[#475569] hover:bg-slate-50'
                      }`}
                    >
                      Colorido Clareado
                    </button>
                  </div>
                </div>

                {/* Sliders humanos */}
                <div className="space-y-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
                  <div>
                    <div className="flex items-center justify-between text-sm">
                      <label htmlFor={whiteningId} className="font-semibold text-[#0F172A]">
                        Clarear fundo
                      </label>
                      <span className="tabular-nums text-xs font-semibold text-[#2563EB]">
                        {whitening}%
                      </span>
                    </div>
                    <input
                      id={whiteningId}
                      type="range"
                      min={0}
                      max={100}
                      value={whitening}
                      onChange={(event) => {
                        setActivePreset(null);
                        setWhitening(Number(event.target.value));
                      }}
                      className="mt-2 h-2 w-full cursor-pointer appearance-none rounded-lg bg-slate-200 accent-[#2563EB]"
                    />
                    <p className="mt-1 text-[11px] text-[#64748B]">
                      Remove o fundo cinza ou amarelado para gastar menos tinta.
                    </p>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-sm">
                      <label htmlFor={contrastId} className="font-semibold text-[#0F172A]">
                        Escurecer letras
                      </label>
                      <span className="tabular-nums text-xs font-semibold text-[#2563EB]">
                        {contrast}%
                      </span>
                    </div>
                    <input
                      id={contrastId}
                      type="range"
                      min={0}
                      max={100}
                      value={contrast}
                      onChange={(event) => {
                        setActivePreset(null);
                        setContrast(Number(event.target.value));
                      }}
                      className="mt-2 h-2 w-full cursor-pointer appearance-none rounded-lg bg-slate-200 accent-[#2563EB]"
                    />
                    <p className="mt-1 text-[11px] text-[#64748B]">
                      Deixa textos apagados, caneta e carimbos mais nítidos.
                    </p>
                  </div>
                </div>

                {/* Botões de download */}
                <div className="space-y-2.5 pt-1">
                  <button
                    type="button"
                    onClick={handleDownloadEnhancedPdf}
                    disabled={progress.active}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#059669] px-5 py-3 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#047857] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <FileDown className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                    <span>Baixar PDF pronto para imprimir</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleDownloadEnhancedPng}
                    disabled={progress.active}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#E2E8F0] bg-white px-4 py-2.5 text-sm font-semibold text-[#0F172A] transition-colors hover:border-[#2563EB] hover:bg-blue-50 hover:text-[#2563EB] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Download className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                    <span>
                      Baixar Imagem (PNG)
                      {pages.length > 1 ? ` — Página ${currentPageIndex + 1}` : ''}
                    </span>
                  </button>
                </div>
              </div>

              {/* Coluna de preview Antes e Depois */}
              <div className="space-y-3 lg:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                    <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                    Antes e Depois
                  </span>

                  <div className="inline-flex rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-0.5 text-xs font-semibold">
                    {(
                      [
                        { id: 'split', label: 'Comparar' },
                        { id: 'after', label: 'Só Depois' },
                        { id: 'before', label: 'Só Antes' },
                      ] as const
                    ).map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => setPreviewView(option.id)}
                        className={`min-h-[44px] rounded-md px-2.5 py-1 transition-colors sm:min-h-[34px] ${
                          previewView === option.id
                            ? 'bg-white text-[#0F172A] shadow-xs'
                            : 'text-[#64748B] hover:text-[#0F172A]'
                        }`}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Container comparativo */}
                <div className="relative overflow-hidden rounded-2xl border border-[#E2E8F0] bg-slate-100">
                  <div className="relative mx-auto flex max-h-[540px] items-center justify-center">
                    <img
                      src={currentPage.previewBeforeUrl}
                      alt="Documento original antes do clareamento"
                      className={`block max-h-[540px] w-full select-none object-contain ${
                        previewView === 'after' ? 'invisible' : ''
                      }`}
                    />

                    {previewAfterUrl && previewView !== 'before' && (
                      <img
                        src={previewAfterUrl}
                        alt="Documento clareado pronto para impressão"
                        className="pointer-events-none absolute inset-0 block max-h-[540px] h-full w-full select-none object-contain"
                        style={
                          previewView === 'split'
                            ? { clipPath: `inset(0 0 0 ${splitPercent}%)` }
                            : undefined
                        }
                      />
                    )}

                    {/* Linha divisória do slider comparativo */}
                    {previewView === 'split' && (
                      <>
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-y-0 w-0.5 bg-[#2563EB] shadow-sm"
                          style={{ left: `${splitPercent}%` }}
                        >
                          <span className="absolute top-1/2 left-1/2 flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-[#2563EB] text-white shadow-md">
                            <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={2.2} />
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={splitPercent}
                          onChange={(event) => setSplitPercent(Number(event.target.value))}
                          aria-label="Comparar antes e depois"
                          className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
                        />
                      </>
                    )}

                    {/* Badges discretas Antes / Depois */}
                    {previewView !== 'after' && (
                      <span className="pointer-events-none absolute top-3 left-3 rounded-md bg-[#0F172A]/75 px-2 py-0.5 text-[11px] font-semibold text-white">
                        Antes
                      </span>
                    )}
                    {previewView !== 'before' && (
                      <span className="pointer-events-none absolute top-3 right-3 rounded-md bg-[#059669]/90 px-2 py-0.5 text-[11px] font-semibold text-white">
                        Depois
                      </span>
                    )}

                    {isFilteringPreview && (
                      <span className="pointer-events-none absolute bottom-3 left-1/2 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-white/95 px-3 py-1 text-xs font-medium text-[#0F172A] shadow-sm">
                        <Loader2 className="h-3 w-3 animate-spin text-[#2563EB]" />
                        Atualizando preview...
                      </span>
                    )}
                  </div>
                </div>

                {/* Navegação de páginas para PDFs */}
                {pages.length > 1 && (
                  <div className="flex items-center justify-between rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2">
                    <button
                      type="button"
                      disabled={currentPageIndex === 0}
                      onClick={() => setCurrentPageIndex((prev) => Math.max(0, prev - 1))}
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F172A] transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-[36px]"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Anterior</span>
                    </button>

                    <span className="tabular-nums text-xs font-semibold text-[#475569]">
                      Página {currentPageIndex + 1} de {pages.length}
                    </span>

                    <button
                      type="button"
                      disabled={currentPageIndex === pages.length - 1}
                      onClick={() =>
                        setCurrentPageIndex((prev) => Math.min(pages.length - 1, prev + 1))
                      }
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F172A] transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-[36px]"
                    >
                      <span>Próxima</span>
                      <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===== ABA 2: JUNTAR FRENTE E VERSO (RG/CPF) NO A4 ===== */}
      {activeTab === 'a4-sheet' && (
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-xs sm:p-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Coluna esquerda: upload, lista de cards e controles */}
            <div className="space-y-5 lg:col-span-7">
              <div
                onDragOver={(event) => {
                  event.preventDefault();
                  setIsDraggingA4(true);
                }}
                onDragLeave={() => setIsDraggingA4(false)}
                onDrop={handleA4Drop}
                className={`rounded-2xl border-2 border-dashed p-6 text-center transition-colors ${
                  isDraggingA4
                    ? 'border-[#2563EB] bg-blue-50/70'
                    : 'border-[#CBD5E1] bg-[#F8FAFC] hover:border-[#2563EB] hover:bg-blue-50/30'
                }`}
              >
                <input
                  id={a4InputId}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  onChange={handleA4InputChange}
                  className="sr-only"
                />
                <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-[#2563EB]">
                  <Upload className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
                </span>
                <p className="mt-3 text-sm font-bold text-[#0F172A]">
                  Envie de 2 a 4 fotos (Frente e Verso de RG, CPF ou CNH)
                </p>
                <p className="mt-1 text-xs text-[#64748B]">
                  {a4Items.length}/4 imagens adicionadas • JPG, PNG ou WebP
                </p>
                <label
                  htmlFor={a4InputId}
                  className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#2563EB] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#1D4ED8]"
                >
                  <FileImage className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                  <span>{a4Items.length > 0 ? 'Adicionar mais fotos' : 'Selecionar fotos'}</span>
                </label>
              </div>

              {/* Opções de layout e escala */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <span className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                    Layout na folha A4
                  </span>
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => setA4Layout('stacked-2')}
                      className={`min-h-[44px] w-full rounded-xl border px-3.5 py-2.5 text-left text-xs font-semibold transition-colors ${
                        a4Layout === 'stacked-2'
                          ? 'border-[#2563EB] bg-blue-50 text-[#2563EB]'
                          : 'border-[#E2E8F0] bg-white text-[#475569] hover:bg-slate-50'
                      }`}
                    >
                      2 documentos (Frente e Verso empilhados)
                    </button>
                    <button
                      type="button"
                      onClick={() => setA4Layout('grid-2x2')}
                      className={`min-h-[44px] w-full rounded-xl border px-3.5 py-2.5 text-left text-xs font-semibold transition-colors ${
                        a4Layout === 'grid-2x2'
                          ? 'border-[#2563EB] bg-blue-50 text-[#2563EB]'
                          : 'border-[#E2E8F0] bg-white text-[#475569] hover:bg-slate-50'
                      }`}
                    >
                      Grade 2×2 (4 imagens na mesma folha)
                    </button>
                  </div>
                </div>

                <div>
                  <span className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                    Escala de impressão
                  </span>
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => setA4Scale('real-rg')}
                      className={`min-h-[44px] w-full rounded-xl border px-3.5 py-2.5 text-left text-xs font-semibold transition-colors ${
                        a4Scale === 'real-rg'
                          ? 'border-[#2563EB] bg-blue-50 text-[#2563EB]'
                          : 'border-[#E2E8F0] bg-white text-[#475569] hover:bg-slate-50'
                      }`}
                    >
                      Tamanho real aproximado de RG
                    </button>
                    <button
                      type="button"
                      onClick={() => setA4Scale('fit-slot')}
                      className={`min-h-[44px] w-full rounded-xl border px-3.5 py-2.5 text-left text-xs font-semibold transition-colors ${
                        a4Scale === 'fit-slot'
                          ? 'border-[#2563EB] bg-blue-50 text-[#2563EB]'
                          : 'border-[#E2E8F0] bg-white text-[#475569] hover:bg-slate-50'
                      }`}
                    >
                      Ajustar à folha (maior)
                    </button>
                  </div>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={a4AutoBrighten}
                onClick={() => setA4AutoBrighten((prev) => !prev)}
                className={`flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition-colors ${
                  a4AutoBrighten
                    ? 'border-blue-200 bg-blue-50/50 text-[#0F172A]'
                    : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]'
                }`}
              >
                <div>
                  <span className="block text-sm font-medium">
                    Clarear fundo das fotos automaticamente
                  </span>
                  <span className="block text-xs text-[#64748B]">
                    Suaviza sombras da mesa preservando cores do documento.
                  </span>
                </div>
                <span
                  aria-hidden="true"
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                    a4AutoBrighten ? 'bg-[#2563EB]' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform ${
                      a4AutoBrighten ? 'translate-x-[18px]' : 'translate-x-[3px]'
                    }`}
                  />
                </span>
              </button>

              {/* Cards das imagens adicionadas */}
              {a4Items.length > 0 && (
                <div className="space-y-2.5">
                  <span className="block text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                    Ordem das imagens
                  </span>
                  {a4Items.map((item, index) => {
                    const isExcludedByLayout = index >= activeA4Limit;
                    return (
                      <div
                        key={item.id}
                        className={`flex flex-wrap items-center gap-3 rounded-xl border p-3 ${
                          isExcludedByLayout
                            ? 'border-amber-200 bg-amber-50/60 opacity-80'
                            : 'border-[#E2E8F0] bg-[#F8FAFC]'
                        }`}
                      >
                        <img
                          src={item.previewUrl}
                          alt={item.name}
                          className="h-14 w-16 shrink-0 rounded-lg border border-[#E2E8F0] bg-white object-contain"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-[#0F172A]">
                            {isExcludedByLayout
                              ? `Fora do layout (${a4Layout === 'stacked-2' ? 'máx. 2' : 'máx. 4'})`
                              : getA4SlotLabel(index)}
                          </p>
                          <p className="truncate text-xs text-[#64748B]">
                            {item.name} • {item.rotation}°
                          </p>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleRotateA4Item(item.id)}
                            title="Girar 90°"
                            aria-label={`Girar ${item.name} em 90 graus`}
                            className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#0F172A] transition-colors hover:border-[#2563EB] hover:text-[#2563EB] sm:h-9 sm:w-9"
                          >
                            <RotateCw className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveA4Item(index, -1)}
                            disabled={index === 0}
                            title="Subir"
                            aria-label={`Mover ${item.name} para cima`}
                            className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#0F172A] transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 sm:h-9 sm:w-9"
                          >
                            <ArrowUp className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveA4Item(index, 1)}
                            disabled={index === a4Items.length - 1}
                            title="Descer"
                            aria-label={`Mover ${item.name} para baixo`}
                            className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#0F172A] transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 sm:h-9 sm:w-9"
                          >
                            <ArrowDown className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveA4Item(item.id)}
                            title="Remover"
                            aria-label={`Remover ${item.name}`}
                            className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#64748B] transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 sm:h-9 sm:w-9"
                          >
                            <Trash2 className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <button
                type="button"
                onClick={handleDownloadA4Pdf}
                disabled={a4Items.length === 0 || progress.active}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#059669] px-5 py-3 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#047857] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <FileText className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                <span>Baixar Folha A4 (PDF)</span>
              </button>
            </div>

            {/* Coluna direita: preview ao vivo da folha A4 */}
            <div className="lg:col-span-5">
              <div className="mb-2 flex items-center justify-between text-xs text-[#64748B]">
                <span className="font-semibold uppercase tracking-wider">Preview da folha A4</span>
                <span>Margem segura: 15 mm</span>
              </div>

              <div className="rounded-2xl border border-[#E2E8F0] bg-slate-100 p-4">
                <div
                  className="relative mx-auto w-full max-w-[300px] overflow-hidden rounded-sm border border-[#CBD5E1] bg-white shadow-md"
                  style={{ aspectRatio: '210 / 297' }}
                >
                  {/* Guia visual das margens seguras (15 mm) */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute border border-dashed border-blue-200"
                    style={{
                      left: `${safeMarginLeftPct}%`,
                      top: `${safeMarginTopPct}%`,
                      width: `${safeMarginWidthPct}%`,
                      height: `${safeMarginHeightPct}%`,
                    }}
                  />

                  {a4Items.length === 0 ? (
                    <div className="flex h-full flex-col items-center justify-center px-6 text-center text-[#94A3B8]">
                      <Layers className="h-8 w-8 stroke-[1.5]" aria-hidden="true" />
                      <p className="mt-2 text-xs leading-relaxed">
                        Suas fotos aparecerão posicionadas aqui exatamente como sairão na impressão
                        A4.
                      </p>
                    </div>
                  ) : (
                    a4Placements.map((placement) => {
                      const item = a4Items[placement.index];
                      if (!item) return null;
                      return (
                        <div
                          key={item.id}
                          style={{
                            left: `${placement.leftPct}%`,
                            top: `${placement.topPct}%`,
                            width: `${placement.widthPct}%`,
                            height: `${placement.heightPct}%`,
                          }}
                          className="absolute overflow-hidden rounded-[2px] border border-[#E2E8F0] bg-white shadow-xs"
                        >
                          <img
                            src={item.previewUrl}
                            alt={getA4SlotLabel(placement.index)}
                            className="h-full w-full object-contain"
                          />
                        </div>
                      );
                    })
                  )}
                </div>

                <p className="mt-3 text-center text-[11px] text-[#64748B]">
                  210 × 297 mm • {a4Scale === 'real-rg' ? 'Tamanho real aprox. RG' : 'Ajustar à folha'}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
