import { supabase } from './supabase';

let n = 0;

// Calls back shortly after any game at your school changes, so scores on screen stay current.
export function onGameChange(cb: () => void) {
  let t: ReturnType<typeof setTimeout> | null = null;
  const ch = supabase
    .channel(`games-${++n}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'games' }, () => {
      if (t) clearTimeout(t);
      t = setTimeout(cb, 300);
    })
    .subscribe();
  return () => {
    if (t) clearTimeout(t);
    supabase.removeChannel(ch);
  };
}
