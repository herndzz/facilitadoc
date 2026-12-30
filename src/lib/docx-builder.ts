import {
  buildFullNaturezaParagraph,
  parseAndSortAuthors,
  type AbntCoverData,
} from './abnt-cover.ts';
import {
  sortReferencesAlphabetically,
  type FormattedReference,
} from './abnt-references.ts';

export type AbntFont = 'Arial' | 'Times New Roman';

export interface AbntDocxOptions {
  font: AbntFont;
  firstLineIndent: boolean;
  filename?: string;
}

export interface AbntReferencesDocxOptions {
  font?: AbntFont;
  filename?: string;
}

const ABNT_PAGE_WIDTH_TWIPS = 11906; // A4: 21,0 cm
const ABNT_PAGE_HEIGHT_TWIPS = 16838; // A4: 29,7 cm
const ABNT_MARGIN_TOP_TWIPS = 1701; // 3 cm
const ABNT_MARGIN_LEFT_TWIPS = 1701; // 3 cm
const ABNT_MARGIN_BOTTOM_TWIPS = 1134; // 2 cm
const ABNT_MARGIN_RIGHT_TWIPS = 1134; // 2 cm
const ABNT_FONT_SIZE_12_HP = 24; // 12 pt
const ABNT_FONT_SIZE_10_HP = 20; // 10 pt (nota de natureza na folha de rosto)
const ABNT_LINE_SPACING_1_5 = 360; // 1,5 em múltiplos de 240
const ABNT_LINE_SPACING_SINGLE = 240; // simples
const ABNT_FIRST_LINE_INDENT_TWIPS = 709; // 1,25 cm
const ABNT_NATUREZA_LEFT_INDENT_TWIPS = 4535; // 8 cm da margem esquerda
const DEFAULT_FILENAME = 'documento-abnt-facilitadoc.docx';

/**
 * Carrega `docx` e `file-saver` dinamicamente apenas no momento do clique
 * para manter o carregamento inicial das páginas ultraleve.
 */
async function loadDocxAndSaver() {
  const [docxModule, fileSaverModule] = await Promise.all([
    import('docx'),
    import('file-saver'),
  ]);

  const saveAs =
    fileSaverModule.saveAs ??
    (fileSaverModule as unknown as { default?: typeof fileSaverModule.saveAs }).default;

  return { docxModule, saveAs };
}

function saveDocxBlob(
  blob: Blob,
  filename: string,
  saveAs: ((data: Blob | string, filename?: string) => void) | undefined,
): void {
  if (typeof saveAs === 'function') {
    saveAs(blob, filename);
    return;
  }

  // Fallback seguro caso o interop CJS/ESM não exponha saveAs
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

/**
 * Exporta texto limpo para um arquivo Word (.docx) formatado nas normas ABNT.
 */
export async function exportTextToAbntDocx(
  text: string,
  options: AbntDocxOptions,
): Promise<void> {
  const paragraphsText = text
    .replace(/\r\n?/g, '\n')
    .split(/\n+/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (paragraphsText.length === 0) {
    throw new Error('Cole ou digite algum texto antes de baixar o arquivo Word.');
  }

  const { docxModule, saveAs } = await loadDocxAndSaver();
  const { AlignmentType, Document, LineRuleType, Packer, Paragraph, TextRun } = docxModule;

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: {
            font: options.font,
            size: ABNT_FONT_SIZE_12_HP,
            color: '000000',
          },
          paragraph: {
            alignment: AlignmentType.JUSTIFIED,
            spacing: {
              line: ABNT_LINE_SPACING_1_5,
              lineRule: LineRuleType.AUTO,
              before: 0,
              after: 0,
            },
          },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: {
              width: ABNT_PAGE_WIDTH_TWIPS,
              height: ABNT_PAGE_HEIGHT_TWIPS,
            },
            margin: {
              top: ABNT_MARGIN_TOP_TWIPS,
              left: ABNT_MARGIN_LEFT_TWIPS,
              bottom: ABNT_MARGIN_BOTTOM_TWIPS,
              right: ABNT_MARGIN_RIGHT_TWIPS,
            },
          },
        },
        children: paragraphsText.map(
          (paragraphText) =>
            new Paragraph({
              alignment: AlignmentType.JUSTIFIED,
              spacing: {
                line: ABNT_LINE_SPACING_1_5,
                lineRule: LineRuleType.AUTO,
                before: 0,
                after: 0,
              },
              indent: options.firstLineIndent
                ? { firstLine: ABNT_FIRST_LINE_INDENT_TWIPS }
                : undefined,
              children: [
                new TextRun({
                  text: paragraphText,
                  font: options.font,
                  size: ABNT_FONT_SIZE_12_HP,
                  color: '000000',
                }),
              ],
            }),
        ),
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  saveDocxBlob(blob, options.filename ?? DEFAULT_FILENAME, saveAs);
}

/**
 * Gera um arquivo Word (.docx) 100% editável contendo:
 * - Página 1: Capa ABNT
 * - Página 2 (opcional): Folha de Rosto com nota de natureza recuada a 8 cm, fonte 10 e espaçamento simples
 * - Página seguinte: página em branco já formatada nas normas ABNT para iniciar o texto
 */
export async function exportAbntCoverDocx(data: AbntCoverData): Promise<void> {
  const { docxModule, saveAs } = await loadDocxAndSaver();
  const { AlignmentType, Document, LineRuleType, Packer, Paragraph, TextRun } = docxModule;

  const font = data.font;
  const institution = data.institution.trim().toLocaleUpperCase('pt-BR') || 'NOME DA INSTITUIÇÃO';
  const course = (data.course ?? '').trim().toLocaleUpperCase('pt-BR');
  const authors = parseAndSortAuthors(data.authorsRaw).map((a) => a.toLocaleUpperCase('pt-BR'));
  const displayAuthors = authors.length > 0 ? authors : ['NOME DO AUTOR'];
  const title = data.title.trim().toLocaleUpperCase('pt-BR') || 'TÍTULO DO TRABALHO';
  const subtitle = (data.subtitle ?? '').trim();
  const city = data.city.trim() || 'Cidade';
  const year = data.year.trim() || String(new Date().getFullYear());

  const makeCenteredParagraph = (
    runs: Array<{ text: string; bold?: boolean; size?: number }>,
    spacing: { before?: number; after?: number; line?: number } = {},
    pageBreakBefore = false,
  ) =>
    new Paragraph({
      alignment: AlignmentType.CENTER,
      pageBreakBefore,
      spacing: {
        line: spacing.line ?? ABNT_LINE_SPACING_1_5,
        lineRule: LineRuleType.AUTO,
        before: spacing.before ?? 0,
        after: spacing.after ?? 0,
      },
      children: runs.map(
        (run) =>
          new TextRun({
            text: run.text,
            font,
            bold: Boolean(run.bold),
            size: run.size ?? ABNT_FONT_SIZE_12_HP,
            color: '000000',
          }),
      ),
    });

  // Ajusta espaçamento vertical conforme quantidade de autores para nunca estourar a página A4
  const extraAuthorOffset = Math.max(0, displayAuthors.length - 1) * 320;
  const courseOffset = course ? 360 : 0;
  const titleSpaceBefore = Math.max(1800, 3200 - extraAuthorOffset - courseOffset);
  const footerSpaceBefore = Math.max(2400, 4200 - (subtitle ? 260 : 0));

  // ===== PÁGINA 1: CAPA =====
  const children: InstanceType<typeof Paragraph>[] = [
    makeCenteredParagraph([{ text: institution }], { after: 0 }),
  ];

  if (course) {
    children.push(makeCenteredParagraph([{ text: course }], { after: 0 }));
  }

  displayAuthors.forEach((author, idx) => {
    children.push(
      makeCenteredParagraph([{ text: author }], {
        before: idx === 0 ? Math.max(600, 1200 - courseOffset) : 0,
      }),
    );
  });

  children.push(
    makeCenteredParagraph(
      subtitle
        ? [
            { text: title, bold: true },
            { text: `: ${subtitle}`, bold: false },
          ]
        : [{ text: title, bold: true }],
      { before: titleSpaceBefore },
    ),
  );

  children.push(
    makeCenteredParagraph([{ text: city }], { before: footerSpaceBefore, line: ABNT_LINE_SPACING_SINGLE }),
  );
  children.push(
    makeCenteredParagraph([{ text: year }], { line: ABNT_LINE_SPACING_SINGLE }),
  );

  // ===== PÁGINA 2: FOLHA DE ROSTO (OPCIONAL) =====
  if (data.includeFolhaDeRosto) {
    const naturezaFull = buildFullNaturezaParagraph(data);
    const folhaTitleSpaceBefore = Math.max(2200, 3900 - extraAuthorOffset);
    const folhaNaturezaSpaceBefore = Math.max(900, 1600);
    const folhaFooterSpaceBefore = Math.max(1800, 3200 - Math.min(1200, naturezaFull.length * 4));

    displayAuthors.forEach((author, idx) => {
      children.push(
        makeCenteredParagraph(
          [{ text: author }],
          { before: 0 },
          idx === 0, // quebra de página antes do primeiro autor
        ),
      );
    });

    children.push(
      makeCenteredParagraph(
        subtitle
          ? [
              { text: title, bold: true },
              { text: `: ${subtitle}`, bold: false },
            ]
          : [{ text: title, bold: true }],
        { before: folhaTitleSpaceBefore },
      ),
    );

    if (naturezaFull) {
      children.push(
        new Paragraph({
          alignment: AlignmentType.JUSTIFIED,
          indent: {
            left: ABNT_NATUREZA_LEFT_INDENT_TWIPS, // 8 cm
          },
          spacing: {
            line: ABNT_LINE_SPACING_SINGLE, // espaçamento simples
            lineRule: LineRuleType.AUTO,
            before: folhaNaturezaSpaceBefore,
            after: 0,
          },
          children: [
            new TextRun({
              text: naturezaFull,
              font,
              size: ABNT_FONT_SIZE_10_HP, // fonte 10
              color: '000000',
            }),
          ],
        }),
      );
    }

    children.push(
      makeCenteredParagraph([{ text: city }], {
        before: folhaFooterSpaceBefore,
        line: ABNT_LINE_SPACING_SINGLE,
      }),
    );
    children.push(
      makeCenteredParagraph([{ text: year }], { line: ABNT_LINE_SPACING_SINGLE }),
    );
  }

  // ===== PÁGINA 3 (OU 2): EM BRANCO, PRONTA PARA DIGITAR NA ABNT =====
  children.push(
    new Paragraph({
      pageBreakBefore: true,
      alignment: AlignmentType.JUSTIFIED,
      indent: { firstLine: ABNT_FIRST_LINE_INDENT_TWIPS },
      spacing: {
        line: ABNT_LINE_SPACING_1_5,
        lineRule: LineRuleType.AUTO,
        before: 0,
        after: 0,
      },
      children: [
        new TextRun({
          text: '',
          font,
          size: ABNT_FONT_SIZE_12_HP,
          color: '000000',
        }),
      ],
    }),
  );

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: {
            font,
            size: ABNT_FONT_SIZE_12_HP,
            color: '000000',
          },
          paragraph: {
            spacing: {
              line: ABNT_LINE_SPACING_1_5,
              lineRule: LineRuleType.AUTO,
              before: 0,
              after: 0,
            },
          },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: {
              width: ABNT_PAGE_WIDTH_TWIPS,
              height: ABNT_PAGE_HEIGHT_TWIPS,
            },
            margin: {
              top: ABNT_MARGIN_TOP_TWIPS,
              left: ABNT_MARGIN_LEFT_TWIPS,
              bottom: ABNT_MARGIN_BOTTOM_TWIPS,
              right: ABNT_MARGIN_RIGHT_TWIPS,
            },
          },
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  saveDocxBlob(blob, 'capa-abnt-facilitadoc.docx', saveAs);
}

/**
 * Gera um arquivo Word (.docx) com a lista de referências ordenada alfabeticamente
 * segundo a ABNT NBR 6023:2018 (alinhamento à esquerda, espaçamento simples,
 * 1 linha em branco entre cada entrada).
 */
export async function exportAbntReferencesDocx(
  references: readonly FormattedReference[],
  options: AbntReferencesDocxOptions = {},
): Promise<void> {
  if (references.length === 0) {
    throw new Error('Adicione pelo menos uma referência antes de baixar o arquivo Word.');
  }

  const font: AbntFont = options.font ?? 'Arial';
  const sorted = sortReferencesAlphabetically(references);
  const { docxModule, saveAs } = await loadDocxAndSaver();
  const { AlignmentType, Document, LineRuleType, Packer, Paragraph, TextRun } = docxModule;

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: {
            font,
            size: ABNT_FONT_SIZE_12_HP,
            color: '000000',
          },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: {
              width: ABNT_PAGE_WIDTH_TWIPS,
              height: ABNT_PAGE_HEIGHT_TWIPS,
            },
            margin: {
              top: ABNT_MARGIN_TOP_TWIPS,
              left: ABNT_MARGIN_LEFT_TWIPS,
              bottom: ABNT_MARGIN_BOTTOM_TWIPS,
              right: ABNT_MARGIN_RIGHT_TWIPS,
            },
          },
        },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: {
              line: ABNT_LINE_SPACING_1_5,
              lineRule: LineRuleType.AUTO,
              before: 0,
              after: 240,
            },
            children: [
              new TextRun({
                text: 'REFERÊNCIAS',
                font,
                bold: true,
                size: ABNT_FONT_SIZE_12_HP,
                color: '000000',
              }),
            ],
          }),
          ...sorted.map(
            (ref) =>
              new Paragraph({
                alignment: AlignmentType.LEFT,
                spacing: {
                  line: ABNT_LINE_SPACING_SINGLE,
                  lineRule: LineRuleType.AUTO,
                  before: 0,
                  after: 240, // 1 linha em branco entre referências
                },
                children: ref.segments.map(
                  (seg) =>
                    new TextRun({
                      text: seg.text,
                      font,
                      bold: Boolean(seg.bold),
                      italics: Boolean(seg.italic),
                      size: ABNT_FONT_SIZE_12_HP,
                      color: '000000',
                    }),
                ),
              }),
          ),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  saveDocxBlob(blob, options.filename ?? 'referencias-abnt-facilitadoc.docx', saveAs);
}
