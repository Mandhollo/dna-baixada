// Fotos de fallback (Wikimedia Commons, licença livre) para parceiros sem foto cadastrada.
// A foto real cadastrada (foto_url) sempre tem prioridade; estes são apenas placeholders
// temáticos por slug/categoria enquanto o parceiro não envia a própria imagem.

export const FOTO_FALLBACK_SLUG: Record<string, string> = {
  "pizzaria-napoli":
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/8c/Cotogna_pizza_oven.jpg/1280px-Cotogna_pizza_oven.jpg",
  "cafe-do-porto":
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/19/X%C3%ADcara_com_gr%C3%A3os_de_caf%C3%A9.jpg/1280px-X%C3%ADcara_com_gr%C3%A3os_de_caf%C3%A9.jpg",
  "hotel-praia-mar":
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d8/Hotel_Il_Faro_%285622541108%29.jpg/1280px-Hotel_Il_Faro_%285622541108%29.jpg",
  "bar-do-pescador":
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/9/9a/Spicy_Seafood_Spaghetti_%287994894586%29.jpg/1280px-Spicy_Seafood_Spaghetti_%287994894586%29.jpg",
  "emporio-da-baixada":
    "https://thumb.wikimedia.org/wikipedia/commons/thumb/f/fd/Municipal_Market_of_S%C3%A3o_Paulo_city.jpg/1280px-Municipal_Market_of_S%C3%A3o_Paulo_city.jpg",
  "restaurante-caicara":
    "https://upload.wikimedia.org/wikipedia/commons/c/c5/Abacaxi_com_Raspas_de_Limao_%40_Dona_Deola_-_Higienopolis_%286890952700%29.jpg",
};

export const FOTO_FALLBACK_CATEGORIA: Record<string, string> = {
  restaurante: FOTO_FALLBACK_SLUG["restaurante-caicara"],
  cafeteria: FOTO_FALLBACK_SLUG["cafe-do-porto"],
  hotel: FOTO_FALLBACK_SLUG["hotel-praia-mar"],
  bar: FOTO_FALLBACK_SLUG["bar-do-pescador"],
  loja: FOTO_FALLBACK_SLUG["emporio-da-baixada"],
};

export function fotoParceiro(
  est: { slug?: string | null; categoria?: string | null; foto_url?: string | null },
): string | null {
  if (est.foto_url) return est.foto_url;
  if (est.slug && FOTO_FALLBACK_SLUG[est.slug]) return FOTO_FALLBACK_SLUG[est.slug];
  if (est.categoria && FOTO_FALLBACK_CATEGORIA[est.categoria]) return FOTO_FALLBACK_CATEGORIA[est.categoria];
  return null;
}
