import { atMySchool } from './school';
import { supabase } from './supabase';
import type { Listing, ListingCategory, ListingCondition } from './types';

export const LISTING_SELECT =
  'id, school_id, seller_id, title, description, category, price_cents, condition, pickup, class_group_id, image_paths, status, expires_at, created_at, seller:profiles!listings_seller_id_fkey(id, display_name, avatar_path, handle, class_year), class_group:groups(id, name, code)';

export const CATEGORIES: { key: ListingCategory; label: string }[] = [
  { key: 'textbooks', label: 'Textbooks' },
  { key: 'furniture', label: 'Furniture' },
  { key: 'tickets', label: 'Tickets' },
  { key: 'electronics', label: 'Electronics' },
  { key: 'clothing', label: 'Clothing' },
  { key: 'housing', label: 'Housing' },
  { key: 'other', label: 'Other' },
];
export const CATEGORY_LABEL = Object.fromEntries(CATEGORIES.map((c) => [c.key, c.label])) as Record<ListingCategory, string>;

export const CONDITIONS: { key: ListingCondition; label: string }[] = [
  { key: 'new', label: 'New' },
  { key: 'like_new', label: 'Like new' },
  { key: 'good', label: 'Good' },
  { key: 'fair', label: 'Fair' },
];
export const CONDITION_LABEL = Object.fromEntries(CONDITIONS.map((c) => [c.key, c.label])) as Record<ListingCondition, string>;

export function formatPrice(cents: number | null | undefined) {
  if (!cents) return 'Free';
  const d = cents / 100;
  return `$${d % 1 === 0 ? d.toFixed(0) : d.toFixed(2)}`;
}

// Turns "12", "$12.50" or "free" into cents; null means free.
export function parsePrice(s: string): number | null | 'bad' {
  const t = s.trim().replace(/^\$/, '');
  if (!t || /^free$/i.test(t)) return null;
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(t)) return 'bad';
  const c = Math.round(parseFloat(t) * 100);
  return c === 0 ? null : c;
}

export async function loadListings(opts: { category?: ListingCategory | null; search?: string; classId?: string | null; sellerId?: string; mine?: boolean }) {
  let q = supabase.from('listings').select(LISTING_SELECT).order('created_at', { ascending: false }).limit(60);
  if (opts.mine && opts.sellerId) q = q.eq('seller_id', opts.sellerId).neq('status', 'removed');
  else {
    q = atMySchool(q).eq('status', 'active').gt('expires_at', new Date().toISOString());
    if (opts.sellerId) q = q.eq('seller_id', opts.sellerId);
  }
  if (opts.category) q = q.eq('category', opts.category);
  if (opts.classId) q = q.eq('class_group_id', opts.classId);
  const s = (opts.search ?? '').trim().replace(/[%,()]/g, '');
  if (s.length >= 2) q = q.or(`title.ilike.%${s}%,description.ilike.%${s}%`);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as unknown as Listing[];
}

export async function loadListing(id: string) {
  const { data, error } = await supabase.from('listings').select(LISTING_SELECT).eq('id', id).maybeSingle();
  if (error) throw error;
  return data as unknown as Listing | null;
}
