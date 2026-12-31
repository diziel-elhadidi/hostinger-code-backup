'use strict';
// test/def-061-owner-class.test.js — DEF-061 (مسار العيوب، ٣١ ديسمبر ٢٠٢٦)
// مفيش مالك/مكتب/شريك جديد يتعمل: partyclass.checkCreate بيطلب owner_class، والعمود موجود في
// parties وفي schema.sql، لكنه مش في meta.entities.parties.fields و owner_classes مش معرّفة،
// فـprepare() كانت بتشيله قبل البوابة ⇒ كل إنشاء بيرجع 400 PARTY_CLASS_REQUIRED.
// الاختبار: سيرفر حقيقي + POST فعلي + قراءة meta اللي الفورم بياخدها.
const path = require('path'), { spawn } = require('child_process');
const DIR = require('./_drill').mk('d61-');
const PORT = String(3600 + (process.pid % 90));
const BASE = 'http://127.0.0.1:' + PORT;
const ADMIN_PASSWORD = 'D61!pass1234';
let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const H = { 'content-type': 'application/json', 'x-requested-with': 'app' };
const srv = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env: Object.assign({}, process.env, { DATA_DIR: DIR, PORT, ADMIN_PASSWORD, FEATURE_2FA: '0', DIZIEL_BREAKGLASS: '1' }), stdio: ['ignore', 'pipe', 'pipe'] });
let out = ''; srv.stdout.on('data', d => { out += d; }); srv.stderr.on('data', d => { out += d; });
const stop = () => { try { srv.kill('SIGKILL'); } catch (e) { } };
process.on('exit', stop);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  let ready = false;
  for (let i = 0; i < 90; i++) { try { const r = await fetch(BASE + '/'); if (r.status) { ready = true; break; } } catch (e) { } await sleep(1000); }
  ok(ready, '١) السيرفر الحقيقي قام', out.slice(-400));
  if (!ready) { stop(); process.exit(1); }
  const lr = await fetch(BASE + '/api/login', { method: 'POST', headers: H, body: JSON.stringify({ username: 'admin', password: ADMIN_PASSWORD }) });
  const ck = (lr.headers.getSetCookie ? lr.headers.getSetCookie() : []).map(c => c.split(';')[0]).join('; ');
  ok(lr.status === 200 && !!ck, '٢) دخول الأدمن');

  // ٣) الفورم/الشاشة: الحقل لازم يكون في meta اللي بتيجي للواجهة، وقايمته متعرّفة
  const mr = await fetch(BASE + '/api/meta', { headers: Object.assign({ cookie: ck }, H) });
  const meta = await mr.json().catch(() => ({}));
  const f = (() => { try { return (meta.entities.parties.fields || []).find(x => x.k === 'owner_class') || null; } catch (e) { return null; } })();
  ok(!!f, '٣) owner_class بقى حقل في meta.entities.parties', f === null ? 'الحقل مش موجود' : '');
  const opts = (() => { try { return [].concat(meta.lists.owner_classes || meta.owner_classes || []); } catch (e) { return []; } })();
  ok(opts.indexOf('فرد') >= 0 && opts.indexOf('شركة') >= 0 && opts.indexOf('مكتب') >= 0, '٤) قايمة owner_classes متعرّفة (فرد/شركة/مكتب)', JSON.stringify(opts));

  // ٥) الإنشاء الفعلي من الـAPI
  const r = await fetch(BASE + '/api/parties', { method: 'POST', headers: Object.assign({ cookie: ck }, H), body: JSON.stringify({ name: 'مالك فحص ٦١', name_ar: 'مالك فحص ٦١', type: 'مالك فرد', owner_class: 'فرد', national_id: '29001011234561' }) });
  const t = await r.text();
  ok(r.status === 200, '٥) POST /api/parties (مالك فرد + owner_class) = 200', r.status + ' ' + t.slice(0, 250));
  const j = (() => { try { return JSON.parse(t); } catch (e) { return null; } })();
  const code = j && (j.code || (j.row && j.row.code));
  ok(!!code, '٦) رجع كود للمالك', JSON.stringify(j).slice(0, 200));
  // ٧) الصف اتكتب فعلًا بقيمته
  if (code) { const gr = await fetch(BASE + '/api/parties/' + encodeURIComponent(code), { headers: Object.assign({ cookie: ck }, H) }); const row = await gr.json().catch(() => ({})); const rr = row.row || row; ok(String(rr.owner_class || '') === 'فرد', '٧) owner_class محفوظ على الصف = فرد', JSON.stringify(rr.owner_class)); }
  // ٨) تصنيف غلط يترفض (البوابة لسه شغالة)
  const badr = await fetch(BASE + '/api/parties', { method: 'POST', headers: Object.assign({ cookie: ck }, H), body: JSON.stringify({ name: 'مالك فحص ٦١ب', type: 'مالك فرد', owner_class: 'حاجة غلط', national_id: '29001011234562' }) });
  ok(badr.status === 400, '٨) تصنيف برّه القايمة لسه مرفوض (400)', badr.status);
  stop();
  if (fail) { console.log('FAIL ' + fail); process.exit(1); }
  console.log('PASS 8/8');
  process.exit(0);
})();
