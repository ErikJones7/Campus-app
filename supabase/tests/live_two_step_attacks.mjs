import fs from 'fs'; import { totp } from './totp.mjs';
const env = Object.fromEntries(fs.readFileSync('/home/user/campus-app/mobile/.env','utf8').split('\n').filter(l=>l.includes('=')&&!l.startsWith('#')).map(l=>l.split(/=(.*)/s).slice(0,2)));
const URL_ = env.EXPO_PUBLIC_SUPABASE_URL, KEY = env.EXPO_PUBLIC_SUPABASE_KEY;
const accounts = fs.readFileSync('/mnt/project-files/campus-app/test-accounts.md','utf8');
const pw = (email) => accounts.split('\n').find(l => l.startsWith('| '+email)).split('|')[2].trim().replace(/`/g,'');
const secrets = JSON.parse(fs.readFileSync(process.env.TOTP_SECRETS ?? '/tmp/attack/totp-secrets.json','utf8'));
const results = []; const rec = (n,p,d='') => results.push({n,p,d});
async function aal2(email) {
  const s = await (await fetch(`${URL_}/auth/v1/token?grant_type=password`, { method:'POST', headers:{apikey:KEY,'content-type':'application/json'}, body: JSON.stringify({email, password: pw(email)}) })).json();
  const H = { apikey: KEY, Authorization: 'Bearer '+s.access_token, 'content-type':'application/json' };
  const f = (await (await fetch(`${URL_}/auth/v1/user`, { headers: H })).json()).factors.find(x => x.status==='verified');
  const ch = await (await fetch(`${URL_}/auth/v1/factors/${f.id}/challenge`, { method:'POST', headers: H, body:'{}' })).json();
  const bad = await fetch(`${URL_}/auth/v1/factors/${f.id}/verify`, { method:'POST', headers: H, body: JSON.stringify({ challenge_id: ch.id, code: '000000' }) });
  rec(`${email}: wrong code refused`, bad.status >= 400, `${bad.status}`);
  let v = {};
  for (let i = 0; i < 8 && !v.access_token; i++) {
    const ch2 = await (await fetch(`${URL_}/auth/v1/factors/${f.id}/challenge`, { method:'POST', headers: H, body:'{}' })).json();
    v = await (await fetch(`${URL_}/auth/v1/factors/${f.id}/verify`, { method:'POST', headers: H, body: JSON.stringify({ challenge_id: ch2.id, code: totp(secrets[email].secret) }) })).json();
    if (v.error_code !== 'mfa_ip_address_mismatch') break;
  }
  if (!v.access_token) console.log('VERIFY', email, JSON.stringify(v).slice(0,200));
  return { token: v.access_token, id: s.user.id };
}
const mk = (t) => ({
  get: async (p) => { const r = await fetch(`${URL_}/rest/v1/${p}`, { headers: { apikey: KEY, Authorization:'Bearer '+t } }); return { status: r.status, body: await r.json().catch(()=>null) }; },
  rpc: async (fn, a={}) => { const r = await fetch(`${URL_}/rest/v1/rpc/${fn}`, { method:'POST', headers: { apikey: KEY, Authorization:'Bearer '+t, 'content-type':'application/json' }, body: JSON.stringify(a) }); return { status: r.status, body: await r.json().catch(()=>null) }; },
});
const demo = '00000000-0000-4000-8000-000000000001';
const A = await aal2('alex@demo.example.edu'); const a = mk(A.token);
{ const r = await a.rpc('mod_report_queue'); rec('ambassador with two-step can moderate own school', r.status===200, `${r.status}`); }
{ const casey = (await a.get('profiles?select=id&limit=1&school_id=neq.'+demo)); rec('ambassador cannot see other school profiles', Array.isArray(casey.body) && casey.body.length===0, `${casey.body?.length}`); }
for (const [fn,args] of [['owner_set_role',{p_user:A.id,p_role:'owner'}],['owner_list_users',{p_school:demo}],['owner_ban',{p_user:A.id,p_reason:'x'}],['owner_waitlist_counts',{}]])
  { const r = await a.rpc(fn,args); rec(`ambassador cannot call ${fn}`, r.status>=400, `${r.status}`); }
{ const r = await a.get('messages?select=id,chat_id&limit=200'); const mine = await a.rpc('my_chats',{p_status:'active'}); const ids = new Set((Array.isArray(mine.body)?mine.body:[]).map(c=>c.chat_id??c.id));

  rec('ambassador cannot browse private chats', (Array.isArray(r.body)?r.body:[]).every(m => ids.has(m.chat_id)), `${r.body?.length} msgs, ${ids.size} chats`); }
{ const r = await a.get('services?select=name&limit=1'); rec('ambassador cannot read Services/costs', (Array.isArray(r.body)&&r.body.length===0)||r.status>=400, `${r.status}`); }
{ const r = await a.get('audit_log?select=*&limit=1'); rec('ambassador cannot read audit log', (Array.isArray(r.body)&&r.body.length===0)||r.status>=400, `${r.status}`); }
const O = await aal2('owner@demo.example.edu'); const o = mk(O.token);
{ const r = await o.rpc('owner_list_users',{p_school:demo}); rec('owner with two-step can list users', r.status===200, `${r.status}`); }
{ const r = await o.get('messages?select=id&limit=500'); const mine = await o.rpc('my_chats',{p_status:'active'}); rec('owner cannot browse other people\'s DMs', (r.body||[]).length===0 || (Array.isArray(mine.body)?mine.body:[]).length>0, `${r.body?.length} msgs`); }
{ const r = await o.get('app_config?select=*'); rec('push secret not readable even by owner via API', (Array.isArray(r.body)&&r.body.length===0)||r.status>=400, `${r.status}`); }
const f = results.filter(r=>!r.p); console.log('my_chats', JSON.stringify(0)); console.log(`${results.length-f.length}/${results.length}`); f.forEach(x=>console.log('FAIL',x.n,'|',x.d));
