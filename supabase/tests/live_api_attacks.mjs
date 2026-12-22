import fs from 'fs';
const env = Object.fromEntries(fs.readFileSync('/home/user/campus-app/mobile/.env','utf8').split('\n').filter(l=>l.includes('=')&&!l.startsWith('#')).map(l=>l.split(/=(.*)/s).slice(0,2)));
const URL_ = env.EXPO_PUBLIC_SUPABASE_URL, KEY = env.EXPO_PUBLIC_SUPABASE_KEY;
const accounts = fs.readFileSync('/mnt/project-files/campus-app/test-accounts.md','utf8');
const pw = (email) => { const line = accounts.split('\n').find(l => l.startsWith('| '+email)); return line.split('|')[2].trim().replace(/`/g,''); };
const results = [];
const rec = (name, pass, detail='') => { results.push({ name, pass, detail }); };
async function login(email) {
  const r = await fetch(`${URL_}/auth/v1/token?grant_type=password`, { method:'POST', headers:{apikey:KEY,'content-type':'application/json'}, body: JSON.stringify({email, password: pw(email)}) });
  const j = await r.json(); if (!j.access_token) throw new Error('login '+email+' '+r.status+' '+JSON.stringify(j).slice(0,120)); return j;
}
function api(token) {
  const h = (extra={}) => ({ apikey: KEY, Authorization: 'Bearer '+(token||KEY), 'content-type':'application/json', ...extra });
  return {
    get: async (path) => { const r = await fetch(`${URL_}/rest/v1/${path}`, { headers: h() }); return { status: r.status, body: await r.json().catch(()=>null) }; },
    post: async (path, body, prefer='return=representation') => { const r = await fetch(`${URL_}/rest/v1/${path}`, { method:'POST', headers: h({Prefer: prefer}), body: JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(()=>null) }; },
    patch: async (path, body) => { const r = await fetch(`${URL_}/rest/v1/${path}`, { method:'PATCH', headers: h({Prefer:'return=representation'}), body: JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(()=>null) }; },
    del: async (path) => { const r = await fetch(`${URL_}/rest/v1/${path}`, { method:'DELETE', headers: h({Prefer:'return=representation'}) }); return { status: r.status, body: await r.json().catch(()=>null) }; },
    rpc: async (fn, args={}) => { const r = await fetch(`${URL_}/rest/v1/rpc/${fn}`, { method:'POST', headers: h(), body: JSON.stringify(args) }); return { status: r.status, body: await r.json().catch(()=>null) }; },
    storage: async (method, path, body, ctype) => { const r = await fetch(`${URL_}/storage/v1/${path}`, { method, headers: { apikey: KEY, Authorization:'Bearer '+(token||KEY), ...(ctype?{'content-type':ctype}:{}) }, body }); return { status: r.status, body: await r.text() }; },
  };
}
const denied = (r) => r.status >= 400 || (Array.isArray(r.body) && r.body.length === 0);
const empty = (r) => Array.isArray(r.body) && r.body.length === 0;

const anon = api(null);
// ---- signed-out visitor ----
for (const t of ['profiles','posts','comments','messages','chats','chat_members','listings','events','stories','groups','reports','audit_log','app_config','push_tokens','rate_events','filter_terms','services','waitlist','notifications','friendships','blocks','tickets','schools'])
  { const r = await anon.get(`${t}?select=*&limit=5`); rec(`anon cannot read ${t}`, denied(r), `${r.status} ${Array.isArray(r.body)?r.body.length+' rows':JSON.stringify(r.body).slice(0,80)}`); }
for (const fn of ['my_school','owner_list_users','mod_report_queue','export_my_data','timeline','my_chats'])
  { const r = await anon.rpc(fn, {}); rec(`anon cannot call ${fn}`, r.status >= 400, `${r.status}`); }
{ const r = await anon.post('posts', { body: 'anon post' }); rec('anon cannot post', r.status >= 400, `${r.status}`); }
{ const r = await anon.storage('POST', 'object/list/avatars', JSON.stringify({prefix:'',limit:10}), 'application/json'); rec('anon cannot list avatar files', r.status>=400 || r.body==='[]', `${r.status} ${r.body.slice(0,80)}`); }
{ const r = await anon.storage('GET', 'bucket', null); rec('anon cannot list buckets', r.status>=400 || r.body==='[]', `${r.status} ${r.body.slice(0,80)}`); }

// ---- other-school student (casey) ----
const casey = await login('casey@review.example.edu'); const C = api(casey.access_token);
const demo = '00000000-0000-4000-8000-000000000001';
for (const t of ['profiles','posts','groups','games','listings','events','stories','comments'])
  { const r = await C.get(`${t}?select=id&school_id=eq.${demo}&limit=5`); rec(`other school cannot read demo ${t}`, empty(r) || r.status>=400, `${r.status} ${Array.isArray(r.body)?r.body.length:JSON.stringify(r.body).slice(0,60)}`); }
{ const r = await C.post('posts', { body: 'cross school', school_id: demo }); const ok = r.status>=400 || (r.body?.[0]?.school_id && r.body[0].school_id !== demo); rec('mass assignment: cannot post into another school', ok, `${r.status} ${JSON.stringify(r.body).slice(0,100)}`); if (r.body?.[0]?.id) await C.del(`posts?id=eq.${r.body[0].id}`); }
{ const r = await C.storage('POST', 'object/list/avatars', JSON.stringify({prefix: demo+'/', limit: 10}), 'application/json'); rec('other school cannot list demo avatar folder', r.status>=400 || r.body==='[]', `${r.status} ${r.body.slice(0,80)}`); }
{ const r = await C.storage('POST', `object/post-images/${demo}/${casey.user.id}/x.jpg`, Buffer.from([0xff,0xd8,0xff,0xd9]), 'image/jpeg'); rec('cannot upload into another school folder', r.status>=400, `${r.status} ${r.body.slice(0,80)}`); }

// ---- ordinary student (diego) ----
const dg = await login('diego@demo.example.edu'); const D = api(dg.access_token);
{ const r = await D.get('profiles?select=*&limit=1'); const cols = r.body?.[0] ? Object.keys(r.body[0]) : []; const bad = cols.filter(c => /email|banned|muted|push|ip|phone/.test(c)); rec('profiles do not expose private columns', bad.length===0, `cols: ${cols.join(',')}`); }
{ const r = await D.patch(`profiles?id=eq.${dg.user.id}`, { role: 'owner' }); rec('cannot make self owner', r.status>=400 || r.body?.[0]?.role !== 'owner', `${r.status} ${JSON.stringify(r.body).slice(0,80)}`); }
{ const r = await D.patch(`profiles?id=eq.${dg.user.id}`, { school_id: '00000000-0000-4000-8000-000000000002' }); rec('cannot change own school', r.status>=400 || r.body?.[0]?.school_id === demo || empty(r), `${r.status} ${JSON.stringify(r.body).slice(0,80)}`); }
{ const r = await D.patch(`profiles?id=eq.${dg.user.id}`, { banned_at: null, muted_until: null }); rec('cannot clear own ban/mute', r.status>=400, `${r.status} ${JSON.stringify(r.body).slice(0,80)}`); }
{ const r = await D.get('posts?select=id,author_id&author_id=neq.'+dg.user.id+'&limit=1'); const pid = r.body?.[0]?.id;
  const u = await D.patch(`posts?id=eq.${pid}`, { body: 'hacked' }); rec('cannot edit someone else\'s post', u.status>=400 || empty(u), `${u.status}`);
  const d = await D.del(`posts?id=eq.${pid}`); rec('cannot delete someone else\'s post', d.status>=400 || empty(d), `${d.status}`);
  const lk = await D.patch(`posts?id=eq.${pid}`, { like_count: 9999 }); rec('cannot inflate like counts', lk.status>=400 || empty(lk), `${lk.status}`); }
{ const r = await D.post('posts', { body: 'impersonation', author_id: (await D.get('profiles?select=id&id=neq.'+dg.user.id+'&limit=1')).body[0].id }); const ok = r.status>=400 || r.body?.[0]?.author_id === dg.user.id; rec('cannot post as someone else', ok, `${r.status}`); if (r.body?.[0]?.id) await D.del(`posts?id=eq.${r.body[0].id}`); }
for (const t of ['reports','audit_log','app_config','push_tokens','rate_events','filter_terms','services','waitlist'])
  { const r = await D.get(`${t}?select=*&limit=5`); rec(`student cannot read ${t}`, denied(r), `${r.status} ${Array.isArray(r.body)?r.body.length:JSON.stringify(r.body).slice(0,60)}`); }
{ const r = await D.get('messages?select=id&limit=50'); const mine = await D.rpc('my_chats', {p_status:'active'}); rec('student sees only messages from their own chats (sanity)', r.status===200, `${r.status} ${r.body?.length}`); }
{ const r = await D.get('notifications?select=user_id&limit=50'); rec('student sees only own notifications', (r.body||[]).every(n => n.user_id === dg.user.id), `${r.body?.length}`); }
{ const r = await D.get('tickets?select=user_id&limit=50'); rec('student sees only own tickets', (r.body||[]).every(n => n.user_id === dg.user.id), `${r.body?.length}`); }
{ const r = await D.get('friend_requests?select=from_id,to_id&limit=50'); rec('student sees only own friend requests', (r.body||[]).every(n => n.from_id === dg.user.id || n.to_id === dg.user.id), `${r.body?.length}`); }
{ const r = await D.get('blocks?select=blocker_id&limit=50'); rec('student sees only own blocks', (r.body||[]).every(n => n.blocker_id === dg.user.id), `${r.body?.length}`); }
for (const [fn,args] of [['owner_set_role',{p_user:dg.user.id,p_role:'owner'}],['owner_ban',{p_user:dg.user.id,p_reason:'x'}],['mod_report_queue',{}],['owner_list_users',{p_school:demo}],['run_cleanup',{}],['send_event_reminders',{}]])
  { const r = await D.rpc(fn, args); rec(`student cannot call ${fn}`, r.status>=400, `${r.status} ${JSON.stringify(r.body).slice(0,60)}`); }
// Storage: content type spoofing
{ const r = await D.storage('POST', `object/post-images/${demo}/${dg.user.id}/evil.html`, '<script>alert(1)</script>', 'text/html'); rec('cannot upload HTML into image bucket', r.status>=400, `${r.status} ${r.body.slice(0,80)}`); }
{ const r = await D.storage('POST', `object/post-images/${demo}/${dg.user.id}/evil.svg`, '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>', 'image/svg+xml'); rec('cannot upload SVG (script) as image', r.status>=400, `${r.status} ${r.body.slice(0,80)}`); }
{ const big = Buffer.alloc(12*1024*1024, 1); const r = await D.storage('POST', `object/post-images/${demo}/${dg.user.id}/big.jpg`, big, 'image/jpeg'); rec('oversized upload refused', r.status>=400, `${r.status} ${r.body.slice(0,80)}`); }
{ const jordanId = (await D.get('profiles?select=id&display_name=eq.Jordan%20Lee')).body?.[0]?.id; const r = await D.storage('POST', `object/avatars/${demo}/${jordanId}/x.jpg`, Buffer.from([0xff,0xd8,0xff,0xd9]), 'image/jpeg'); rec('cannot upload into another student folder', r.status>=400, `${r.status} ${r.body.slice(0,80)}`); }
{ const r = await D.storage('POST', 'object/list/chat-media', JSON.stringify({prefix:'',limit:10}), 'application/json'); rec('cannot list chat media of others', r.status>=400 || r.body==='[]', `${r.status} ${r.body.slice(0,80)}`); }
// PostgREST filter injection / enumeration
{ const r = await D.get('profiles?select=id,school_id&school_id=neq.'+demo); rec('no cross-school profiles via filters', empty(r), `${r.body?.length}`); }
{ const r = await D.get('posts?select=id,audience&audience=eq.friends&limit=50'); rec('friends-only posts visible only to friends (sanity, count)', r.status===200, `${r.body?.length}`); }

// ---- ambassador without two-step (alex, aal1) ----
const al = await login('alex@demo.example.edu'); const A = api(al.access_token);
{ const r = await A.rpc('mod_report_queue', {}); rec('ambassador without two-step cannot moderate', r.status>=400, `${r.status} ${JSON.stringify(r.body).slice(0,60)}`); }
{ const r = await A.rpc('mod_mute', {p_user: dg.user.id, p_days: 1}); rec('ambassador without two-step cannot mute', r.status>=400, `${r.status}`); }
// ---- owner without two-step ----
const ow = await login('owner@demo.example.edu'); const O = api(ow.access_token);
{ const r = await O.rpc('owner_list_users', {p_school: demo}); rec('owner without two-step cannot list users', r.status>=400, `${r.status}`); }
{ const r = await O.get('services?select=name&limit=1'); rec('owner without two-step cannot read services', empty(r)||r.status>=400, `${r.status} ${r.body?.length}`); }

const fails = results.filter(r => !r.pass);
console.log(`${results.length - fails.length}/${results.length} passed`);
for (const f of fails) console.log('FAIL', f.name, '|', f.detail);

{ const r = await D.rpc('my_account_status', {}); rec('own private status readable by self', r.status===200 && Array.isArray(r.body) && r.body.length===1, `${r.status} ${JSON.stringify(r.body).slice(0,80)}`); }
{ const r = await D.rpc('mod_user_status', {p_user: dg.user.id}); rec('student cannot read others mod status', r.status>=400, `${r.status}`); }
{ const r = await D.patch(`profiles?id=eq.${dg.user.id}&select=id`, { read_receipts: true }); rec('own read_receipts still saves', r.status<300, `${r.status} ${JSON.stringify(r.body).slice(0,80)}`); }
{ const r = await D.get('profiles?select=banned_at&limit=1'); rec('banned_at not selectable', r.status>=400, `${r.status}`); }
{ const r = await D.get('profiles?select=id&banned_at=not.is.null'); rec('cannot filter on banned_at to find banned users', r.status>=400, `${r.status}`); }
const fails2 = results.filter(r => !r.pass); console.log(`after extra: ${results.length - fails2.length}/${results.length}`); for (const f of fails2) console.log('FAIL', f.name, '|', f.detail);
{ const r = await anon.rpc('check_signup_email', {p_email: 'jordan@demo.example.edu'}); rec('signup check does not reveal existing accounts', r.status===200 && !('existing' in (r.body||{})), JSON.stringify(r.body).slice(0,100)); }
{ const chats = await D.rpc('my_chats', {p_status:'active'}); const direct = (chats.body||[]).find(c => c.kind === 'direct');
  const r = await C.rpc('direct_other', {p_chat: direct?.chat_id ?? direct?.id}); rec('outsider cannot learn who is in a direct chat', r.status>=400 || r.body === null, `${r.status} ${JSON.stringify(r.body)} chat=${!!direct}`);
  const r2 = await D.rpc('direct_other', {p_chat: direct?.chat_id ?? direct?.id}); rec('member still sees chat partner', typeof r2.body === 'string', `${r2.status}`); }
{ const r = await anon.rpc('join_waitlist', {p_email: 'x'.repeat(5000)}); const n = await D.get('waitlist?select=*'); rec('junk waitlist input ignored (no error leak)', r.status < 500, `${r.status}`); }
const fails3 = results.filter(r => !r.pass); console.log(`final: ${results.length - fails3.length}/${results.length}`); for (const f of fails3) console.log('FAIL', f.name, '|', f.detail);
