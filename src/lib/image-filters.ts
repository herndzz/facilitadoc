export type FilterMode = 'bw-economic' | 'color-bright';

export type PresetId = 'notebook-photo' | 'dark-pdf' | 'boleto-doc';

export type RotationDegrees = 0 | 90 | 180 | 270;

export interface EnhanceDocumentOptions {
  mode: FilterMode;
  /** 0 a 100 — nível de clareamento do fundo do papel */
  whitening: number;
  /** 0 a 100 — nitidez / escurecimento do texto */
  contrast: number;
}

export interface FilterPreset {
  readonly id: PresetId;
  readonly label: string;
  readonly description: string;
  readonly options: EnhanceDocumentOptions;
}

export const FILTER_PRESETS: readonly FilterPreset[] = [
  {
    id: 'notebook-photo',
    label: 'Foto de Caderno',
    description: 'Remove sombra e papel cinza mantendo letras bem pretas',
    options: {
      mode: 'bw-economic',
      whitening: 72,
      contrast: 68,
    },
  },
  {
    id: 'dark-pdf',
    label: 'PDF Escuro',
    description: 'Limpa fundo acinzentado de apostilas escaneadas para gastar menos tinta',
    options: {
      mode: 'bw-economic',
      whitening: 82,
      contrast: 75,
    },
  },
  {
    id: 'boleto-doc',
    label: 'Boleto/Documento',
    description: 'Clareia o papel preservando cores de carimbos, logos e assinaturas',
    options: {
      mode: 'color-bright',
      whitening: 62,
      contrast: 58,
    },
  },
] as const;

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

/**
 * Cede controle à thread principal do navegador para evitar travamentos em celulares.
 */
export function yieldToMainThread(): Promise<void> {
  if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
    return new Promise((resolve) => {
      window.requestAnimationFrame(() => resolve());
    });
  }
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

/**
 * Função pura de curva de níveis (black point / white point + gamma).
 * Retorna um inteiro entre 0 e 255.
 */
export function computeLevelsValue(
  value: number,
  whitePoint: number,
  blackPoint: number,
  gamma = 1,
): number {
  const safeWhite = Math.max(whitePoint, blackPoint + 1);
  if (value <= blackPoint) return 0;
  if (value >= safeWhite) return 255;

  const normalized = (value - blackPoint) / (safeWhite - blackPoint);
  const safeGamma = gamma > 0 ? gamma : 1;
  const curved = Math.pow(normalized, safeGamma);
  return Math.round(clamp(curved * 255, 0, 255));
}

/**
 * Lê uma foto (JPG/PNG/WebP), limita o maior lado a `maxDimension` (padrão 2000px)
 * para economizar RAM em celulares e libera `URL.createObjectURL` após uso.
 */
export async function loadAndResizeImage(
  file: File,
  maxDimension = 2000,
): Promise<HTMLCanvasElement> {
  const objectUrl = URL.createObjectURL(file);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('Não foi possível abrir esta imagem.'));
      element.src = objectUrl;
    });

    const srcWidth = img.naturalWidth || img.width;
    const srcHeight = img.naturalHeight || img.height;

    if (srcWidth <= 0 || srcHeight <= 0) {
      throw new Error('Dimensões inválidas da imagem selecionada.');
    }

    const scale = Math.min(1, maxDimension / Math.max(srcWidth, srcHeight));
    const targetWidth = Math.max(1, Math.round(srcWidth * scale));
    const targetHeight = Math.max(1, Math.round(srcHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Não foi possível inicializar o Canvas 2D no navegador.');
    }

    // Preenche fundo branco para evitar fundo preto em PNGs transparentes
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetWidth, targetHeight);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    return canvas;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Cria um novo canvas rotacionado em 0°, 90°, 180° ou 270°.
 */
export function rotateCanvas(
  sourceCanvas: HTMLCanvasElement,
  degrees: RotationDegrees,
): HTMLCanvasElement {
  const normalized = (((degrees % 360) + 360) % 360) as RotationDegrees;
  if (normalized === 0) {
    const copy = document.createElement('canvas');
    copy.width = sourceCanvas.width;
    copy.height = sourceCanvas.height;
    const ctx = copy.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, copy.width, copy.height);
      ctx.drawImage(sourceCanvas, 0, 0);
    }
    return copy;
  }

  const swap = normalized === 90 || normalized === 270;
  const output = document.createElement('canvas');
  output.width = swap ? sourceCanvas.height : sourceCanvas.width;
  output.height = swap ? sourceCanvas.width : sourceCanvas.height;

  const ctx = output.getContext('2d');
  if (!ctx) {
    throw new Error('Não foi possível rotacionar a imagem no navegador.');
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, output.width, output.height);
  ctx.translate(output.width / 2, output.height / 2);
  ctx.rotate((normalized * Math.PI) / 180);
  ctx.drawImage(sourceCanvas, -sourceCanvas.width / 2, -sourceCanvas.height / 2);

  return output;
}

interface BackgroundGrid {
  cols: number;
  rows: number;
  r: Float32Array;
  g: Float32Array;
  b: Float32Array;
  l: Float32Array;
}

/**
 * Estima a cor/iluminação local do papel em uma grade de blocos usando
 * histograma de 32 bins (percentil ~85%), com suavização 3x3 para evitar faixas.
 * Não usa OpenCV — 100% rápido em TypedArrays.
 */
function estimateBackgroundGrid(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): BackgroundGrid {
  const cols = clamp(Math.round(width / 80), 8, 24);
  const rows = clamp(Math.round(height / 80), 8, 24);
  const totalCells = cols * rows;

  const rawR = new Float32Array(totalCells);
  const rawG = new Float32Array(totalCells);
  const rawB = new Float32Array(totalCells);
  const rawL = new Float32Array(totalCells);

  const BINS = 32;
  const hist = new Uint32Array(BINS);
  const sumR = new Float64Array(BINS);
  const sumG = new Float64Array(BINS);
  const sumB = new Float64Array(BINS);

  const cellW = width / cols;
  const cellH = height / rows;

  for (let row = 0; row < rows; row += 1) {
    const y0 = Math.floor(row * cellH);
    const y1 = Math.min(height, Math.ceil((row + 1) * cellH));
    const stepY = Math.max(1, Math.floor((y1 - y0) / 24));

    for (let col = 0; col < cols; col += 1) {
      const x0 = Math.floor(col * cellW);
      const x1 = Math.min(width, Math.ceil((col + 1) * cellW));
      const stepX = Math.max(1, Math.floor((x1 - x0) / 24));

      hist.fill(0);
      sumR.fill(0);
      sumG.fill(0);
      sumB.fill(0);

      let count = 0;
      for (let y = y0; y < y1; y += stepY) {
        const rowOffset = y * width * 4;
        for (let x = x0; x < x1; x += stepX) {
          const i = rowOffset + x * 4;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          const bin = Math.min(BINS - 1, lum >> 3);

          hist[bin] += 1;
          sumR[bin] += r;
          sumG[bin] += g;
          sumB[bin] += b;
          count += 1;
        }
      }

      const idx = row * cols + col;
      if (count === 0) {
        rawR[idx] = 255;
        rawG[idx] = 255;
        rawB[idx] = 255;
        rawL[idx] = 255;
        continue;
      }

      // Percentil ~85º captura o tom do papel mesmo em regiões com texto denso
      const target = Math.max(1, Math.floor(count * 0.85));
      let acc = 0;
      let chosenBin = BINS - 1;
      for (let bIdx = 0; bIdx < BINS; bIdx += 1) {
        acc += hist[bIdx];
        if (acc >= target) {
          chosenBin = bIdx;
          break;
        }
      }

      // Média suave dos bins ao redor do percentil escolhido para cor estável
      let accCount = 0;
      let accR = 0;
      let accG = 0;
      let accB = 0;
      const binStart = Math.max(0, chosenBin - 1);
      const binEnd = Math.min(BINS - 1, chosenBin + 1);
      for (let bIdx = binStart; bIdx <= binEnd; bIdx += 1) {
        accCount += hist[bIdx];
        accR += sumR[bIdx];
        accG += sumG[bIdx];
        accB += sumB[bIdx];
      }

      // Evita dividir por valores muito baixos caso um bloco seja quase todo preto (ex.: margem/capa)
      const bgR = Math.max(60, accCount > 0 ? accR / accCount : 255);
      const bgG = Math.max(60, accCount > 0 ? accG / accCount : 255);
      const bgB = Math.max(60, accCount > 0 ? accB / accCount : 255);

      rawR[idx] = bgR;
      rawG[idx] = bgG;
      rawB[idx] = bgB;
      rawL[idx] = 0.299 * bgR + 0.587 * bgG + 0.114 * bgB;
    }
  }

  // Suavização 3x3 entre blocos vizinhos para transição sem emendas
  const smoothR = new Float32Array(totalCells);
  const smoothG = new Float32Array(totalCells);
  const smoothB = new Float32Array(totalCells);
  const smoothL = new Float32Array(totalCells);

  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      let sR = 0;
      let sG = 0;
      let sB = 0;
      let sL = 0;
      let weightSum = 0;

      for (let dy = -1; dy <= 1; dy += 1) {
        const ny = clamp(row + dy, 0, rows - 1);
        for (let dx = -1; dx <= 1; dx += 1) {
          const nx = clamp(col + dx, 0, cols - 1);
          const weight = dy === 0 && dx === 0 ? 4 : dy === 0 || dx === 0 ? 2 : 1;
          const nIdx = ny * cols + nx;
          sR += rawR[nIdx] * weight;
          sG += rawG[nIdx] * weight;
          sB += rawB[nIdx] * weight;
          sL += rawL[nIdx] * weight;
          weightSum += weight;
        }
      }

      const idx = row * cols + col;
      smoothR[idx] = sR / weightSum;
      smoothG[idx] = sG / weightSum;
      smoothB[idx] = sB / weightSum;
      smoothL[idx] = sL / weightSum;
    }
  }

  return { cols, rows, r: smoothR, g: smoothG, b: smoothB, l: smoothL };
}

/**
 * Aplica processamento adaptativo em Canvas 2D para deixar o fundo do papel branco (#FFFFFF)
 * e o texto nítido para impressão econômica.
 */
export async function enhanceDocumentForPrint(
  sourceCanvas: HTMLCanvasElement,
  options: EnhanceDocumentOptions,
): Promise<HTMLCanvasElement> {
  const width = sourceCanvas.width;
  const height = sourceCanvas.height;

  const output = document.createElement('canvas');
  output.width = width;
  output.height = height;

  const srcCtx = sourceCanvas.getContext('2d');
  const outCtx = output.getContext('2d');
  if (!srcCtx || !outCtx) {
    throw new Error('Não foi possível acessar o contexto 2D do Canvas.');
  }

  const whitening = clamp(options.whitening, 0, 100) / 100;
  const contrast = clamp(options.contrast, 0, 100) / 100;

  const imageData = srcCtx.getImageData(0, 0, width, height);
  const src = imageData.data;
  const outImageData = outCtx.createImageData(width, height);
  const dst = outImageData.data;

  // Estima iluminação local do papel para eliminar sombras e amarelado
  const bg = estimateBackgroundGrid(src, width, height);
  await yieldToMainThread();

  // Parâmetros derivados dos controles humanos
  // whitePoint menor => mais pixels viram branco puro (#FFFFFF)
  const whitePoint = Math.round(252 - whitening * 68); // ~252 até ~184
  // blackPoint maior + gamma maior => letras mais escuras e nítidas
  const blackPoint = Math.round(12 + contrast * 92); // ~12 até ~104
  const gamma = 0.85 + contrast * 0.95; // ~0.85 até ~1.80
  const bgStrength = 0.35 + whitening * 0.65; // quanto da correção local de fundo é aplicada

  // Pré-calcula tabela LUT de 256 posições para máximo desempenho
  const lut = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i += 1) {
    lut[i] = computeLevelsValue(i, whitePoint, blackPoint, gamma);
  }

  const colorWhitePoint = Math.round(252 - whitening * 46); // mais suave para preservar carimbos
  const colorBlackPoint = Math.round(6 + contrast * 56);
  const colorGamma = 0.9 + contrast * 0.55;
  const colorLut = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i += 1) {
    colorLut[i] = computeLevelsValue(i, colorWhitePoint, colorBlackPoint, colorGamma);
  }

  const maxCol = bg.cols - 1;
  const maxRow = bg.rows - 1;
  const chunkRows = 380;

  for (let yStart = 0; yStart < height; yStart += chunkRows) {
    const yEnd = Math.min(height, yStart + chunkRows);

    for (let y = yStart; y < yEnd; y += 1) {
      const gy = height > 1 ? ((y + 0.5) / height) * bg.rows - 0.5 : 0;
      const clampedGy = clamp(gy, 0, maxRow);
      const r0 = Math.floor(clampedGy);
      const r1 = Math.min(maxRow, r0 + 1);
      const ty = clampedGy - r0;
      const invTy = 1 - ty;
      const rowOff0 = r0 * bg.cols;
      const rowOff1 = r1 * bg.cols;
      const pixelRowOff = y * width * 4;

      for (let x = 0; x < width; x += 1) {
        const gx = width > 1 ? ((x + 0.5) / width) * bg.cols - 0.5 : 0;
        const clampedGx = clamp(gx, 0, maxCol);
        const c0 = Math.floor(clampedGx);
        const c1 = Math.min(maxCol, c0 + 1);
        const tx = clampedGx - c0;
        const invTx = 1 - tx;

        const w00 = invTx * invTy;
        const w10 = tx * invTy;
        const w01 = invTx * ty;
        const w11 = tx * ty;

        const i00 = rowOff0 + c0;
        const i10 = rowOff0 + c1;
        const i01 = rowOff1 + c0;
        const i11 = rowOff1 + c1;

        const p = pixelRowOff + x * 4;
        const r = src[p];
        const g = src[p + 1];
        const b = src[p + 2];

        if (options.mode === 'bw-economic') {
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          const localBgL =
            bg.l[i00] * w00 + bg.l[i10] * w10 + bg.l[i01] * w01 + bg.l[i11] * w11;

          // Mistura luminância original com versão normalizada pela iluminação local do papel
          const normalizedLum = clamp((lum / localBgL) * 246, 0, 255);
          const blendedLum = lum * (1 - bgStrength) + normalizedLum * bgStrength;
          const gray = lut[Math.round(clamp(blendedLum, 0, 255))];

          dst[p] = gray;
          dst[p + 1] = gray;
          dst[p + 2] = gray;
          dst[p + 3] = 255;
        } else {
          // Colorido Clareado: normaliza cada canal contra a cor local do papel
          const localBgR =
            bg.r[i00] * w00 + bg.r[i10] * w10 + bg.r[i01] * w01 + bg.r[i11] * w11;
          const localBgG =
            bg.g[i00] * w00 + bg.g[i10] * w10 + bg.g[i01] * w01 + bg.g[i11] * w11;
          const localBgB =
            bg.b[i00] * w00 + bg.b[i10] * w10 + bg.b[i01] * w01 + bg.b[i11] * w11;

          const normR = clamp((r / localBgR) * 250, 0, 255);
          const normG = clamp((g / localBgG) * 250, 0, 255);
          const normB = clamp((b / localBgB) * 250, 0, 255);

          let outR = colorLut[Math.round(r * (1 - bgStrength) + normR * bgStrength)];
          let outG = colorLut[Math.round(g * (1 - bgStrength) + normG * bgStrength)];
          let outB = colorLut[Math.round(b * (1 - bgStrength) + normB * bgStrength)];

          // Em áreas claras de baixa saturação (papel), força branco mais puro sem apagar carimbos coloridos
          const maxCh = Math.max(outR, outG, outB);
          const minCh = Math.min(outR, outG, outB);
          const sat = maxCh > 0 ? (maxCh - minCh) / maxCh : 0;
          const avg = (outR + outG + outB) / 3;
          const paperThreshold = 236 - whitening * 32;

          if (avg >= paperThreshold && sat < 0.16) {
            outR = 255;
            outG = 255;
            outB = 255;
          } else if (sat >= 0.14) {
            // Reforço sutil de saturação para manter carimbos e assinaturas legíveis
            const boost = 1 + contrast * 0.25;
            const lumOut = 0.299 * outR + 0.587 * outG + 0.114 * outB;
            outR = clamp(Math.round(lumOut + (outR - lumOut) * boost), 0, 255);
            outG = clamp(Math.round(lumOut + (outG - lumOut) * boost), 0, 255);
            outB = clamp(Math.round(lumOut + (outB - lumOut) * boost), 0, 255);
          }

          dst[p] = outR;
          dst[p + 1] = outG;
          dst[p + 2] = outB;
          dst[p + 3] = 255;
        }
      }
    }

    if (yEnd < height) {
      await yieldToMainThread();
    }
  }

  outCtx.putImageData(outImageData, 0, 0);
  return output;
}

/**
 * Converte um canvas em Blob de imagem (PNG ou JPEG).
 */
export function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType = 'image/png',
  quality = 0.92,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Não foi possível exportar a imagem processada.'));
          return;
        }
        resolve(blob);
      },
      mimeType,
      quality,
    );
  });
}

/**
 * Dispara o download de um Blob no navegador e libera a URL temporária.
 */
export function downloadBlob(blob: Blob, filename: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
}
