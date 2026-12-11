-- ═══════════════════════════════════════════════════════════════
-- DNA BAIXADA — Etapa 17: Integração padrão 99 (REA)
-- Código de embarque · split transparente (snapshot) · pedir p/ outra pessoa
-- Executar no SQL Editor do Supabase. Idempotente.
-- ═══════════════════════════════════════════════════════════════

ALTER TABLE public.corridas
  ADD COLUMN IF NOT EXISTS codigo_embarque TEXT,
  ADD COLUMN IF NOT EXISTS para_terceiro_nome TEXT,
  ADD COLUMN IF NOT EXISTS para_terceiro_telefone TEXT,
  ADD COLUMN IF NOT EXISTS valor_negociado NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS taxa_plataforma_pct_snapshot NUMERIC(5,2),
  ADD COLUMN IF NOT EXISTS valor_motorista_estimado NUMERIC(10,2);

COMMENT ON COLUMN public.corridas.codigo_embarque IS 'Código de 4 dígitos informado ao motorista no embarque (padrão 99)';
COMMENT ON COLUMN public.corridas.para_terceiro_nome IS 'Quem vai embarcar quando a corrida é pedida para outra pessoa';
COMMENT ON COLUMN public.corridas.taxa_plataforma_pct_snapshot IS 'Taxa % vigente no momento da solicitação (auditoria do split)';
COMMENT ON COLUMN public.corridas.valor_motorista_estimado IS 'Valor estimado que o motorista recebe (preço - taxa snapshot)';

-- Elétrico/Híbrido na tabela de taxas (faltou na etapa 16; default = executivo)
INSERT INTO public.config_taxas (tipo_corrida, taxa_percentual) VALUES
  ('eletrico_hibrido', 12.00)
ON CONFLICT (tipo_corrida) DO NOTHING;
