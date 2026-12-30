export type ToolIconKey = 'eraser' | 'printer' | 'file-text' | 'book-marked';

export interface ToolItem {
  readonly href: string;
  readonly navLabel: string;
  readonly title: string;
  readonly shortDesc: string;
  readonly badge: string;
  readonly icon: ToolIconKey;
}

export interface NavLinkItem {
  readonly href: string;
  readonly label: string;
}

export const SITE_CONFIG = {
  name: 'FacilitaDoc',
  url: 'https://facilitadoc.com.br',
  locale: 'pt_BR',
  lang: 'pt-BR',
  email: 'contato@facilitadoc.com.br',
  lastUpdated: '30 de dezembro de 2026',
  defaultTitle: 'FacilitaDoc — Ferramentas Gratuitas ABNT e Impressão Econômica',
  defaultDescription:
    'Centralizador gratuito de ferramentas para formatação ABNT, limpeza de texto, capa e referências, além de preparo de documentos e RG para impressão econômica em A4. Tudo processado no navegador.',
} as const;

export const TOOL_ITEMS: readonly ToolItem[] = [
  {
    href: '/limpar-texto',
    navLabel: 'Limpar Texto',
    title: 'Limpador de Texto & Word ABNT',
    shortDesc:
      'Remova quebras de linha de PDFs, espaços duplicados e sujeira de formatação para colar limpo no Word.',
    badge: 'Texto & Word',
    icon: 'eraser',
  },
  {
    href: '/clarear-imprimir',
    navLabel: 'Impressão Econômica',
    title: 'Impressão Econômica & RG na Folha A4',
    shortDesc:
      'Clareie fundos escuros de fotos para economizar tinta e monte frente e verso do RG ou CNH em uma folha A4.',
    badge: 'Impressão A4',
    icon: 'printer',
  },
  {
    href: '/capa-abnt',
    navLabel: 'Capa ABNT',
    title: 'Gerador de Capa e Folha de Rosto ABNT',
    shortDesc:
      'Crie capa e folha de rosto no padrão ABNT NBR 14724 com margens, espaçamento e hierarquia prontos para entrega.',
    badge: 'NBR 14724',
    icon: 'file-text',
  },
  {
    href: '/referencias-abnt',
    navLabel: 'Referências',
    title: 'Gerador de Referências ABNT',
    shortDesc:
      'Monte referências bibliográficas de sites, livros, artigos e TCCs na norma NBR 6023 e copie com um clique.',
    badge: 'NBR 6023',
    icon: 'book-marked',
  },
] as const;

export const INSTITUTIONAL_LINKS: readonly NavLinkItem[] = [
  { href: '/privacidade', label: 'Política de Privacidade' },
  { href: '/termos', label: 'Termos de Uso' },
  { href: '/sobre', label: 'Sobre' },
] as const;
