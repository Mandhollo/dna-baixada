import { NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import type { Corrida, CorridaStatus } from '@/lib/supabase';

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * Helper: create a Supabase server client from request cookies and return
 * the authenticated user (or null).
 */
async function getAuthUser() {
  const cookieStore = await cookies();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll() {
          // read-only in API routes
        },
      },
    },
  );
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { user, supabase };
}

/**
 * Helper: fetch profiles by IDs to avoid RLS recursion from JOIN.
 */
async function fetchProfiles(
  supabase: Awaited<ReturnType<typeof getAuthUser>>['supabase'],
  ids: string[],
) {
  if (ids.length === 0)
    return {} as Record<
      string,
      { id: string; nome: string; foto_url: string | null; telefone: string | null }
    >;
  const { data } = await supabase
    .from('profiles')
    .select('id, nome, foto_url, telefone')
    .in('id', ids);
  const map: Record<
    string,
    { id: string; nome: string; foto_url: string | null; telefone: string | null }
  > = {};
  if (data)
    data.forEach((p: { id: string }) => {
      map[p.id] = p as typeof map[string];
    });
  return map;
}

/**
 * GET /api/corridas/[id]
 * Fetch a single corrida by ID. Requires authentication.
 */
export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    const { user, supabase } = await getAuthUser();

    if (!user) {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    }

    const { id } = await context.params;

    const { data, error } = await supabase
      .from('corridas')
      .select('*')
      .eq('id', id)
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        return NextResponse.json(
          { error: 'Corrida não encontrada' },
          { status: 404 },
        );
      }
      console.error('[GET /api/corridas/[id]] Supabase error:', error.message);
      return NextResponse.json(
        { error: 'Erro ao buscar corrida', details: error.message },
        { status: 500 },
      );
    }

    const corrida = data as Record<string, unknown>;

    // Verify the user is related to this corrida
    const isPassageiro = corrida.passageiro_id === user.id;
    const isMotorista = corrida.motorista_id === user.id;
    if (!isPassageiro && !isMotorista) {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 403 });
    }

    const profileIds: string[] = [];
    if (corrida.passageiro_id) profileIds.push(corrida.passageiro_id as string);
    if (corrida.motorista_id) profileIds.push(corrida.motorista_id as string);
    const profilesMap = await fetchProfiles(supabase, profileIds);

    const result = {
      ...corrida,
      passageiro: corrida.passageiro_id
        ? profilesMap[corrida.passageiro_id as string] || null
        : null,
      motorista: corrida.motorista_id
        ? profilesMap[corrida.motorista_id as string] || null
        : null,
    };

    return NextResponse.json({ corrida: result as Corrida });
  } catch (err) {
    console.error('[GET /api/corridas/[id]]', err);
    return NextResponse.json(
      { error: 'Erro interno do servidor' },
      { status: 500 },
    );
  }
}

/**
 * PATCH /api/corridas/[id]
 * Update corrida fields — typically used for status transitions.
 * Requires authentication. Only the passageiro or motorista of the corrida
 * may update it.
 * Body: status, motorista_id, preco_final, forma_pagamento, etc.
 */
export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const { user, supabase } = await getAuthUser();

    if (!user) {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
    }

    const { id } = await context.params;

    // First fetch the corrida to verify ownership.
    // select('*') de propósito: seguro mesmo antes de rodar os SQLs das Etapas 17/18.
    const { data: existing, error: fetchError } = await supabase
      .from('corridas')
      .select('*')
      .eq('id', id)
      .single();

    if (fetchError || !existing) {
      return NextResponse.json(
        { error: 'Corrida não encontrada' },
        { status: 404 },
      );
    }

    const corrida = existing as Record<string, unknown>;
    const isPassageiro = corrida.passageiro_id === user.id;
    const isMotorista = corrida.motorista_id === user.id;

    const body = await request.json();

    // ═══ Negocia (Etapa 18): negociação de preço com guarda server-side ═══
    // aceitar_proposta / contrapropor: motorista (ainda não atribuído à corrida)
    // aceitar_contraproposta / recusar_contraproposta: passageiro dono da corrida
    if (body.acao_negociacao) {
      const acao = String(body.acao_negociacao);
      const fail = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status });
      const pctPadrao: Record<string, number> = { urbana: 15, executivo: 12, eletrico_hibrido: 12, transfer_aeroporto: 10, transfer_rodoviaria: 12, transfer_hotel: 12, transfer_cruzeiro: 10, city_tour: 10, passeio_turistico: 12 };
      const pct = Number(corrida.taxa_plataforma_pct_snapshot ?? pctPadrao[String(corrida.tipo ?? 'urbana')] ?? 15);
      const motoristaRecebe = (v: number) => Math.round(v * (1 - pct / 100) * 100) / 100;
      // rename para não colidir com o bloco de update abaixo
      let negUpdate: Record<string, unknown> | null = null;

      if (acao === 'aceitar_proposta' || acao === 'contrapropor') {
        const { data: prof } = await supabase.from('profiles').select('role').eq('id', user.id).single();
        if ((prof as { role?: string } | null)?.role !== 'motorista') return fail('Apenas motorista pode fazer isso.', 403);
        if (corrida.status !== 'aguardando') return fail('Esta corrida não está mais aguardando motorista.');
      }

      if (acao === 'aceitar_proposta') {
        const v = Number(corrida.valor_negociado ?? 0);
        if (!(v > 0)) return fail('Esta corrida não tem valor proposto pelo passageiro.');
        negUpdate = {
          status: 'aceita', motorista_id: user.id, aceita_em: new Date().toISOString(),
          preco_estimado: v, valor_motorista_estimado: motoristaRecebe(v), negociacao_status: 'aceita',
        };
      } else if (acao === 'contrapropor') {
        const v = Number(body.contraproposta_valor ?? 0);
        if (!(v >= 5)) return fail('Valor contraproposto inválido (mínimo R$ 5).');
        // Contrapropor = assumir a corrida com preço proposto: a RLS de corridas
        // só libera update do motorista quando motorista_id = auth.uid(), então
        // a corrida sai da pool ('aceita') até o passageiro aceitar ou recusar.
        // Recusar (passageiro) devolve a corrida para 'aguardando' com motorista null.
        negUpdate = {
          status: 'aceita', motorista_id: user.id, aceita_em: new Date().toISOString(),
          contraproposta_valor: Math.round(v * 100) / 100,
          contraproposta_motorista_id: user.id, negociacao_status: 'contraproposta',
        };
      } else if (acao === 'aceitar_contraproposta') {
        if (!isPassageiro) return fail('Apenas o passageiro pode aceitar a contraproposta.', 403);
        if (corrida.status !== 'aceita' || corrida.negociacao_status !== 'contraproposta') return fail('Não há contraproposta ativa nesta corrida.');
        const v = Number(corrida.contraproposta_valor ?? 0);
        const motId = String(corrida.contraproposta_motorista_id ?? '');
        if (!(v > 0) || !motId || corrida.motorista_id !== motId) return fail('Contraproposta inválida ou expirada.');
        negUpdate = {
          preco_estimado: v, valor_motorista_estimado: motoristaRecebe(v), negociacao_status: 'aceita',
        };
      } else if (acao === 'recusar_contraproposta') {
        if (!isPassageiro) return fail('Apenas o passageiro pode recusar a contraproposta.', 403);
        if (corrida.status !== 'aceita' || corrida.negociacao_status !== 'contraproposta') return fail('Não há contraproposta ativa nesta corrida.');
        negUpdate = { status: 'aguardando', motorista_id: null, contraproposta_valor: null, contraproposta_motorista_id: null, negociacao_status: 'recusada' };
      } else {
        return fail('Ação de negociação desconhecida.');
      }

      let negQuery = supabase.from('corridas').update(negUpdate).eq('id', id);
      // Guarda de corrida: proposta/contraproposta só sobre 'aguardando';
      // aceite/recusa da contraproposta só sobre a contraproposta ativa ('aceita').
      negQuery = (acao === 'aceitar_contraproposta' || acao === 'recusar_contraproposta')
        ? negQuery.eq('status', 'aceita').eq('negociacao_status', 'contraproposta')
        : negQuery.eq('status', 'aguardando');
      const { data: negData, error: negError } = await negQuery.select('*').single();
      if (negError || !negData) {
        console.error('[PATCH negociacao]', negError);
        if (negError && (negError.code === '42501' || /row-level security/i.test(negError.message))) {
          return fail('Negociação sem permissão no banco de dados. Rode o SQL da Etapa 19 no Supabase.', 503);
        }
        if (negError && /contraproposta|negociacao_status|schema cache/i.test(negError.message)) {
          return fail('Negociação ainda não ativada: rode o SQL da Etapa 18 no Supabase.', 503);
        }
        return fail('Não foi possível concluir a negociação. A corrida pode ter sido aceita por outro motorista.', 409);
      }
      return NextResponse.json({ corrida: negData });
    }

    if (!isPassageiro && !isMotorista) {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 403 });
    }

    // Validate status transition if status is provided
    const validStatuses: CorridaStatus[] = [
      'aguardando',
      'aceita',
      'motorista_chegou',
      'em_andamento',
      'finalizada',
      'cancelada',
    ];

    if (body.status && !validStatuses.includes(body.status)) {
      return NextResponse.json(
        {
          error: `Status inválido. Valores aceitos: ${validStatuses.join(', ')}`,
        },
        { status: 400 },
      );
    }

    // Padrão 99 (Etapa 17): iniciar a corrida exige o código de embarque
    // quando a corrida foi criada com um. Corridas antigas (sem código) seguem o fluxo antigo.
    if (body.status === 'em_andamento' && corrida.codigo_embarque) {
      if (!isMotorista || String(body.codigo_embarque ?? '') !== String(corrida.codigo_embarque)) {
        return NextResponse.json(
          { error: 'Código de embarque incorreto. Peça o código ao passageiro.' },
          { status: 400 },
        );
      }
    }

    // Build update payload — restrict fields by role
    const updateData: Record<string, unknown> = {};

    // Fields that ANY corrida participant can set
    const commonFields = [
      'status',
      'observacoes',
      'destino_endereco',
      'destino_lat',
      'destino_lng',
    ];

    // Fields that ONLY motorista can set
    const motoristaOnlyFields = [
      'motorista_id',
      'preco_final',
      'forma_pagamento',
      'distancia_km',
      'duracao_minutos',
      'passageiros',
      'aceita_em',
      'iniciada_em',
      'finalizada_em',
    ];

    // Fields that passageiro can set (cancel)
    const passageiroOnlyFields = [
      'cancelado_por',
      'motivo_cancelamento',
    ];

    // Restrict: passageiro cannot set motorista-only fields
    const allowedFields = isMotorista
      ? [...commonFields, ...motoristaOnlyFields, ...passageiroOnlyFields]
      : [...commonFields, ...passageiroOnlyFields];

    for (const field of allowedFields) {
      if (body[field] !== undefined) {
        updateData[field] = body[field];
      }
    }

    // Set timestamp fields based on status
    if (body.status === 'aceita') {
      updateData['aceita_em'] = new Date().toISOString();
    } else if (body.status === 'em_andamento') {
      updateData['iniciada_em'] = new Date().toISOString();
    } else if (body.status === 'finalizada') {
      updateData['finalizada_em'] = new Date().toISOString();
    }

    const { data, error } = await supabase
      .from('corridas')
      .update(updateData)
      .eq('id', id)
      .select('*')
      .single();

    if (error) {
      console.error(
        '[PATCH /api/corridas/[id]] Supabase error:',
        error.message,
      );
      return NextResponse.json(
        { error: 'Erro ao atualizar corrida', details: error.message },
        { status: 500 },
      );
    }

    if (!data) {
      return NextResponse.json(
        { error: 'Corrida não encontrada' },
        { status: 404 },
      );
    }

    const updated = data as Record<string, unknown>;
    const profileIds: string[] = [];
    if (updated.passageiro_id) profileIds.push(updated.passageiro_id as string);
    if (updated.motorista_id) profileIds.push(updated.motorista_id as string);
    const profilesMap = await fetchProfiles(supabase, profileIds);

    const result = {
      ...updated,
      passageiro: updated.passageiro_id
        ? profilesMap[updated.passageiro_id as string] || null
        : null,
      motorista: updated.motorista_id
        ? profilesMap[updated.motorista_id as string] || null
        : null,
    };

    return NextResponse.json({ corrida: result as Corrida });
  } catch (err) {
    console.error('[PATCH /api/corridas/[id]]', err);
    return NextResponse.json(
      { error: 'Erro interno do servidor' },
      { status: 500 },
    );
  }
}
