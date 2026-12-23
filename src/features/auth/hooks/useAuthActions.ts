'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { services } from '@/data';
import type { SignInInput, SignUpInput } from '@/domain/accounts';
import type { Session } from '@/data/ports';
import { SESSION_KEY } from './useSession';

/**
 * Sign-in, sign-up and sign-out. The new session is written to the cache at
 * once, and everything else is dropped, so nothing from the last person shows.
 */
export function useSignIn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SignInInput) => services.auth.signIn(input),
    onSuccess: (session: Session) => {
      queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== SESSION_KEY[0] });
      queryClient.setQueryData(SESSION_KEY, session);
    },
  });
}

export function useSignUp() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SignUpInput) => services.auth.signUp(input),
    onSuccess: (session: Session) => {
      queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== SESSION_KEY[0] });
      queryClient.setQueryData(SESSION_KEY, session);
    },
  });
}

export function useSignOut() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => services.auth.signOut(),
    onSuccess: () => {
      queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== SESSION_KEY[0] });
      queryClient.setQueryData(SESSION_KEY, null);
    },
  });
}
