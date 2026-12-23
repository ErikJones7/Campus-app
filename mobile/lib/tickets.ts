import AsyncStorage from '@react-native-async-storage/async-storage';
import { EVENT_SELECT } from './groups';
import { supabase } from './supabase';
import type { CampusEvent, Rsvp, Ticket } from './types';

// Tickets are kept on the phone, so they open at the door even without signal.
export type SavedEvent = { event: CampusEvent; ticket: Ticket | null; rsvp: Rsvp };
const PREFIX = 'campus.ticket.';
const keyOf = (userId: string, eventId: string) => `${PREFIX}${userId}.${eventId}`;

export async function savedEvent(userId: string, eventId: string): Promise<SavedEvent | null> {
  try {
    const v = await AsyncStorage.getItem(keyOf(userId, eventId));
    return v ? (JSON.parse(v) as SavedEvent) : null;
  } catch {
    return null;
  }
}

export function saveEvent(userId: string, s: SavedEvent) {
  const key = keyOf(userId, s.event.id);
  (s.rsvp === 'going' ? AsyncStorage.setItem(key, JSON.stringify(s)) : AsyncStorage.removeItem(key)).catch(() => {});
}

// Saves every ticket you hold, and clears the ones that are over.
export async function saveMyTickets(userId: string) {
  const { data, error } = await supabase
    .from('tickets')
    .select(`id, event_id, code, status, checked_in_at, event:events(${EVENT_SELECT})`)
    .eq('user_id', userId)
    .neq('status', 'canceled')
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) return;
  const dayAgo = Date.now() - 864e5;
  for (const row of (data ?? []) as unknown as (Ticket & { event: CampusEvent | null })[]) {
    const { event, ...ticket } = row;
    if (!event) continue;
    if (new Date(event.ends_at ?? event.starts_at).getTime() > dayAgo) saveEvent(userId, { event, ticket, rsvp: 'going' });
    else AsyncStorage.removeItem(keyOf(userId, event.id)).catch(() => {});
  }
}

export async function clearSavedTickets() {
  const keys = await AsyncStorage.getAllKeys().catch(() => [] as readonly string[]);
  await Promise.all(keys.filter((k) => k.startsWith(PREFIX)).map((k) => AsyncStorage.removeItem(k).catch(() => {})));
}
