import {
  canvasToBlob,
  downloadBlob,
  enhanceDocumentForPrint,
  rotateCanvas,
  yieldToMainThread,
  type EnhanceDocumentOptions,
  type RotationDegrees,
} from './image-filters.ts';

export const A4_WIDTH_MM = 210;
export const A4_HEIGHT_MM = 297;
export const MM_TO_PT = 72 / 25.4;
export const A4_WIDTH_PT = A4_WIDTH_MM * MM_TO_PT; // ~595.28 pt
export const A4_HEIGHT_PT = A4_HEIGHT_MM * MM_TO_PT; // ~841.89 pt
export const SAFE_MARGIN_MM = 15;
export const SLOT_GAP_MM = 10;
export const LARGE_PDF_PAGE_WARNING = 20;

// Tamanho real aproximado de RG/CNH com borda (em mm)
const RG_REAL_LONG_MM = 105;
const RG_REAL_SHORT_MM = 72;

export type A4LayoutMode = 'stacked-2' | 'grid-2x2';
export type A4ScaleMode = 'real-rg' | 'fit-slot';

export interface A4PlacementInput {
  width: number;
  height: number;
  rotation: RotationDegrees;
}

export interface A4SlotPlacement {
  index: number;
  /** Coordenadas a partir do topo esquerdo em mm (prontas para CSS preview) */
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
  /** Coordenadas percentuais (0..100) relativas à folha A4 */
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
}

export interface A4DocumentItem {
  canvas: HTMLCanvasElement;
  rotation: RotationDegrees;
}

export interface RenderPdfOptions {
  maxDimension?: number;
  maxPages?: number;
  onProgress?: (current: number, total: number) => void;
}

export interface RenderPdfResult {
  canvases: HTMLCanvasElement[];
  totalPages: number;
  processedPages: number;
  isLargePdf: boolean;
}

export interface A4BuildOptions {
  scaleMode?: A4ScaleMode;
  marginMm?: number;
  enhance?: EnhanceDocumentOptions | null;
  onProgress?: (current: number, total: number) => void;
}

/**
 * Calcula o posicionamento exato (em mm e %) de até 4 imagens em uma folha A4
 * respeitando a margem segura (padrão 15 mm). Função pura compartilhada entre
 * o preview visual e a geração final com `pdf-lib`.
 */
export function computeA4SlotPlacements(
  items: readonly A4PlacementInput[],
  layoutMode: A4LayoutMode,
  scaleMode: A4ScaleMode = 'fit-slot',
  marginMm = SAFE_MARGIN_MM,
): A4SlotPlacement[] {
  const maxItems = layoutMode === 'stacked-2' ? 2 : 4;
  const activeItems = items.slice(0, maxItems);
  if (activeItems.length === 0) return [];

  const cols = layoutMode === 'stacked-2' ? 1 : 2;
  const rows = 2;

  const usableWidthMm = A4_WIDTH_MM - marginMm * 2;
  const usableHeightMm = A4_HEIGHT_MM - marginMm * 2;
  const slotWidthMm = (usableWidthMm - SLOT_GAP_MM * (cols - 1)) / cols;
  const slotHeightMm = (usableHeightMm - SLOT_GAP_MM * (rows - 1)) / rows;

  return activeItems.map((item, index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);

    const slotX = marginMm + col * (slotWidthMm + SLOT_GAP_MM);
    const slotY = marginMm + row * (slotHeightMm + SLOT_GAP_MM);

    const isRotated = item.rotation === 90 || item.rotation === 270;
    const naturalW = Math.max(1, isRotated ? item.height : item.width);
    const naturalH = Math.max(1, isRotated ? item.width : item.height);
    const isLandscape = naturalW >= naturalH;

    let boxW = slotWidthMm;
    let boxH = slotHeightMm;

    if (scaleMode === 'real-rg') {
      const targetW = isLandscape ? RG_REAL_LONG_MM : RG_REAL_SHORT_MM;
      const targetH = isLandscape ? RG_REAL_SHORT_MM : RG_REAL_LONG_MM;
      boxW = Math.min(slotWidthMm, targetW);
      boxH = Math.min(slotHeightMm, targetH);
    }

    const fitScale = Math.min(boxW / naturalW, boxH / naturalH);
    const widthMm = naturalW * fitScale;
    const heightMm = naturalH * fitScale;

    const xMm = slotX + (slotWidthMm - widthMm) / 2;
    const yMm = slotY + (slotHeightMm - heightMm) / 2;

    return {
      index,
      xMm,
      yMm,
      widthMm,
      heightMm,
      leftPct: (xMm / A4_WIDTH_MM) * 100,
      topPct: (yMm / A4_HEIGHT_MM) * 100,
      widthPct: (widthMm / A4_WIDTH_MM) * 100,
      heightPct: (heightMm / A4_HEIGHT_MM) * 100,
    };
  });
}

/**
 * Carrega `pdfjs-dist` e o worker estático empacotado pelo Vite (`?url`)
 * somente no navegador (nunca no SSR e sem CDN externa).
 */
async function loadPdfJs() {
  if (typeof window === 'undefined') {
    throw new Error('O leitor de PDF funciona apenas no navegador.');
  }

  const [pdfjsLib, workerUrlModule] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);

  pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrlModule.default;
  return pdfjsLib;
}

/**
 * Lê rapidamente o total de páginas de um arquivo PDF para exibir aviso
 * em documentos muito grandes (acima de 20 páginas) antes de rasterizar.
 */
export async function getPdfPageCount(file: File): Promise<number> {
  const pdfjsLib = await loadPdfJs();
  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjsLib.getDocument({ data });

  try {
    const pdfDoc = await loadingTask.promise;
    return pdfDoc.numPages;
  } finally {
    await loadingTask.destroy();
  }
}

/**
 * Converte páginas de um PDF em canvases prontos para o filtro de clareamento.
 * Processa página a página cedendo à thread principal para não travar a interface.
 */
export async function renderPdfPagesToCanvases(
  file: File,
  options: RenderPdfOptions = {},
): Promise<RenderPdfResult> {
  const { maxDimension = 1800, maxPages, onProgress } = options;
  const pdfjsLib = await loadPdfJs();
  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjsLib.getDocument({ data });

  try {
    const pdfDoc = await loadingTask.promise;
    const totalPages = pdfDoc.numPages;
    const isLargePdf = totalPages > LARGE_PDF_PAGE_WARNING;
    const pagesToProcess = maxPages ? Math.min(totalPages, maxPages) : totalPages;
    const canvases: HTMLCanvasElement[] = [];

    for (let pageNumber = 1; pageNumber <= pagesToProcess; pageNumber += 1) {
      const page = await pdfDoc.getPage(pageNumber);
      try {
        const baseViewport = page.getViewport({ scale: 1 });
        const maxSide = Math.max(baseViewport.width, baseViewport.height);
        const scale = Math.min(2.2, maxDimension / Math.max(1, maxSide));
        const viewport = page.getViewport({ scale });

        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(viewport.width));
        canvas.height = Math.max(1, Math.round(viewport.height));

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          throw new Error('Não foi possível criar o Canvas para renderizar o PDF.');
        }

        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // API do pdfjs-dist v6: passa `canvas` diretamente em RenderParameters
        await page.render({
          canvas,
          viewport,
          intent: 'print',
        }).promise;

        canvases.push(canvas);
        onProgress?.(pageNumber, pagesToProcess);
      } finally {
        page.cleanup();
      }

      if (pageNumber < pagesToProcess) {
        await yieldToMainThread();
      }
    }

    return {
      canvases,
      totalPages,
      processedPages: canvases.length,
      isLargePdf,
    };
  } finally {
    await loadingTask.destroy();
  }
}

/**
 * Monta um PDF A4 com uma página por imagem tratada usando `pdf-lib` (dynamic import).
 */
export async function buildSingleImagesPdf(
  processedCanvases: readonly HTMLCanvasElement[],
  onProgress?: (current: number, total: number) => void,
): Promise<Uint8Array> {
  if (typeof window === 'undefined') {
    throw new Error('A geração de PDF funciona apenas no navegador.');
  }

  if (processedCanvases.length === 0) {
    throw new Error('Nenhuma página processada para gerar o PDF.');
  }

  const { PDFDocument } = await import('pdf-lib');
  const pdfDoc = await PDFDocument.create();
  const marginPt = 10 * MM_TO_PT;
  const maxWidthPt = A4_WIDTH_PT - marginPt * 2;
  const maxHeightPt = A4_HEIGHT_PT - marginPt * 2;

  for (let i = 0; i < processedCanvases.length; i += 1) {
    const canvas = processedCanvases[i];
    const jpegBlob = await canvasToBlob(canvas, 'image/jpeg', 0.9);
    const jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());
    const embeddedImage = await pdfDoc.embedJpg(jpegBytes);

    const scale = Math.min(maxWidthPt / embeddedImage.width, maxHeightPt / embeddedImage.height);
    const drawWidth = embeddedImage.width * scale;
    const drawHeight = embeddedImage.height * scale;

    const page = pdfDoc.addPage([A4_WIDTH_PT, A4_HEIGHT_PT]);
    page.drawImage(embeddedImage, {
      x: (A4_WIDTH_PT - drawWidth) / 2,
      y: (A4_HEIGHT_PT - drawHeight) / 2,
      width: drawWidth,
      height: drawHeight,
    });

    onProgress?.(i + 1, processedCanvases.length);
    if (i + 1 < processedCanvases.length) {
      await yieldToMainThread();
    }
  }

  return pdfDoc.save();
}

/**
 * Monta uma folha A4 com 2 a 4 documentos (ex.: Frente e Verso do RG/CPF/CNH)
 * centralizados com margens seguras de impressão (15 mm).
 */
export async function buildDocumentsOnA4Pdf(
  images: readonly A4DocumentItem[],
  layoutMode: A4LayoutMode,
  options: A4BuildOptions = {},
): Promise<Uint8Array> {
  if (typeof window === 'undefined') {
    throw new Error('A geração de PDF funciona apenas no navegador.');
  }

  const maxItems = layoutMode === 'stacked-2' ? 2 : 4;
  const activeItems = images.slice(0, maxItems);
  if (activeItems.length === 0) {
    throw new Error('Adicione pelo menos uma imagem para gerar a folha A4.');
  }

  const { scaleMode = 'real-rg', marginMm = SAFE_MARGIN_MM, enhance = null, onProgress } = options;

  const placements = computeA4SlotPlacements(
    activeItems.map((item) => ({
      width: item.canvas.width,
      height: item.canvas.height,
      rotation: item.rotation,
    })),
    layoutMode,
    scaleMode,
    marginMm,
  );

  const { PDFDocument } = await import('pdf-lib');
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([A4_WIDTH_PT, A4_HEIGHT_PT]);

  for (let i = 0; i < activeItems.length; i += 1) {
    const item = activeItems[i];
    const placement = placements[i];

    let canvasToEmbed = rotateCanvas(item.canvas, item.rotation);
    if (enhance) {
      canvasToEmbed = await enhanceDocumentForPrint(canvasToEmbed, enhance);
    }

    const jpegBlob = await canvasToBlob(canvasToEmbed, 'image/jpeg', 0.92);
    const jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());
    const embeddedImage = await pdfDoc.embedJpg(jpegBytes);

    const drawWidthPt = placement.widthMm * MM_TO_PT;
    const drawHeightPt = placement.heightMm * MM_TO_PT;
    const drawXPt = placement.xMm * MM_TO_PT;
    // PDF usa origem no canto inferior esquerdo
    const drawYPt = A4_HEIGHT_PT - (placement.yMm + placement.heightMm) * MM_TO_PT;

    page.drawImage(embeddedImage, {
      x: drawXPt,
      y: drawYPt,
      width: drawWidthPt,
      height: drawHeightPt,
    });

    onProgress?.(i + 1, activeItems.length);
    if (i + 1 < activeItems.length) {
      await yieldToMainThread();
    }
  }

  return pdfDoc.save();
}

/**
 * Baixa um array de bytes PDF no navegador.
 */
export function downloadPdfBytes(bytes: Uint8Array, filename: string): void {
  const safeCopy = new Uint8Array(bytes.byteLength);
  safeCopy.set(bytes);
  const blob = new Blob([safeCopy], { type: 'application/pdf' });
  downloadBlob(blob, filename);
}
