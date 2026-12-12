'use client';

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/lib/supabase';

interface AuthContextType {
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signInWithGoogle: (redirectTo?: string) => Promise<{ error: string | null }>;
  signUp: (
    email: string,
    password: string,
    metadata: Record<string, string>,
  ) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

/* Traduz erros crus do Supabase (ex.: "Failed to fetch" quando o projeto
   está pausado/fora do ar) para mensagem clara em português. */
function erroAmigavel(error: { message?: string; name?: string } | null): string {
  if (!error) return '';
  const msg = error.message ?? '';
  if (error.name === 'AuthRetryableFetchError' || /failed to fetch|fetch/i.test(msg)) {
    return 'Não foi possível conectar ao servidor. Verifique sua internet e tente novamente em alguns instantes.';
  }
  return msg;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchProfile = useCallback(async (userId: string) => {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single();

    if (error) {
      console.warn('Perfil DB falhou, usando user_metadata como fallback:', error.message);
      // RLS recursion fallback: build profile from user metadata
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        const meta = user.user_metadata || {};
        setProfile({
          id: user.id,
          nome: meta.nome || meta.full_name || user.email?.split('@')[0] || 'Usuário',
          email: user.email ?? '',
          telefone: meta.telefone || null,
          foto_url: meta.avatar_url || meta.foto_url || null,
          role: meta.role || 'passageiro',
          pontos: meta.pontos || 0,
          avaliacao_media: meta.avaliacao_media || null,
          total_corridas: meta.total_corridas || 0,
          created_at: user.created_at,
          updated_at: user.updated_at || user.created_at,
        } as unknown as Profile);
      }
      return;
    }
    setProfile(data as Profile);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (user) {
      await fetchProfile(user.id);
    }
  }, [user, fetchProfile]);

  useEffect(() => {
    // Get initial session
    supabase.auth.getSession().then(({ data: { session } }) => {
      const currentUser = session?.user ?? null;
      setUser(currentUser);
      if (currentUser) {
        fetchProfile(currentUser.id).finally(() => setLoading(false));
      } else {
        setLoading(false);
      }
    });

    // Listen for auth state changes
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (_event, session) => {
      const currentUser = session?.user ?? null;
      setUser(currentUser);
      if (currentUser) {
        await fetchProfile(currentUser.id);
      } else {
        setProfile(null);
      }
      setLoading(false);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [fetchProfile]);

  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      return { error: erroAmigavel(error) };
    }
    return { error: null };
  };

  const signUp = async (
    email: string,
    password: string,
    metadata: Record<string, string>,
  ) => {
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: metadata,
      },
    });
    if (error) {
      return { error: erroAmigavel(error) };
    }
    return { error: null };
  };

  const signInWithGoogle = async (redirectTo?: string) => {
    const dest = redirectTo || '/dashboard';
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: typeof window !== 'undefined'
          ? window.location.origin + dest
          : undefined,
      },
    });
    if (error) {
      return { error: erroAmigavel(error) };
    }
    return { error: null };
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    setUser(null);
    setProfile(null);
  };

  return (
    <AuthContext.Provider
      value={{ user, profile, loading, signIn, signInWithGoogle, signUp, signOut, refreshProfile }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth deve ser usado dentro de um AuthProvider');
  }
  return context;
}
