// purge-files: called by the database (dispatch_purge, every 5 minutes) when deleted posts, messages,
// stories or pictures left files behind. Erases those files from storage, then clears the list.
import { createClient } from 'npm:@supabase/supabase-js@2';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

const PUBLIC_BUCKETS = ['avatars', 'post-images', 'post-videos', 'post-files'];

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('method', { status: 405 });
  const { data: secret } = await db.from('app_config').select('value').eq('key', 'push_secret').single();
  if (!secret?.value || req.headers.get('x-push-secret') !== secret.value) return new Response('forbidden', { status: 403 });

  const { data: rows, error } = await db.from('storage_trash').select('path, chat').order('added_at').limit(100);
  if (error) return Response.json({ error: 'list_failed' }, { status: 500 });

  let erased = 0;
  const failed: string[] = [];
  for (const chat of [true, false]) {
    const paths = (rows ?? []).filter((r) => r.chat === chat).map((r) => r.path as string);
    if (!paths.length) continue;
    // Asking a bucket to remove a file it doesn't have is harmless, so every possible bucket is tried.
    const results = await Promise.all((chat ? ['chat-media'] : PUBLIC_BUCKETS).map((b) => db.storage.from(b).remove(paths)));
    if (results.some((r) => r.error)) {
      failed.push(...paths);
      continue; // Stays on the list for the next run.
    }
    const { error: e } = await db.from('storage_trash').delete().in('path', paths);
    if (e) failed.push(...paths);
    else erased += paths.length;
  }
  if (failed.length) console.error(`purge-files: ${failed.length} files left for the next run`);
  return Response.json({ erased, failed: failed.length });
});
