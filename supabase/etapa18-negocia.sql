-- ═══════════════════════════════════════════════════════════════
-- DNA BAIXADA — Etapa 18: Negocia (padrão 99Negocia)
-- Passageiro propõe valor (valor_negociado, Etapa 17) · motorista
-- aceita pela proposta ou contrapropõe · passageiro aceita/recusa.
-- Executar no SQL Editor do Supabase DEPOIS da Etapa 17. Idempotente.
-- ═══════════════════════════════════════════════════════════════

ALTER TABLE public.corridas
  ADD COLUMN IF NOT EXISTS contraproposta_valor NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS contraproposta_motorista_id UUID,
  ADD COLUMN IF NOT EXISTS negociacao_status TEXT;

COMMENT ON COLUMN public.corridas.contraproposta_valor IS 'Valor contraproposto pelo motorista no Negocia (Etapa 18)';
COMMENT ON COLUMN public.corridas.contraproposta_motorista_id IS 'Motorista que fez a contraproposta; vira o motorista se o passageiro aceitar';
COMMENT ON COLUMN public.corridas.negociacao_status IS 'aguardando_motorista | contraproposta | aceita | recusada (Etapa 18)';
