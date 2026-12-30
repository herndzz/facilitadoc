export interface AffiliateOffer {
  readonly id: string;
  readonly badge: string;
  readonly title: string;
  readonly description: string;
  readonly ctaLabel: string;
  readonly href: string;
  readonly icon: 'printer' | 'book' | 'sparkles';
}

/**
 * Links de afiliado centralizados para facilitar troca de ID/tag em um único lugar.
 * Substitua "SEU-ID-AFILIADO-20" pela sua tag ativa antes de publicar em produção.
 */
export const AFFILIATE_OFFERS = {
  inkTankPrinter: {
    id: 'ink-tank-printer',
    badge: 'Dica para economizar tinta',
    title: 'Imprime apostilas, boletos ou trabalhos toda semana?',
    description:
      'Impressoras tanque de tinta custam muito menos por página do que cartuchos comuns — ideais para quem imprime documentos, resumos e trabalhos acadêmicos em casa.',
    ctaLabel: 'Ver impressoras tanque de tinta',
    href: 'https://www.amazon.com.br/s?k=impressora+tanque+de+tinta&tag=SEU-ID-AFILIADO-20',
    icon: 'printer',
  },
} as const satisfies Record<string, AffiliateOffer>;
