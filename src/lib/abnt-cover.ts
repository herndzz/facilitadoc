export type AbntCoverFont = 'Arial' | 'Times New Roman';

export interface AbntCoverData {
  institution: string;
  course?: string;
  /** Lista de autores separados por quebra de linha (1 por linha) */
  authorsRaw: string;
  title: string;
  subtitle?: string;
  includeFolhaDeRosto: boolean;
  naturezaText?: string;
  discipline?: string;
  advisor?: string;
  city: string;
  year: string;
  font: AbntCoverFont;
}

export const DEFAULT_NATUREZA_TEXT =
  'Trabalho acadêmico apresentado como requisito parcial para obtenção de aprovação na disciplina';

/**
 * Quebra autores (1 por linha), limpa espaços extras e ordena alfabeticamente
 * conforme recomendação da ABNT NBR 14724.
 */
export function parseAndSortAuthors(raw: string): string[] {
  return raw
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line.length > 0)
    .sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }));
}

/**
 * Monta o texto final da nota de natureza do trabalho na Folha de Rosto,
 * integrando disciplina e orientador/professor quando preenchidos.
 */
export function buildFullNaturezaParagraph(data: AbntCoverData): string {
  const base = (data.naturezaText ?? DEFAULT_NATUREZA_TEXT).replace(/\s+/g, ' ').trim();
  const discipline = (data.discipline ?? '').replace(/\s+/g, ' ').trim();
  const advisor = (data.advisor ?? '').replace(/\s+/g, ' ').trim();

  const parts: string[] = [];

  if (base) {
    let sentence = base.replace(/[.,;:\s]+$/, '');
    if (discipline) {
      if (/\b(?:disciplina|curso|módulo|matéria)$/i.test(sentence)) {
        sentence = `${sentence} ${discipline}`;
      } else {
        sentence = `${sentence} — Disciplina: ${discipline}`;
      }
    }
    parts.push(`${sentence}.`);
  } else if (discipline) {
    parts.push(`Disciplina: ${discipline}.`);
  }

  if (advisor) {
    const hasPrefix = /^(?:orientador|orientadora|prof\.?|profa\.?|professor|professora)/i.test(
      advisor,
    );
    const formattedAdvisor = hasPrefix ? advisor : `Orientador(a): ${advisor}`;
    parts.push(`${formattedAdvisor.replace(/\.+$/, '')}.`);
  }

  return parts.join(' ');
}
