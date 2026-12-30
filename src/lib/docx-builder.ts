export type AbntFont = 'Arial' | 'Times New Roman';

export interface AbntDocxOptions {
  font: AbntFont;
  firstLineIndent: boolean;
  filename?: string;
}

const ABNT_PAGE_WIDTH_TWIPS = 11906; // A4: 21,0 cm
const ABNT_PAGE_HEIGHT_TWIPS = 16838; // A4: 29,7 cm
const ABNT_MARGIN_TOP_TWIPS = 1701; // 3 cm
const ABNT_MARGIN_LEFT_TWIPS = 1701; // 3 cm
const ABNT_MARGIN_BOTTOM_TWIPS = 1134; // 2 cm
const ABNT_MARGIN_RIGHT_TWIPS = 1134; // 2 cm
const ABNT_FONT_SIZE_HALF_POINTS = 24; // 12 pt
const ABNT_LINE_SPACING_1_5 = 360; // 1,5 em múltiplos de 240 (LineRuleType.AUTO)
const ABNT_FIRST_LINE_INDENT_TWIPS = 709; // 1,25 cm
const DEFAULT_FILENAME = 'documento-abnt-facilitadoc.docx';

/**
 * Exporta o texto informado para um arquivo Word (.docx) formatado nas normas ABNT.
 * Carrega `docx` e `file-saver` dinamicamente apenas no momento do clique para manter
 * o carregamento inicial da página ultraleve.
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

  const [docxModule, fileSaverModule] = await Promise.all([
    import('docx'),
    import('file-saver'),
  ]);

  const { AlignmentType, Document, LineRuleType, Packer, Paragraph, TextRun } = docxModule;

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: {
            font: options.font,
            size: ABNT_FONT_SIZE_HALF_POINTS,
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
                  size: ABNT_FONT_SIZE_HALF_POINTS,
                  color: '000000',
                }),
              ],
            }),
        ),
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const filename = options.filename ?? DEFAULT_FILENAME;

  const saveAs =
    fileSaverModule.saveAs ??
    (fileSaverModule as unknown as { default?: typeof fileSaverModule.saveAs }).default;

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
