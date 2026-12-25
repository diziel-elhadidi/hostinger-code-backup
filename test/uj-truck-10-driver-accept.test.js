'use strict';
// test/uj-truck-10-driver-accept.test.js — UJ-TRUCK-10 · قبول السائق (٢٥ ديسمبر ٢٠٢٦)
// البند: السواق ماكانش بيقدر يقبل الرحلة، وكل المراحل مقفولة عليه لحد ما يقبل.
// المسار موجود على السيرفر (POST /api/driver/ops/<code>/accept → opsaccept.decideDriver) والويب
// بيبعته، واللينك /driver/ بقى يوصل للشاشة الشغالة. التيست ده بيثبت السلوك من بره بالـHTTP:
//   قبل القبول = المرحلة مرفوضة برسالة القبول · بعد القبول = الرحلة بتفتح · والقبول متسجل باسمه ووقته.
const fs = require('node:fs');
const path = require('node:path');
const DIR = require('./_drill').mk('truck10-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0'; process.env.ADMIN_PASSWORD = 'Gr!pass1234';
const D = require('../db'); const { server } = require('../server'); const { Readable } = require('node:stream');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };
const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])); };
const ses = (uid, who) => { const tok = 'tok-' + who + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() }); return tok; };
const call = (method, url, tok, body) => new Promise((resolve) => {
  const payload = body == null ? Buffer.alloc(0) : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  const req = Readable.from([payload]); req.method = method; req.url = url;
  req.headers = { host: '127.0.0.1', 'x-requested-with': 'app', cookie: 'sid=' + tok, 'content-type': 'application/json', 'content-length': String(payload.length) };
  req.socket = { remoteAddress: '127.0.0.1' };
  const chunks = []; let status = 0;
  const res = { statusCode: 200, setHeader: () => {}, getHeader: () => undefined, removeHeader: () => {}, writeHead: (s) => { status = s; }, write: (c) => { if (c) chunks.push(Buffer.from(c)); return true; }, end: (c) => { if (c) chunks.push(Buffer.from(c)); resolve({ status: status || res.statusCode, body: Buffer.concat(chunks).toString('utf8') }); }, on: () => {}, once: () => {}, emit: () => {} };
  try { server.emit('request', req, res); } catch (e) { resolve({ status: 0, body: 'THROW ' + e.message }); }
});
const J = (r) => { try { return JSON.parse(r.body); } catch (e) { return null; } };

(async () => {
  const C = 'C-T10', S = 'S-T10', TR = 'TR-T10', DR = 'D-T10', OP = 'OP-T10';
  ins('parties', { code: C, name: 'عميل قبول السواق', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000200', is_test: 0 });
  ins('parties', { code: S, name: 'مورد قبول السواق', type: 'مورد', status: 'نشط', approval: 'معتمد', phone: '01000000201', is_test: 0 });
  ins('trucks', { code: TR, head_plate: 'TRK-T10', supplier: S, status: 'متاحة', is_test: 0 });
  ins('drivers', { code: DR, name: 'سواق قبول', phone: '01000000210', status: 'نشط', approval: 'معتمد', is_test: 0 });
  ins('offers', { code: 'OF-T10', client: C, from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق', approval: 'معتمد', cargo: 'بضاعة', is_test: 0 });
  ins('operations', { code: OP, offer: 'OF-T10', client: C, supplier: S, truck: TR, driver: DR, status: 'جاري التنفيذ', start_date: '2026-12-25', c_rate: 1000, c_cur: 'جنيه', s_rate: 800, s_cur: 'جنيه', owner_ok: 'نعم', approval: 'معتمد', is_test: 0 });
  const U = Number(ins('users', { username: 't10_drv', name: 'سواق قبول', role: 'driver', salt: 's', hash: 'h', active: 1, must_change: 0, party: DR, phone: '01000000210' }).lastInsertRowid);
  ins('attachments', { entity: 'operations', ref_code: OP, kind: 'صور التحميل', name: 'load.jpg', mime: 'image/jpeg', size: 10, stored: 'x', created_at: new Date().toISOString(), created_by: 'drv' });
  const T = ses(U, 't10');
  // ٢٥ ديسمبر ٢٠٢٦ (أمر main): ممنوع تعليم phone_verified=1 في سكربت تيست — ده تحايل على بوابة أمنية.
  // الحساب بيتوثّق من المسار الحقيقي: السواق يطلب → التشغيل يولّد ويبعت → السواق يأكد الكود.
  const STAFF = Number(ins('users', { username: 't10_ops', name: 'تشغيل توثيق', role: 'operations', salt: 's', hash: 'h', active: 1, must_change: 0 }).lastInsertRowid);
  const TS = ses(STAFF, 't10ops');
  D.bump();

  console.log('== قبل التوثيق: الحساب مقفول بالبوابة ==');
  let r0 = await call('GET', '/api/driver/home', T);
  ok(r0.status === 403 && /تأكد رقم موبايلك/.test(String(r0.body || '')), 'سواق غير موثّق = ٤٠٣ قفل التوثيق', { s: r0.status, b: String(r0.body).slice(0, 120) });

  console.log('== التوثيق من المسار الحقيقي (طلب -> توليد -> إرسال -> تأكيد) ==');
  let rq = await call('POST', '/api/phone-verify/request', T, {});
  ok(rq.status === 200, 'السواق طلب كود التوثيق', { s: rq.status, b: String(rq.body).slice(0, 140) });
  const gen = await call('POST', '/api/phone-verify/generate', TS, { user_id: U });
  const code = (J(gen) || {}).code;
  ok(gen.status === 200 && !!code, 'التشغيل ولّد الكود', { s: gen.status, b: String(gen.body).slice(0, 140) });
  const snt = await call('POST', '/api/phone-verify/sent', TS, { user_id: U });
  ok(snt.status === 200, 'التشغيل سجّل إن الكود اتبعت', { s: snt.status });
  const cf = await call('POST', '/api/phone-verify/confirm', T, { code });
  ok(cf.status === 200, 'السواق أكّد الكود', { s: cf.status, b: String(cf.body).slice(0, 140) });
  const pv = D.db.prepare('SELECT phone_verified FROM users WHERE id=?').get(U);
  ok(pv && Number(pv.phone_verified) === 1, 'الحساب بقى موثّق من المسار — مش بتعليم يدوي', pv);
  const r1 = await call('GET', '/api/driver/home', T);
  ok(r1.status !== 403, 'بعد التوثيق القفل اتفك', { s: r1.status });

  console.log('== قبل القبول: المراحل مقفولة ==');
  let r = await call('POST', '/api/driver/status', T, { to: 'تم التحميل' });
  let j = J(r);
  ok(r.status === 400 && /تقبل الرحلة/.test(String((j && j.error) || '')), 'المرحلة مرفوضة قبل القبول برسالة واضحة', { s: r.status, e: j && j.error });
  const before = D.db.prepare('SELECT driver_ok FROM operations WHERE code=?').get(OP);
  ok(!before || String(before.driver_ok || '') !== 'نعم', 'مفيش قبول مسجل قبل ما السواق يقبل', before && before.driver_ok);

  console.log('== السواق بيقبل من مساره ==');
  r = await call('POST', '/api/driver/ops/' + OP + '/accept', T, { ok: true });
  j = J(r);
  ok(r.status === 200 && j && j.ok === true, 'قبول السواق بيرد ٢٠٠', { s: r.status, j });
  const after = D.db.prepare('SELECT driver_ok, driver_ok_at, driver_ok_by FROM operations WHERE code=?').get(OP);
  ok(after && after.driver_ok === 'نعم', 'القبول اتكتب على النقلة (driver_ok = نعم)', after);
  ok(after && !!after.driver_ok_at && String(after.driver_ok_by || '').indexOf('سواق قبول') >= 0, 'القبول متسجل باسم السواق ووقته', after);
  const aud = Number(D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='op_driver_accept' AND code=?").get(OP).c);
  ok(aud >= 1, 'القبول له سطر في التدقيق', aud);

  console.log('== بعد القبول: الرحلة بتفتح ==');
  r = await call('POST', '/api/driver/status', T, { to: 'تم التحميل' });
  j = J(r);
  ok(!(r.status === 400 && /تقبل الرحلة/.test(String((j && j.error) || ''))), 'مفيش رفض بسبب القبول بعد ما قبل', { s: r.status, e: j && j.error });

  console.log('== الرفض بسبب مكتوب ==');
  ins('operations', { code: 'OP-T10-R', offer: 'OF-T10', client: C, supplier: S, truck: TR, driver: DR, status: 'جاري التنفيذ', start_date: '2026-12-25', c_rate: 1000, c_cur: 'جنيه', owner_ok: 'نعم', approval: 'معتمد', is_test: 0 });
  r = await call('POST', '/api/driver/ops/OP-T10-R/accept', T, { ok: false });
  j = J(r);
  ok(r.status === 400 && /سبب/.test(String((j && j.error) || '')), 'الرفض من غير سبب مرفوض', { s: r.status, e: j && j.error });
  r = await call('POST', '/api/driver/ops/OP-T10-R/accept', T, { ok: false, note: 'العربية مش جاهزة' });
  j = J(r);
  const rej = D.db.prepare('SELECT driver_ok, driver_ok_note, status FROM operations WHERE code=?').get('OP-T10-R');
  ok(r.status === 200 && rej && rej.driver_ok === 'لا' && /مش جاهزة/.test(String(rej.driver_ok_note || '')), 'الرفض بسبب بيتسجل بالسبب', rej);

  console.log(fails ? ('\nFAILED=' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
