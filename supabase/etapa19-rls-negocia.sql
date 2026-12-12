-- ═══════════════════════════════════════════════════════════════
-- DNA BAIXADA — Etapa 19: RLS do Negocia (contraproposta)
-- A policy atual de UPDATE em corridas exige motorista_id = auth.uid();
-- na contraproposta o motorista ainda NÃO é o atribuído (corrida segue
-- aguardando), então o UPDATE era bloqueado (erro 42501).
-- Esta policy libera UPDATE apenas em corridas 'aguardando' por usuário
-- autenticado com role motorista; a API valida quem pode contrapropor.
-- Executar no SQL Editor do Supabase DEPOIS das Etapas 17/18. Idempotente.
-- ═══════════════════════════════════════════════════════════════

DROP POLICY IF EXISTS "motorista contraproposta etapa19" ON public.corridas;

CREATE POLICY "motorista contraproposta etapa19"
ON public.corridas
FOR UPDATE
TO authenticated
USING (
  status = 'aguardando'
  AND EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'motorista'
  )
)
WITH CHECK (status = 'aguardando');
