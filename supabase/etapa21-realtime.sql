-- ============================================================
-- ETAPA 21 · Realtime: ligar eventos de corridas e chat
-- ============================================================
-- Sintoma confirmado em produção: a tela da corrida aberta (ex.:
-- passageiro aguardando) NÃO atualizava sozinha quando o motorista
-- aceitava/iniciava — só recarregando a página.
-- Causa provável: as tabelas fora da publication supabase_realtime
-- (e/ou replica identity padrão, que não envia a linha antiga em
-- UPDATE/DELETE para filtros).
-- Correção (idempotente):
--   1) Adiciona corridas e mensagens_chat à publication.
--   2) REPLICA IDENTITY FULL nas duas tabelas.
-- Rode no SQL Editor do Supabase.
-- ============================================================

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'corridas'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.corridas;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'mensagens_chat'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.mensagens_chat;
  END IF;
END $$;

ALTER TABLE public.corridas REPLICA IDENTITY FULL;
ALTER TABLE public.mensagens_chat REPLICA IDENTITY FULL;
