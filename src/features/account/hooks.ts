'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { services } from '@/data';
import type { AccountUpdateInput, Actor } from '@/data/ports';
import type { NewTicketInput, TicketReplyInput } from '@/domain/support';
import type { InboxMessageId, TicketId } from '@/domain/types';
import { useActor } from '@/features/auth';

/**
 * A person's own account, reports and inbox. Keys sit under 'own' and the user
 * id, so one person's data is never shown to the next person on this browser.
 */
const scope = (actor: Actor | null) => ['own', 'account', actor?.userId ?? 'none'] as const;

export function useOwnAccount() {
  const actor = useActor();
  return useQuery({ queryKey: [...scope(actor)], queryFn: () => services.gateway.getOwnAccount(actor!), enabled: actor !== null });
}
export function useInbox() {
  const actor = useActor();
  return useQuery({ queryKey: [...scope(actor), 'inbox'], queryFn: () => services.gateway.listInbox(actor!), enabled: actor !== null });
}
export function useOwnTickets() {
  const actor = useActor();
  return useQuery({ queryKey: [...scope(actor), 'tickets'], queryFn: () => services.gateway.listOwnTickets(actor!), enabled: actor !== null });
}
export function useOwnTicket(ticketId: TicketId) {
  const actor = useActor();
  return useQuery({
    queryKey: [...scope(actor), 'ticket', ticketId],
    queryFn: () => services.gateway.getOwnTicket(actor!, ticketId),
    enabled: actor !== null,
    retry: false,
  });
}
export const useCommunities = () =>
  useQuery({ queryKey: ['public', 'communities'], queryFn: () => services.gateway.listCommunities() });

function useWrite<TInput, TResult>(run: (actor: Actor, input: TInput) => Promise<TResult>) {
  const actor = useActor();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: TInput) => {
      if (!actor) throw new Error('Not signed in.');
      return run(actor, input);
    },
    // Only after the write has returned: refresh the person's own data, the session (name, type) and the team's queue.
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['own'] }),
        queryClient.invalidateQueries({ queryKey: ['session'] }),
        queryClient.invalidateQueries({ queryKey: ['admin'] }),
      ]),
  });
}

const g = () => services.gateway;
export const useCreateTicket = () => useWrite((a, input: NewTicketInput) => g().createTicket(a, input));
export const useReplyToTicket = () =>
  useWrite((a, input: { ticketId: TicketId; reply: TicketReplyInput }) => g().replyToOwnTicket(a, input.ticketId, input.reply));
export const useMarkRead = () => useWrite((a, ids: InboxMessageId[] | 'all') => g().markInboxRead(a, ids));
export const useUpdateAccount = () => useWrite((a, input: AccountUpdateInput) => g().updateOwnAccount(a, input));
