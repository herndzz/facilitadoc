export type ReferenceType = 'website' | 'book' | 'article' | 'youtube';

export interface ReferenceSegment {
  text: string;
  bold?: boolean;
  italic?: boolean;
}

export interface FormattedReference {
  id: string;
  type: ReferenceType;
  segments: ReferenceSegment[];
  plainText: string;
  html: string;
  sortKey: string;
}

export interface WebsiteRefInput {
  author: string;
  isOrganization?: boolean;
  title: string;
  siteName: string;
  year: string;
  url: string;
  accessDate: string; // YYYY-MM-DD
}

export interface BookRefInput {
  authors: string;
  isOrganization?: boolean;
  title: string;
  subtitle?: string;
  edition?: string;
  city: string;
  publisher: string;
  year: string;
}

export interface ArticleRefInput {
  authors: string;
  isOrganization?: boolean;
  title: string;
  journal: string;
  location?: string;
  volume?: string;
  number?: string;
  pages?: string;
  year: string;
}

export interface YoutubeRefInput {
  title: string;
  channelName: string;
  year: string;
  url: string;
  accessDate: string; // YYYY-MM-DD
}

/**
 * Abreviações oficiais dos meses na ABNT NBR 6023:2018.
 * Atenção: "maio" NÃO leva ponto final.
 */
export const ABNT_MONTH_ABBR = [
  'jan.',
  'fev.',
  'mar.',
  'abr.',
  'maio',
  'jun.',
  'jul.',
  'ago.',
  'set.',
  'out.',
  'nov.',
  'dez.',
] as const;

const PORTUGUESE_AGNOMES = new Set<string>([
  'junior',
  'júnior',
  'jr',
  'jr.',
  'filho',
  'neto',
  'sobrinho',
  'segundo',
  'terceiro',
]);

const PORTUGUESE_NAME_PARTICLES = new Set<string>([
  'da',
  'das',
  'de',
  'do',
  'dos',
  'e',
  'del',
  'della',
  'di',
  'van',
  'von',
]);

function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function stripTrailingPunct(value: string): string {
  return value.replace(/[.,;:\s]+$/, '');
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ref-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Converte um único nome para o formato ABNT `SOBRENOME, Nome`.
 * Trata agnomes brasileiros (`Júnior`, `Filho`, `Neto`, `Sobrinho` etc.)
 * e preserva preposições junto ao prenome.
 */
export function formatSingleAuthorAbnt(rawName: string): string {
  const cleaned = normalizeWhitespace(rawName).replace(/[.;]+$/, '');
  if (!cleaned) return '';

  // Já está no formato "SOBRENOME, Nome"
  if (cleaned.includes(',')) {
    const [rawLast, ...rest] = cleaned.split(',');
    const last = normalizeWhitespace(rawLast).toLocaleUpperCase('pt-BR');
    const first = normalizeWhitespace(rest.join(','));
    return first ? `${last}, ${first}` : last;
  }

  const tokens = cleaned.split(' ');
  if (tokens.length === 1) {
    return tokens[0].toLocaleUpperCase('pt-BR');
  }

  const lastLower = tokens[tokens.length - 1].toLocaleLowerCase('pt-BR');
  if (tokens.length >= 3 && PORTUGUESE_AGNOMES.has(lastLower)) {
    const surname = `${tokens[tokens.length - 2]} ${tokens[tokens.length - 1]}`.toLocaleUpperCase(
      'pt-BR',
    );
    const given = tokens.slice(0, -2).join(' ');
    return `${surname}, ${given}`;
  }

  const surname = tokens[tokens.length - 1].toLocaleUpperCase('pt-BR');
  const given = tokens.slice(0, -1).join(' ');
  return `${surname}, ${given}`;
}

/**
 * Formata 1, 2, 3 ou 4+ autores segundo a ABNT NBR 6023:2018.
 * Com 4 ou mais autores, mantém o primeiro seguido de `et al.` em itálico.
 */
export function formatAuthorsAbnt(
  rawAuthors: string,
  isOrganization = false,
): ReferenceSegment[] {
  const cleaned = rawAuthors.replace(/\r\n?/g, '\n').trim();
  if (!cleaned) return [];

  if (isOrganization) {
    const org = stripTrailingPunct(normalizeWhitespace(cleaned)).toLocaleUpperCase('pt-BR');
    return org ? [{ text: `${org}.` }] : [];
  }

  const entries = cleaned
    .split(/\n+|;+/)
    .map((entry) => formatSingleAuthorAbnt(entry))
    .filter((entry) => entry.length > 0);

  if (entries.length === 0) return [];

  if (entries.length <= 3) {
    return [{ text: `${entries.join('; ')}.` }];
  }

  return [
    { text: `${entries[0]} ` },
    { text: 'et al.', italic: true },
  ];
}

/**
 * Para obras sem autoria definida, a ABNT NBR 6023:2018 determina entrada pela
 * primeira palavra significativa do título em MAIÚSCULAS (incluindo artigo inicial).
 */
function buildTitleEntrySegments(title: string): ReferenceSegment[] {
  const cleaned = stripTrailingPunct(normalizeWhitespace(title));
  if (!cleaned) return [];

  const words = cleaned.split(' ');
  const firstWord = words[0].toLocaleUpperCase('pt-BR');

  // Se começar com artigo simples, coloca artigo + primeira palavra em maiúsculas
  const isLeadingArticle = ['o', 'a', 'os', 'as', 'um', 'uma', 'uns', 'umas'].includes(
    words[0].toLocaleLowerCase('pt-BR'),
  );

  if (isLeadingArticle && words.length >= 2) {
    const secondWord = words[1].toLocaleUpperCase('pt-BR');
    const rest = words.slice(2).join(' ');
    return [{ text: rest ? `${firstWord} ${secondWord} ${rest}` : `${firstWord} ${secondWord}` }];
  }

  const rest = words.slice(1).join(' ');
  return [{ text: rest ? `${firstWord} ${rest}` : firstWord }];
}

/**
 * Formata data ISO (`YYYY-MM-DD`) no padrão ABNT: `5 maio 2026` ou `14 jan. 2026`.
 */
export function formatAbntAccessDate(isoDate: string): string {
  const trimmed = isoDate.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return trimmed;

  const year = match[1];
  const monthIndex = Number(match[2]) - 1;
  const day = Number(match[3]);

  if (monthIndex < 0 || monthIndex > 11 || day < 1 || day > 31) {
    return trimmed;
  }

  return `${day} ${ABNT_MONTH_ABBR[monthIndex]} ${year}`;
}

/**
 * Retorna a data local atual no formato ISO (`YYYY-MM-DD`).
 */
export function getTodayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function finalizeSegments(segments: ReferenceSegment[]): ReferenceSegment[] {
  const merged: ReferenceSegment[] = [];
  for (const seg of segments) {
    if (!seg.text) continue;
    const prev = merged[merged.length - 1];
    if (
      prev &&
      Boolean(prev.bold) === Boolean(seg.bold) &&
      Boolean(prev.italic) === Boolean(seg.italic)
    ) {
      prev.text += seg.text;
    } else {
      merged.push({ ...seg });
    }
  }
  return merged;
}

export function segmentsToPlainText(segments: readonly ReferenceSegment[]): string {
  return segments.map((seg) => seg.text).join('').trim();
}

export function segmentsToHtml(segments: readonly ReferenceSegment[]): string {
  return segments
    .map((seg) => {
      const escaped = escapeHtml(seg.text);
      if (seg.bold && seg.italic) return `<strong><em>${escaped}</em></strong>`;
      if (seg.bold) return `<strong>${escaped}</strong>`;
      if (seg.italic) return `<em>${escaped}</em>`;
      return escaped;
    })
    .join('');
}

function buildFormattedReference(
  type: ReferenceType,
  rawSegments: ReferenceSegment[],
  id?: string,
): FormattedReference {
  const segments = finalizeSegments(rawSegments);
  const plainText = segmentsToPlainText(segments);
  const html = segmentsToHtml(segments);
  const sortKey = plainText
    .replace(/^[^\p{L}\p{N}]+/u, '')
    .toLocaleLowerCase('pt-BR');

  return {
    id: id ?? generateId(),
    type,
    segments,
    plainText,
    html,
    sortKey,
  };
}

function stripLeadingPrefix(value: string, prefixPattern: RegExp): string {
  return normalizeWhitespace(value).replace(prefixPattern, '');
}

/**
 * Monta referência de Site / Artigo Online (ABNT NBR 6023:2018).
 */
export function buildWebsiteReference(
  input: WebsiteRefInput,
  id?: string,
): FormattedReference {
  const segments: ReferenceSegment[] = [];
  const authorSegs = formatAuthorsAbnt(input.author, input.isOrganization);
  const title = stripTrailingPunct(normalizeWhitespace(input.title));
  const siteName = stripTrailingPunct(normalizeWhitespace(input.siteName));
  const year = stripTrailingPunct(normalizeWhitespace(input.year));
  const url = normalizeWhitespace(input.url);
  const accessDate = formatAbntAccessDate(input.accessDate);

  if (authorSegs.length > 0) {
    segments.push(...authorSegs, { text: ' ' });
    if (title) {
      if (siteName) {
        segments.push({ text: `${title}. ` });
      } else {
        segments.push({ text: title, bold: true }, { text: '. ' });
      }
    }
  } else if (title) {
    const entry = buildTitleEntrySegments(title);
    if (siteName) {
      segments.push(...entry, { text: '. ' });
    } else {
      segments.push(
        ...entry.map((s) => ({ ...s, bold: true })),
        { text: '. ' },
      );
    }
  }

  if (siteName) {
    segments.push({ text: siteName, bold: true });
    if (year) {
      segments.push({ text: `, ${year}.` });
    } else {
      segments.push({ text: '.' });
    }
  } else if (year) {
    segments.push({ text: `${year}.` });
  }

  if (url) {
    if (segments.length > 0 && !segments[segments.length - 1].text.endsWith(' ')) {
      segments.push({ text: ' ' });
    }
    segments.push({ text: `Disponível em: ${url}.` });
  }

  if (accessDate) {
    if (segments.length > 0 && !segments[segments.length - 1].text.endsWith(' ')) {
      segments.push({ text: ' ' });
    }
    segments.push({ text: `Acesso em: ${accessDate}.` });
  }

  return buildFormattedReference('website', segments, id);
}

/**
 * Monta referência de Livro (ABNT NBR 6023:2018).
 */
export function buildBookReference(input: BookRefInput, id?: string): FormattedReference {
  const segments: ReferenceSegment[] = [];
  const authorSegs = formatAuthorsAbnt(input.authors, input.isOrganization);
  const title = stripTrailingPunct(normalizeWhitespace(input.title));
  const subtitle = stripTrailingPunct(normalizeWhitespace(input.subtitle ?? ''));
  const editionRaw = stripTrailingPunct(normalizeWhitespace(input.edition ?? ''));
  const city = stripTrailingPunct(normalizeWhitespace(input.city));
  const publisher = stripTrailingPunct(normalizeWhitespace(input.publisher));
  const year = stripTrailingPunct(normalizeWhitespace(input.year));

  if (authorSegs.length > 0) {
    segments.push(...authorSegs, { text: ' ' });
    if (title) {
      segments.push({ text: title, bold: true });
    }
  } else if (title) {
    const entry = buildTitleEntrySegments(title);
    segments.push(...entry.map((s) => ({ ...s, bold: true })));
  }

  if (title) {
    if (subtitle) {
      segments.push({ text: `: ${subtitle}.` });
    } else {
      segments.push({ text: '.' });
    }
  }

  if (editionRaw) {
    const edNumber = editionRaw.replace(/\.?\s*(?:ed\.?|edição|ª|a)$/i, '').trim();
    const formattedEd = /^\d+$/.test(edNumber) ? `${edNumber}. ed.` : `${editionRaw}.`;
    segments.push({ text: ` ${formattedEd}` });
  }

  const pubParts: string[] = [];
  if (city && publisher) {
    pubParts.push(`${city}: ${publisher}`);
  } else if (city) {
    pubParts.push(`${city}: [s. n.]`);
  } else if (publisher) {
    pubParts.push(`[S. l.]: ${publisher}`);
  }

  if (year) {
    if (pubParts.length > 0) {
      segments.push({ text: ` ${pubParts[0]}, ${year}.` });
    } else {
      segments.push({ text: ` ${year}.` });
    }
  } else if (pubParts.length > 0) {
    segments.push({ text: ` ${pubParts[0]}.` });
  }

  return buildFormattedReference('book', segments, id);
}

/**
 * Monta referência de Artigo Científico (ABNT NBR 6023:2018).
 */
export function buildArticleReference(
  input: ArticleRefInput,
  id?: string,
): FormattedReference {
  const segments: ReferenceSegment[] = [];
  const authorSegs = formatAuthorsAbnt(input.authors, input.isOrganization);
  const title = stripTrailingPunct(normalizeWhitespace(input.title));
  const journal = stripTrailingPunct(normalizeWhitespace(input.journal));
  const location = stripTrailingPunct(normalizeWhitespace(input.location ?? ''));
  const volume = stripTrailingPunct(stripLeadingPrefix(input.volume ?? '', /^v\.?\s*/i));
  const number = stripTrailingPunct(stripLeadingPrefix(input.number ?? '', /^n\.?\s*/i));
  const pages = stripTrailingPunct(stripLeadingPrefix(input.pages ?? '', /^p\.?\s*/i));
  const year = stripTrailingPunct(normalizeWhitespace(input.year));

  if (authorSegs.length > 0) {
    segments.push(...authorSegs, { text: ' ' });
    if (title) {
      segments.push({ text: `${title}. ` });
    }
  } else if (title) {
    segments.push(...buildTitleEntrySegments(title), { text: '. ' });
  }

  if (journal) {
    segments.push({ text: journal, bold: true });
    const details: string[] = [];
    if (location) details.push(location);
    if (volume) details.push(`v. ${volume}`);
    if (number) details.push(`n. ${number}`);
    if (pages) details.push(`p. ${pages}`);
    if (year) details.push(year);

    if (details.length > 0) {
      segments.push({ text: `, ${details.join(', ')}.` });
    } else {
      segments.push({ text: '.' });
    }
  } else {
    const details: string[] = [];
    if (location) details.push(location);
    if (volume) details.push(`v. ${volume}`);
    if (number) details.push(`n. ${number}`);
    if (pages) details.push(`p. ${pages}`);
    if (year) details.push(year);
    if (details.length > 0) {
      segments.push({ text: `${details.join(', ')}.` });
    }
  }

  return buildFormattedReference('article', segments, id);
}

/**
 * Monta referência de Vídeo do YouTube (ABNT NBR 6023:2018).
 */
export function buildYoutubeReference(
  input: YoutubeRefInput,
  id?: string,
): FormattedReference {
  const segments: ReferenceSegment[] = [];
  const title = stripTrailingPunct(normalizeWhitespace(input.title));
  const channel = stripTrailingPunct(normalizeWhitespace(input.channelName)).toLocaleUpperCase(
    'pt-BR',
  );
  const year = stripTrailingPunct(normalizeWhitespace(input.year));
  const url = normalizeWhitespace(input.url);
  const accessDate = formatAbntAccessDate(input.accessDate);

  if (channel) {
    segments.push({ text: `${channel}. ` });
    if (title) {
      segments.push({ text: title, bold: true }, { text: '. ' });
    }
  } else if (title) {
    const entry = buildTitleEntrySegments(title);
    segments.push(...entry.map((s) => ({ ...s, bold: true })), { text: '. ' });
  }

  if (year) {
    segments.push({ text: `YouTube, ${year}.` });
  } else {
    segments.push({ text: 'YouTube.' });
  }

  if (url) {
    segments.push({ text: ` Disponível em: ${url}.` });
  }

  if (accessDate) {
    segments.push({ text: ` Acesso em: ${accessDate}.` });
  }

  return buildFormattedReference('youtube', segments, id);
}

/**
 * Ordena referências em ordem alfabética (padrão ABNT pt-BR).
 */
export function sortReferencesAlphabetically(
  refs: readonly FormattedReference[],
): FormattedReference[] {
  return [...refs].sort((a, b) =>
    a.sortKey.localeCompare(b.sortKey, 'pt-BR', { sensitivity: 'base' }),
  );
}

/**
 * Gera HTML rico pronto para colar no Word / Google Docs preservando negrito e itálico.
 */
export function buildReferencesClipboardHtml(
  refs: readonly FormattedReference[],
  font: 'Arial' | 'Times New Roman' = 'Arial',
): string {
  const fontFamily = font === 'Arial' ? 'Arial, sans-serif' : '"Times New Roman", serif';
  const sorted = sortReferencesAlphabetically(refs);
  const paragraphs = sorted.map(
    (ref) =>
      `<p style="margin:0 0 12pt 0;font-family:${fontFamily};font-size:12pt;line-height:1.15;text-align:left;color:#000000;">${ref.html}</p>`,
  );
  return paragraphs.join('\n');
}

/**
 * Gera texto puro com uma linha em branco entre referências (fallback clipboard).
 */
export function buildReferencesPlainText(refs: readonly FormattedReference[]): string {
  return sortReferencesAlphabetically(refs)
    .map((ref) => ref.plainText)
    .join('\n\n');
}

export const REFERENCE_TYPE_LABELS: Readonly<Record<ReferenceType, string>> = {
  website: 'Site / Artigo Online',
  book: 'Livro',
  article: 'Artigo Científico',
  youtube: 'Vídeo do YouTube',
};

// Exportado apenas para checagens ou extensão futura de partículas de sobrenome
export { PORTUGUESE_NAME_PARTICLES };
