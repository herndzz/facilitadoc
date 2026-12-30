export type CaseMode = 'none' | 'sentence' | 'title' | 'upper' | 'lower';

export interface TextStats {
  words: number;
  characters: number;
  charactersNoSpaces: number;
  paragraphs: number;
}

export interface CleanTextOptions {
  fixPdfLines: boolean;
  removeSpaces: boolean;
  removeNoise: boolean;
  caseMode: CaseMode;
}

const PORTUGUESE_ABBREVIATIONS = new Set<string>([
  'p.',
  'pp.',
  'art.',
  'n.',
  'nº.',
  'no.',
  'vol.',
  'cap.',
  'fig.',
  'tab.',
  'dr.',
  'dra.',
  'sr.',
  'sra.',
  'prof.',
  'profa.',
  'etc.',
  'al.',
  'op.',
  'cit.',
  'ed.',
  'org.',
  'ex.',
  'tel.',
  'av.',
  'obs.',
  'ref.',
  'aprox.',
  'min.',
  'máx.',
  'max.',
]);

const PORTUGUESE_LOWER_WORDS = new Set<string>([
  'a',
  'à',
  'às',
  'ao',
  'aos',
  'as',
  'com',
  'da',
  'das',
  'de',
  'do',
  'dos',
  'e',
  'em',
  'na',
  'nas',
  'no',
  'nos',
  'o',
  'os',
  'ou',
  'para',
  'pela',
  'pelas',
  'pelo',
  'pelos',
  'por',
  'sem',
  'sob',
  'sobre',
  'um',
  'uma',
  'uns',
  'umas',
]);

const LIST_ITEM_RE = /^(?:[•●▪◦‣–—-]\s+|\*\s+|\d{1,3}[.)]\s+|[a-zA-Z][.)]\s+)/;
const PARAGRAPH_END_RE = /[.!?…]["'”’»)\]]*$/;
const LOWER_OR_CONTINUATION_START_RE = /^[\p{Ll}\d(]/u;

function normalizeNewlines(text: string): string {
  return text.replace(/\r\n?/g, '\n');
}

function endsWithKnownAbbreviation(line: string): boolean {
  const trimmed = line.trim().replace(/["'”’»)\]]+$/, '');
  const tokens = trimmed.split(/\s+/);
  const lastToken = (tokens[tokens.length - 1] ?? '')
    .replace(/^["'“‘«([]+/, '')
    .toLocaleLowerCase('pt-BR');
  if (PORTUGUESE_ABBREVIATIONS.has(lastToken)) {
    return true;
  }
  // Evita quebrar em "et al." mesmo quando escrito em duas palavras
  if (tokens.length >= 2) {
    const prev = (tokens[tokens.length - 2] ?? '')
      .replace(/^["'“‘«([]+/, '')
      .toLocaleLowerCase('pt-BR');
    if (prev === 'et' && lastToken === 'al.') {
      return true;
    }
  }
  return false;
}

/**
 * Junta linhas quebradas no meio de frases copiadas de PDF,
 * preservando parágrafos reais (linhas vazias duplas ou fim com pontuação)
 * e itens de lista.
 */
export function fixBrokenPdfLines(text: string): string {
  if (!text) return '';

  let normalized = normalizeNewlines(text);

  // Une palavras hifenizadas quebradas no final de linha de PDF (ex.: "informa-\nção" -> "informação")
  normalized = normalized.replace(
    /([\p{L}]{2,})-[ \t]*\n[ \t]*([\p{Ll}])/gu,
    '$1$2',
  );

  // Separa em blocos preservando linhas em branco como delimitadores reais de parágrafo
  const rawBlocks = normalized.split(/\n[ \t]*\n+/);
  const rebuiltBlocks: string[] = [];

  for (const block of rawBlocks) {
    const lines = block
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    if (lines.length === 0) continue;

    let current = lines[0];

    for (let i = 1; i < lines.length; i += 1) {
      const next = lines[i];
      const nextIsListItem = LIST_ITEM_RE.test(next);
      const currentIsListItem = LIST_ITEM_RE.test(current);
      const endsParagraph = PARAGRAPH_END_RE.test(current);
      const abbrevContinuation =
        endsWithKnownAbbreviation(current) && LOWER_OR_CONTINUATION_START_RE.test(next);

      if (nextIsListItem) {
        rebuiltBlocks.push(current);
        current = next;
      } else if (currentIsListItem && !endsParagraph) {
        current = `${current} ${next}`;
      } else if (endsParagraph && !abbrevContinuation) {
        rebuiltBlocks.push(current);
        current = next;
      } else {
        current = `${current} ${next}`;
      }
    }

    rebuiltBlocks.push(current);
  }

  return rebuiltBlocks.join('\n\n');
}

/**
 * Remove espaços múltiplos, tabs extras, caracteres invisíveis de espaço
 * e espaços no início/fim de cada linha.
 */
export function removeExtraSpaces(text: string): string {
  if (!text) return '';

  const normalized = normalizeNewlines(text)
    .replace(/[\u200B\uFEFF]/g, '')
    .replace(/[\u00A0\u2000-\u200A\u202F\u205F\u3000]/g, ' ');

  const cleanedLines = normalized
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim());

  return cleanedLines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Remove hiperlinks soltos e marcações numéricas de cópia da Wikipedia/artigos
 * (ex.: [1], [23], [1, 2], [12-15], [carece de fontes]).
 */
export function removeUrlsAndCitationsNoise(text: string): string {
  if (!text) return '';

  let cleaned = normalizeNewlines(text);

  // Remove URLs soltas preservando pontuação de fechamento da frase
  cleaned = cleaned.replace(
    /(?:https?:\/\/|www\.)[^\s<>()]+?(?=[.,;:!?)\]]*(?:\s|$))/gi,
    '',
  );

  // Remove citações numéricas tipo [1], [23], [1, 2], [12-15], [1–3]
  cleaned = cleaned.replace(/\[\s*\d+(?:\s*[-–,]\s*\d+)*\s*\]/g, '');

  // Remove rótulos editoriais comuns de Wikipedia/artigos
  cleaned = cleaned.replace(
    /\[\s*(?:carece de fontes|nota\s+\d+|editar|citation needed|ver fonte|sem fonte)\s*\]/gi,
    '',
  );

  // Corrige espaços residuais e espaços antes de pontuação sem alterar quebras de linha
  cleaned = cleaned
    .split('\n')
    .map((line) =>
      line
        .replace(/[ \t]+([.,;:!?])/g, '$1')
        .replace(/\(\s*\)/g, '')
        .replace(/[ \t]{2,}/g, ' ')
        .trim(),
    )
    .join('\n');

  return cleaned;
}

/**
 * Transforma capitalização respeitando acentuação e pontuação (. ! ? …) em português.
 */
export function transformCase(text: string, mode: CaseMode): string {
  if (!text || mode === 'none') return text;

  if (mode === 'upper') {
    return text.toLocaleUpperCase('pt-BR');
  }

  if (mode === 'lower') {
    return text.toLocaleLowerCase('pt-BR');
  }

  if (mode === 'sentence') {
    const lowered = text.toLocaleLowerCase('pt-BR');
    // Capitaliza a primeira letra no início do texto, após quebra de linha ou após . ! ? …
    return lowered.replace(
      /(^|[\n]|[.!?…])([\s"'“”‘’«»()[\]]*)(\p{Ll})/gu,
      (_, prefix: string, middle: string, letter: string) =>
        `${prefix}${middle}${letter.toLocaleUpperCase('pt-BR')}`,
    );
  }

  // mode === 'title'
  const lowered = text.toLocaleLowerCase('pt-BR');
  const lines = lowered.split('\n');

  return lines
    .map((line) => {
      let forceCapitalize = true;

      return line.replace(/([\p{L}\p{N}]+)|([:.!?…]+)/gu, (match, word?: string, punct?: string) => {
        if (punct) {
          forceCapitalize = true;
          return punct;
        }

        if (!word) return match;

        const isMinor = !forceCapitalize && PORTUGUESE_LOWER_WORDS.has(word);
        forceCapitalize = false;

        if (isMinor) {
          return word;
        }

        return word.charAt(0).toLocaleUpperCase('pt-BR') + word.slice(1);
      });
    })
    .join('\n');
}

/**
 * Retorna contagem de palavras, caracteres (com e sem espaços) e parágrafos.
 */
export function getTextStats(text: string): TextStats {
  const normalized = normalizeNewlines(text);
  const trimmed = normalized.trim();

  if (!trimmed) {
    return {
      words: 0,
      characters: 0,
      charactersNoSpaces: 0,
      paragraphs: 0,
    };
  }

  const words = trimmed.split(/\s+/).filter(Boolean).length;
  const paragraphs = normalized
    .split(/\n+/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0).length;
  const charactersNoSpaces = normalized.replace(/\s/g, '').length;

  return {
    words,
    characters: normalized.length,
    charactersNoSpaces,
    paragraphs,
  };
}

/**
 * Orquestra todas as etapas de limpeza na ordem ideal.
 */
export function cleanText(text: string, options: CleanTextOptions): string {
  let result = text;

  if (options.fixPdfLines) {
    result = fixBrokenPdfLines(result);
  }

  if (options.removeNoise) {
    result = removeUrlsAndCitationsNoise(result);
  }

  if (options.removeSpaces) {
    result = removeExtraSpaces(result);
  }

  if (options.caseMode !== 'none') {
    result = transformCase(result, options.caseMode);
  }

  return result;
}
