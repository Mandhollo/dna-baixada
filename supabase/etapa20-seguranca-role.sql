-- ============================================================
-- ETAPA 20 · Segurança: impedir autoelevação para admin
-- ============================================================
-- Problemas confirmados em produção (conta de teste passageiro):
--   1) PATCH em profiles {role:'admin'} via REST retornava 200 e aplicava.
--   2) O trigger handle_new_user() aceitava role vindo de
--      raw_user_meta_data no signup (metadata role=admin criava admin).
-- Correções:
--   A) Sanitizar as funções de trigger: role só pode ser
--      passageiro/motorista/parceiro; qualquer outro valor vira passageiro.
--   B) Policy RESTRITIVE de UPDATE em profiles: role não pode mudar,
--      exceto quando quem faz a alteração é admin (is_admin()).
--   C) Policy RESTRITIVE de INSERT em profiles: role inicial não pode
--      ser admin (exceto admin criando em nome de outro).
-- Rode no SQL Editor do Supabase. Idempotente.
-- ============================================================

-- ─── A1. handle_new_user() sanitizado ───
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
  v_role TEXT;
BEGIN
  v_role := COALESCE(NEW.raw_user_meta_data->>'role', 'passageiro');
  IF v_role NOT IN ('passageiro', 'motorista', 'parceiro') THEN
    v_role := 'passageiro';
  END IF;
  INSERT INTO public.profiles (id, nome, email, telefone, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'nome', ''),
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'telefone', ''),
    v_role
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ─── A2. handle_new_role_profile() sanitizado ───
CREATE OR REPLACE FUNCTION public.handle_new_role_profile()
RETURNS TRIGGER AS $$
DECLARE
  user_role TEXT;
BEGIN
  user_role := COALESCE(NEW.raw_user_meta_data->>'role', 'passageiro');
  IF user_role NOT IN ('passageiro', 'motorista', 'parceiro') THEN
    user_role := 'passageiro';
  END IF;

  IF user_role = 'motorista' THEN
    INSERT INTO public.motoristas (id, cnh_numero, veiculo_modelo, veiculo_placa, veiculo_lugares, cidade_base)
    VALUES (
      NEW.id,
      COALESCE(NEW.raw_user_meta_data->>'cnh', 'PENDENTE'),
      COALESCE(NEW.raw_user_meta_data->>'veiculo_modelo', 'PENDENTE'),
      COALESCE(NEW.raw_user_meta_data->>'veiculo_placa', 'PENDENTE'),
      COALESCE((NEW.raw_user_meta_data->>'veiculo_lugares')::INTEGER, 4),
      COALESCE(NEW.raw_user_meta_data->>'cidade_base', 'Santos')
    );
  END IF;

  IF user_role = 'parceiro' THEN
    INSERT INTO public.parceiros (id, nome_fantasia, categoria, cidade)
    VALUES (
      NEW.id,
      COALESCE(NEW.raw_user_meta_data->>'nome_fantasia', COALESCE(NEW.raw_user_meta_data->>'nome', '')),
      COALESCE(NEW.raw_user_meta_data->>'categoria', 'outro'),
      COALESCE(NEW.raw_user_meta_data->>'cidade', 'Santos')
    );
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ─── B0. Funções auxiliares SECURITY DEFINER (sem recursão de RLS) ───
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.minha_role_etapa20()
RETURNS TEXT
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid();
$$;

-- ─── B. Policy RESTRITIVE de UPDATE: role não muda (exceto admin) ───
DROP POLICY IF EXISTS "etapa20 bloquear troca de role" ON public.profiles;
CREATE POLICY "etapa20 bloquear troca de role"
  ON public.profiles
  AS RESTRICTIVE
  FOR UPDATE
  TO authenticated
  USING (true)
  WITH CHECK (
    public.is_admin()
    OR role IS NOT DISTINCT FROM public.minha_role_etapa20()
  );

-- ─── C. Policy RESTRITIVE de INSERT: ninguém nasce admin ───
DROP POLICY IF EXISTS "etapa20 ninguem nasce admin" ON public.profiles;
CREATE POLICY "etapa20 ninguem nasce admin"
  ON public.profiles
  AS RESTRICTIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_admin()
    OR role IN ('passageiro', 'motorista', 'parceiro')
  );

-- ─── Auditoria (informativo): listar admins existentes ───
-- SELECT id, nome, email, role, created_at FROM public.profiles WHERE role = 'admin';
