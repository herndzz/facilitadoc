import { useEffect, useId, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileDown,
  Loader2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import PrivacyBadge from '@/components/ui/PrivacyBadge';
import {
  buildFullNaturezaParagraph,
  DEFAULT_NATUREZA_TEXT,
  parseAndSortAuthors,
  type AbntCoverFont,
} from '@/lib/abnt-cover';
import { exportAbntCoverDocx } from '@/lib/docx-builder';

type PreviewPage = 'capa' | 'folha' | 'texto';

const EXAMPLE_COVER = {
  institution: 'Universidade do Estado de Minas Gerais',
  course: 'Curso de Sistemas de Informação',
  authorsRaw: 'Mariana Costa Oliveira\nAna Beatriz Santos\nLucas Ferreira Silva',
  title: 'Inteligência Artificial Aplicada à Educação Superior',
  subtitle: 'um estudo de caso sobre ferramentas de apoio à escrita acadêmica',
  naturezaText:
    'Trabalho acadêmico apresentado ao curso de Sistemas de Informação como requisito parcial para obtenção de aprovação na disciplina',
  discipline: 'Metodologia Científica',
  advisor: 'Prof. Dr. Ricardo Almeida',
  city: 'Belo Horizonte',
};

export interface AbntCoverGenProps {
  defaultYear?: string;
}

export default function AbntCoverGen({ defaultYear = '2026' }: AbntCoverGenProps) {
  const instId = useId();
  const courseId = useId();
  const authorsId = useId();
  const titleId = useId();
  const subtitleId = useId();
  const naturezaId = useId();
  const disciplineId = useId();
  const advisorId = useId();
  const cityId = useId();
  const yearId = useId();

  const [institution, setInstitution] = useState('');
  const [course, setCourse] = useState('');
  const [authorsRaw, setAuthorsRaw] = useState('');
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [includeFolhaDeRosto, setIncludeFolhaDeRosto] = useState(true);
  const [naturezaText, setNaturezaText] = useState(DEFAULT_NATUREZA_TEXT);
  const [discipline, setDiscipline] = useState('');
  const [advisor, setAdvisor] = useState('');
  const [city, setCity] = useState('');
  const [year, setYear] = useState(defaultYear);
  const [font, setFont] = useState<AbntCoverFont>('Arial');

  useEffect(() => {
    const clientYear = String(new Date().getFullYear());
    setYear((prev) => (prev === defaultYear ? clientYear : prev));
  }, [defaultYear]);

  const [previewPage, setPreviewPage] = useState<PreviewPage>('capa');
  const [isExporting, setIsExporting] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const sortedAuthors = useMemo(() => parseAndSortAuthors(authorsRaw), [authorsRaw]);

  const fullNatureza = useMemo(
    () =>
      buildFullNaturezaParagraph({
        institution,
        course,
        authorsRaw,
        title,
        subtitle,
        includeFolhaDeRosto,
        naturezaText,
        discipline,
        advisor,
        city,
        year,
        font,
      }),
    [
      institution,
      course,
      authorsRaw,
      title,
      subtitle,
      includeFolhaDeRosto,
      naturezaText,
      discipline,
      advisor,
      city,
      year,
      font,
    ],
  );

  const fontStyle =
    font === 'Arial' ? 'Arial, sans-serif' : '"Times New Roman", Times, serif';

  const displayInstitution =
    institution.trim().toLocaleUpperCase('pt-BR') || 'UNIVERSIDADE DO ESTADO DE MINAS GERAIS';
  const displayCourse = course.trim().toLocaleUpperCase('pt-BR');
  const displayAuthors =
    sortedAuthors.length > 0
      ? sortedAuthors.map((author) => author.toLocaleUpperCase('pt-BR'))
      : ['NOME COMPLETO DO AUTOR'];
  const displayTitle = title.trim().toLocaleUpperCase('pt-BR') || 'TÍTULO DO TRABALHO ACADÊMICO';
  const displaySubtitle = subtitle.trim();
  const displayCity = city.trim() || 'Cidade';
  const displayYear = year.trim() || defaultYear;

  const handleLoadExample = () => {
    setErrorMessage('');
    setInstitution(EXAMPLE_COVER.institution);
    setCourse(EXAMPLE_COVER.course);
    setAuthorsRaw(EXAMPLE_COVER.authorsRaw);
    setTitle(EXAMPLE_COVER.title);
    setSubtitle(EXAMPLE_COVER.subtitle);
    setIncludeFolhaDeRosto(true);
    setNaturezaText(EXAMPLE_COVER.naturezaText);
    setDiscipline(EXAMPLE_COVER.discipline);
    setAdvisor(EXAMPLE_COVER.advisor);
    setCity(EXAMPLE_COVER.city);
    setYear(String(new Date().getFullYear()));
    setStatusMessage('Exemplo preenchido! Repare como os autores foram ordenados alfabeticamente.');
  };

  const handleClear = () => {
    setErrorMessage('');
    setStatusMessage('');
    setInstitution('');
    setCourse('');
    setAuthorsRaw('');
    setTitle('');
    setSubtitle('');
    setNaturezaText(DEFAULT_NATUREZA_TEXT);
    setDiscipline('');
    setAdvisor('');
    setCity('');
    setYear(String(new Date().getFullYear()));
    setPreviewPage('capa');
  };

  const handleToggleFolha = () => {
    setIncludeFolhaDeRosto((prev) => {
      const next = !prev;
      if (!next && previewPage === 'folha') {
        setPreviewPage('capa');
      }
      return next;
    });
  };

  const handleDownload = async () => {
    setErrorMessage('');
    setStatusMessage('');

    if (!institution.trim() || !title.trim()) {
      setErrorMessage('Preencha pelo menos o Nome da Instituição e o Título do Trabalho.');
      return;
    }

    setIsExporting(true);
    try {
      await exportAbntCoverDocx({
        institution,
        course,
        authorsRaw,
        title,
        subtitle,
        includeFolhaDeRosto,
        naturezaText,
        discipline,
        advisor,
        city,
        year,
        font,
      });
      setStatusMessage(
        `Arquivo capa-abnt-facilitadoc.docx baixado com sucesso (${font} 12, ${
          includeFolhaDeRosto ? 'Capa + Folha de Rosto + Página 3 em branco' : 'Capa + Página 2 em branco'
        }).`,
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Não foi possível gerar o arquivo Word.',
      );
    } finally {
      setIsExporting(false);
    }
  };

  const inputClass =
    'mt-1.5 w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]/60 px-3.5 py-2.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] transition-colors focus:border-[#2563EB] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20';

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Coluna Esquerda: Formulário guiado */}
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-xs sm:p-6 lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-4">
            <div>
              <h2 className="text-base font-bold text-[#0F172A]">Dados do trabalho</h2>
              <p className="text-xs text-[#64748B]">
                Preencha os campos e acompanhe o preview da folha A4 ao lado.
              </p>
            </div>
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
                onClick={handleClear}
                title="Limpar formulário"
                aria-label="Limpar formulário"
                className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#64748B] transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 sm:h-9 sm:w-9"
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="mt-5 space-y-4">
            <div>
              <label htmlFor={instId} className="block text-sm font-medium text-[#0F172A]">
                Nome da Instituição <span className="text-[#2563EB]">*</span>
              </label>
              <input
                id={instId}
                type="text"
                value={institution}
                onChange={(e) => setInstitution(e.target.value)}
                placeholder="Ex.: Universidade do Estado de Minas Gerais"
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor={courseId} className="block text-sm font-medium text-[#0F172A]">
                Faculdade / Curso <span className="text-xs font-normal text-[#64748B]">(opcional)</span>
              </label>
              <input
                id={courseId}
                type="text"
                value={course}
                onChange={(e) => setCourse(e.target.value)}
                placeholder="Ex.: Curso de Administração"
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor={authorsId} className="block text-sm font-medium text-[#0F172A]">
                Nome do(s) Autor(es){' '}
                <span className="text-xs font-normal text-[#64748B]">(1 por linha)</span>
              </label>
              <textarea
                id={authorsId}
                rows={3}
                value={authorsRaw}
                onChange={(e) => setAuthorsRaw(e.target.value)}
                placeholder={'Ex.:\nAna Beatriz Santos\nLucas Ferreira Silva'}
                className={inputClass}
              />
              {sortedAuthors.length > 1 && (
                <p className="mt-1 text-xs text-[#059669]">
                  Ordenados automaticamente em ordem alfabética conforme ABNT.
                </p>
              )}
            </div>

            <div>
              <label htmlFor={titleId} className="block text-sm font-medium text-[#0F172A]">
                Título do Trabalho <span className="text-[#2563EB]">*</span>
              </label>
              <input
                id={titleId}
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex.: Inteligência Artificial Aplicada à Educação Superior"
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor={subtitleId} className="block text-sm font-medium text-[#0F172A]">
                Subtítulo <span className="text-xs font-normal text-[#64748B]">(opcional)</span>
              </label>
              <input
                id={subtitleId}
                type="text"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder="Ex.: um estudo de caso em universidades públicas"
                className={inputClass}
              />
            </div>

            {/* Toggle Folha de Rosto */}
            <div className="pt-1">
              <button
                type="button"
                role="switch"
                aria-checked={includeFolhaDeRosto}
                onClick={handleToggleFolha}
                className={`flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition-colors ${
                  includeFolhaDeRosto
                    ? 'border-blue-200 bg-blue-50/50 text-[#0F172A]'
                    : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]'
                }`}
              >
                <div>
                  <span className="block text-sm font-semibold">Incluir Folha de Rosto</span>
                  <span className="block text-xs text-[#64748B]">
                    Adiciona a página 2 com nota de natureza recuada a 8 cm em fonte 10.
                  </span>
                </div>
                <span
                  aria-hidden="true"
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                    includeFolhaDeRosto ? 'bg-[#2563EB]' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform ${
                      includeFolhaDeRosto ? 'translate-x-[18px]' : 'translate-x-[3px]'
                    }`}
                  />
                </span>
              </button>
            </div>

            {includeFolhaDeRosto && (
              <div className="space-y-3 rounded-xl border border-blue-100 bg-blue-50/30 p-4">
                <div>
                  <label htmlFor={naturezaId} className="block text-sm font-medium text-[#0F172A]">
                    Natureza do trabalho
                  </label>
                  <textarea
                    id={naturezaId}
                    rows={3}
                    value={naturezaText}
                    onChange={(e) => setNaturezaText(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2.5 text-sm text-[#0F172A] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor={disciplineId}
                      className="block text-sm font-medium text-[#0F172A]"
                    >
                      Disciplina
                    </label>
                    <input
                      id={disciplineId}
                      type="text"
                      value={discipline}
                      onChange={(e) => setDiscipline(e.target.value)}
                      placeholder="Ex.: Metodologia Científica"
                      className="mt-1.5 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20"
                    />
                  </div>

                  <div>
                    <label htmlFor={advisorId} className="block text-sm font-medium text-[#0F172A]">
                      Orientador(a) / Professor(a)
                    </label>
                    <input
                      id={advisorId}
                      type="text"
                      value={advisor}
                      onChange={(e) => setAdvisor(e.target.value)}
                      placeholder="Ex.: Prof. Dr. Ricardo Almeida"
                      className="mt-1.5 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-2 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20"
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label htmlFor={cityId} className="block text-sm font-medium text-[#0F172A]">
                  Cidade
                </label>
                <input
                  id={cityId}
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Ex.: Belo Horizonte"
                  className={inputClass}
                />
              </div>

              <div>
                <label htmlFor={yearId} className="block text-sm font-medium text-[#0F172A]">
                  Ano
                </label>
                <input
                  id={yearId}
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  value={year}
                  onChange={(e) => setYear(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  className={inputClass}
                />
              </div>
            </div>

            {/* Seletor de Fonte ABNT */}
            <div>
              <span className="block text-sm font-medium text-[#0F172A]">Fonte do documento (12 pt)</span>
              <div
                role="radiogroup"
                aria-label="Escolha a fonte ABNT"
                className="mt-1.5 grid grid-cols-2 gap-2"
              >
                {(['Arial', 'Times New Roman'] as const).map((option) => {
                  const selected = font === option;
                  return (
                    <button
                      key={option}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setFont(option)}
                      className={`min-h-[44px] rounded-xl border px-3.5 py-2.5 text-sm font-semibold transition-colors ${
                        selected
                          ? 'border-[#2563EB] bg-blue-50 text-[#2563EB]'
                          : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:border-[#CBD5E1]'
                      }`}
                    >
                      {option} 12
                    </button>
                  );
                })}
              </div>
            </div>

            {errorMessage && (
              <p
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 sm:text-sm"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{errorMessage}</span>
              </p>
            )}

            {statusMessage && !errorMessage && (
              <p
                aria-live="polite"
                className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800 sm:text-sm"
              >
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#059669]"
                  aria-hidden="true"
                />
                <span>{statusMessage}</span>
              </p>
            )}

            <button
              type="button"
              onClick={handleDownload}
              disabled={isExporting}
              className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#059669] px-5 py-3.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#047857] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isExporting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2} aria-hidden="true" />
                  <span>Gerando arquivo Word...</span>
                </>
              ) : (
                <>
                  <FileDown className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                  <span>Baixar em Word (.docx)</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Coluna Direita: Preview A4 ao vivo */}
        <div className="lg:sticky lg:top-20 lg:col-span-6">
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-xs sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                Preview A4 ao vivo ({font} 12)
              </span>

              <div className="inline-flex rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-0.5 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setPreviewPage('capa')}
                  className={`min-h-[44px] rounded-md px-2.5 py-1 transition-colors sm:min-h-[34px] ${
                    previewPage === 'capa'
                      ? 'bg-white text-[#0F172A] shadow-xs'
                      : 'text-[#64748B] hover:text-[#0F172A]'
                  }`}
                >
                  Capa
                </button>
                {includeFolhaDeRosto && (
                  <button
                    type="button"
                    onClick={() => setPreviewPage('folha')}
                    className={`min-h-[44px] rounded-md px-2.5 py-1 transition-colors sm:min-h-[34px] ${
                      previewPage === 'folha'
                        ? 'bg-white text-[#0F172A] shadow-xs'
                        : 'text-[#64748B] hover:text-[#0F172A]'
                    }`}
                  >
                    Folha de Rosto
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewPage('texto')}
                  className={`min-h-[44px] rounded-md px-2.5 py-1 transition-colors sm:min-h-[34px] ${
                    previewPage === 'texto'
                      ? 'bg-white text-[#0F172A] shadow-xs'
                      : 'text-[#64748B] hover:text-[#0F172A]'
                  }`}
                >
                  {includeFolhaDeRosto ? 'Pág. 3 (Texto)' : 'Pág. 2 (Texto)'}
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-[#E2E8F0] bg-slate-100 p-3 sm:p-5">
              {/* Folha A4 proporcional com margens reais: sup/esq 3cm (10.1% / 14.3%), inf/dir 2cm (6.7% / 9.5%) */}
              <div
                className="relative mx-auto w-full max-w-[380px] overflow-hidden rounded-[2px] border border-[#CBD5E1] bg-white shadow-md"
                style={{
                  aspectRatio: '210 / 297',
                  fontFamily: fontStyle,
                  paddingTop: '10.1%',
                  paddingLeft: '14.3%',
                  paddingBottom: '6.7%',
                  paddingRight: '9.5%',
                }}
              >
                {/* Margem visual discreta */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute border border-dashed border-slate-200/80"
                  style={{
                    top: '10.1%',
                    left: '14.3%',
                    bottom: '6.7%',
                    right: '9.5%',
                  }}
                />

                {previewPage === 'capa' && (
                  <div className="relative flex h-full flex-col justify-between text-center text-[10px] leading-[1.45] text-black sm:text-[11px]">
                    <div className="space-y-4">
                      <div>
                        <p className="font-normal">{displayInstitution}</p>
                        {displayCourse && <p>{displayCourse}</p>}
                      </div>

                      <div className="pt-2">
                        {displayAuthors.map((author, idx) => (
                          <p key={`${author}-${idx}`}>{author}</p>
                        ))}
                      </div>
                    </div>

                    <div className="px-2">
                      <p className="text-[10.5px] sm:text-[11.5px]">
                        <strong className="font-bold">{displayTitle}</strong>
                        {displaySubtitle && <span>: {displaySubtitle}</span>}
                      </p>
                    </div>

                    <div className="leading-[1.2]">
                      <p>{displayCity}</p>
                      <p>{displayYear}</p>
                    </div>
                  </div>
                )}

                {previewPage === 'folha' && includeFolhaDeRosto && (
                  <div className="relative flex h-full flex-col justify-between text-center text-[10px] leading-[1.45] text-black sm:text-[11px]">
                    <div>
                      {displayAuthors.map((author, idx) => (
                        <p key={`${author}-${idx}`}>{author}</p>
                      ))}
                    </div>

                    <div className="space-y-6">
                      <p className="px-2 text-[10.5px] sm:text-[11.5px]">
                        <strong className="font-bold">{displayTitle}</strong>
                        {displaySubtitle && <span>: {displaySubtitle}</span>}
                      </p>

                      {/* Área útil: 16 cm (21 - 3 - 2). Recuo de 8 cm = 50% da área útil! */}
                      {fullNatureza && (
                        <p
                          className="text-justify text-[8.2px] leading-[1.2] text-black sm:text-[8.8px]"
                          style={{ marginLeft: '50%' }}
                        >
                          {fullNatureza}
                        </p>
                      )}
                    </div>

                    <div className="leading-[1.2]">
                      <p>{displayCity}</p>
                      <p>{displayYear}</p>
                    </div>
                  </div>
                )}

                {previewPage === 'texto' && (
                  <div className="relative flex h-full flex-col justify-start text-left text-[9.5px] leading-[1.5] text-slate-400 sm:text-[10px]">
                    <p style={{ textIndent: '7.8%' }}>
                      | Comece a digitar seu trabalho aqui. Esta página já está configurada com
                      margens ABNT (3 cm sup/esq e 2 cm inf/dir), fonte {font} 12 pt, alinhamento
                      justificado, espaçamento 1,5 e recuo de primeira linha de 1,25 cm.
                    </p>
                  </div>
                )}
              </div>

              <p className="mt-3 text-center text-[11px] text-[#64748B]">
                Margens ABNT: Sup 3 cm • Esq 3 cm • Inf 2 cm • Dir 2 cm
                {previewPage === 'folha' ? ' • Nota recuada 8 cm (fonte 10)' : ''}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="flex justify-center sm:justify-start">
        <PrivacyBadge />
      </div>
    </div>
  );
}
