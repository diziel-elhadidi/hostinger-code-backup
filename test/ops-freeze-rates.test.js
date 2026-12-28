'use strict';
// test/uj-client-06-create-request-full.test.js — 2026-12-22 · UJ-CLIENT-06
// «إنشاء طلب نقل» من البوابة: من وإلى · البضاعة · الوزن · عدد الشاحنات · التاريخ · وحدة الحساب ·
// التأمين · شروط الدفع · صور · ملاحظات · أماكن محفوظة.
const fs = require('node:fs'); const path = require('node:path');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };
const DIR = require('./_drill').mk('c06full-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0'; process.env.ADMIN_PASSWORD = 'Gr!pass1234';
const Module = require('node:module'); const _o = Module._load;
Module._load = function (r) { if (r === '@simplewebauthn/server') return { verifyRegistrationResponse: () => ({}), verifyAuthenticationResponse: () => ({}), generateRegistrationOptions: () => ({}), generateAuthenticationOptions: () => ({}) }; return _o.apply(this, arguments); };
const D = require('../db'); const { server } = require('../server'); const { Readable } = require('node:stream');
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
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
// OPS-FREEZE-RATES (قرار محمد 257578153 · ٢٦ ديسمبر)
const { prepare } = require('../server');
const TS = require('../tripsplit');
(async () => {
  const now = D.now();
  ins('users', { username: 'elhadidi', name: 'elhadidi', role: 'admin', salt: 's', hash: 'h', active: 1, must_change: 0, email: 'a@x.co', perms: '{}', id: 3 });
  const SU = Number(ins('users', { username: 'sales_fr', name: 'sales_fr', role: 'sales', salt: 's', hash: 'h', active: 1, must_change: 0, email: 's@x.co', perms: '{}' }).lastInsertRowid);
  ins('parties', { code: 'CL-FR', name: 'عميل تجميد', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', created_at: now });
  ins('offers', { code: 'OF-FR', date: '2026-12-20', client: 'CL-FR', from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق', price: 10000, tons: 20, approval: 'معتمد', created_at: now });
  D.bump();
  const admin = { id: 3, username: 'elhadidi', name: 'elhadidi', role: 'admin' };
  const sales = { id: SU, username: 'sales_fr', name: 'sales_fr', role: 'sales' };
  const rowOf = (c) => D.db.prepare('SELECT * FROM op_split WHERE operation=?').get(c) || null;
  const PL = require('../pricelayer');
  const amt = (op, price) => { const r = rowOf(op); const ov = r ? { admin_pct: r.admin_fee_pct, comm_pct: r.diesel_margin_pct, agent_pct: r.agent_commission_pct } : null; const s = PL.splitPrice(price, 'single', null, 0, ov); return { inv: Math.round(s.invoice * 100) / 100, owner: Math.round(s.cost_budget * 100) / 100 }; };
  const mk = (code, price) => { ins('operations', { code, offer: 'OF-FR', from_place_id: 'P1', to_place_id: 'P2', start_date: '2026-12-20', driver: 'D-' + code, truck: 'T-' + code, status: 'جاري التنفيذ', tons: 20, calc: 'بالنقلة (مبلغ مقطوع)', c_rate: price, created_at: now }); D.bump(); return code; };
  const upd = (code, body, user) => { const ex = D.db.prepare('SELECT * FROM operations WHERE code=?').get(code); const r = prepare('operations', body, user, ex); if (Object.keys(r.out || {}).length) D.update('operations', code, r.out, user.username); if (r.after) r.after(code); return r; };
  const thr = (fn) => { try { return { r: fn() }; } catch (e) { return { e }; } };

  // ١) النسب بتتجمّد على نقلة بسعر
  const op1 = mk('OP-FR-1', 10000);
  TS.freezeRates(op1, { by: 'elhadidi' });
  const s1 = rowOf(op1);
  ok(!!s1, '١) صف النسب اتكتب للنقلة اللي ليها سعر', JSON.stringify(s1 && { a: s1.admin_fee_pct, c: s1.diesel_margin_pct, g: s1.agent_commission_pct }));

  // ٢) تغيير السعر قبل أي دفعة ⇒ النسب زي ما هي والمبالغ بالسعر الجديد
  D.db.prepare("UPDATE offers SET price=10500 WHERE code='OF-FR'").run(); D.bump();
  const before2 = JSON.stringify(rowOf(op1));
  const x2 = thr(() => upd(op1, { c_rate: 10500, price_override: 'تعديل سعر قبل الدفع' }, admin));
  ok(!x2.e, '٢) الأدمن عدّل السعر قبل الدفع', x2.e && x2.e.message);
  ok(JSON.stringify(rowOf(op1)) === before2, '٢) النسب المتجمّدة ماتغيّرتش', JSON.stringify(rowOf(op1)));
  const a2 = amt(op1, 10500);
  ok(a2.inv === 10815 && a2.owner === 8400, '٢) المبالغ بالسعر الجديد والنسب القديمة (١٠٬٨١٥ / ٨٬٤٠٠ = ٠٫٩٣ − تأمين ١٣٪ — محمد ٢٨ ديسمبر ٩:١٠م)', JSON.stringify(a2));

  // ٣) غير الأدمن/المحاسب قبل الدفع ⇒ مرفوض
  const x3 = thr(() => upd(op1, { c_rate: 13000, price_override: 'محاولة سيلز' }, sales));
  ok(!!x3.e && Number(x3.e.status) === 403, '٣) السيلز مايعدّلش السعر قبل الدفع (٤٠٣)', x3.e && x3.e.status);

  // ٤) عربون ⇒ غير المصرّح له مرفوض
  ins('deposit_receipts', { code: 'DR-FR-1', ledger_code: 'LG-FR-1', party: 'CL-FR', operation: op1, currency: 'EGP', amount: 1000, received_at: now, status: 'مسدد', created_at: now }); D.bump();
  const x4 = thr(() => upd(op1, { c_rate: 14000, price_override: 'بعد الدفع' }, sales));
  ok(!!x4.e && Number(x4.e.status) === 403, '٤) بعد عربون: غير المصرّح له مرفوض (٤٠٣)', x4.e && x4.e.status);

  // ٥) المصرّح له (٣) + سبب ⇒ مسموح + op_locked_edit
  D.db.prepare("UPDATE offers SET price=11000 WHERE code='OF-FR'").run(); D.bump();
  const x5 = thr(() => upd(op1, { c_rate: 11000, price_override: 'تصحيح بعد القبض' }, admin));
  ok(!x5.e, '٥) المصرّح له عدّل بعد الدفع بسبب', x5.e && x5.e.message);
  const a5 = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='op_locked_edit' AND code=?").get(op1);
  ok(Number(a5.c) > 0, '٥) سطر op_locked_edit اتسجل', a5.c);

  // ٦) بوليصة
  const op6 = mk('OP-FR-6', 10000);
  ins('bol_payments', { operation: op6, amount: 500, cur: 'EGP', paid_at: now, status: 'مدفوعة', created_by: 'admin', created_at: now }); D.bump();
  const x6 = thr(() => upd(op6, { c_rate: 9500, price_override: 'بعد بوليصة' }, sales));
  ok(!!x6.e && Number(x6.e.status) === 403, '٦) دفعة بوليصة بتقفل النقلة (٤٠٣)', x6.e && x6.e.status);

  // ٧) فاتورة النقلة
  const op7 = mk('OP-FR-7', 10000);
  ins('invoices', { invoice_no: 'INV-FR-1', op_code: op7, party_code: 'CL-FR', issue_date: '2026-12-20', due_date: '2027-01-20', subtotal: 5000, total: 5000, status: 'صادرة', currency: 'جنيه', created_at: now });
  ins('invoice_payments', { invoice_no: 'INV-FR-1', at: now, amount: 5000, currency: 'جنيه', method: 'كاش', received_by: 'admin' }); D.bump();
  const x7 = thr(() => upd(op7, { c_rate: 9800, price_override: 'بعد فاتورة' }, sales));
  ok(!!x7.e && Number(x7.e.status) === 403, '٧) دفعة فاتورة النقلة بتقفل (٤٠٣)', x7.e && x7.e.status);

  // ٨) نقلة بلا سعر ⇒ اتسعّرت بعدين ⇒ الصف بيتكتب
  const op8 = mk('OP-FR-8', null);
  ok(rowOf(op8) === null, '٨) نقلة بلا سعر مالهاش صف', rowOf(op8));
  D.db.prepare("UPDATE offers SET price=9000 WHERE code='OF-FR'").run(); D.bump();
  const x8 = thr(() => upd(op8, { c_rate: 9000, price_override: 'تسعير لاحق' }, admin));
  ok(!x8.e && !!rowOf(op8), '٨) بعد التسعير الصف اتكتب', { err: x8.e && x8.e.message, row: rowOf(op8) });
  console.log(fails ? ('\nFAILED=' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
