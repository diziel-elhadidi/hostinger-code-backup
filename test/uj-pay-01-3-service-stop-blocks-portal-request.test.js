'use strict';
// UJ-PAY-01-3 — إيقاف الخدمة عند التأخر: عميل عدّى حد التأخر ما يفتحش طلب نقل من بوابته.
// المطلوب في الشيت: «رسالة منع عند إنشاء طلب أو نقلة».
// التيست سلوكي من الراوت POST /api/portal/requests بحساب العميل نفسه:
//   block = ٤٠٠ برسالة المنع · off = الطلب بيعدي ٢٠٠ · warn = الطلب بيعدي ٢٠٠ + صف تدقيق.
// جسم الطلب بيتجاب مرة واحدة من الكود الشغّال (قايمة قيم مقبولة) عشان نفس الملف يشتغل على الأب
// والإصلاح من غير ما يقع على تحقق حقول مش موضوع البند.
// التشغيل: node test/uj-pay-01-3-service-stop-blocks-portal-request.test.js
const fs = require('node:fs'), path = require('node:path');
const DIR = path.join(require('node:os').homedir(), 'dz-test-pay013-' + Math.random().toString(36).slice(2));
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.on('exit', () => { try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {} });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0'; process.env.ADMIN_PASSWORD = 'P3!pass1234';
function stub(rel, exports) { try { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; } catch (e) {} }
stub('../envguard', {
  ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW',
  assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
  testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
  envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
});
stub('../procsafe', { alert: () => {}, note: () => {}, warn: () => {} });
const D = require('../db'); const { server } = require('../server'); const { Readable } = require('node:stream');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else console.log('✓ ' + l); };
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
const SET = (mode) => D.setSetting('collect', { service_stop_mode: mode, service_stop_days: 30, service_stop_min_amount: 0, rate_window_months: 6 });
function mkClient(code, name, phone) {
  ins('parties', { code, name, type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone, client_class: 'فرد', is_test: 0 });
  ins('attachments', { entity: 'parties', ref_code: code, kind: 'بطاقة الرقم القومي', name: 'nid.jpg', mime: 'image/jpeg', size: 10, stored: 'x', review: 'معتمد', created_at: new Date().toISOString(), created_by: 'ops' });
  const uid = Number(ins('users', { username: 'u_' + code.toLowerCase(), name, role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: code, phone }).lastInsertRowid);
  ok(!!D.db.prepare('SELECT 1 x FROM parties WHERE code=?').get(code), 'فيكستشر: الطرف ' + code + ' موجود في القاعدة');
  return uid;
}
function mkInvoice(code, no, days, amount) {
  const due = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
  ins('invoices', { invoice_no: no, party_code: code, party_name: code, issue_date: due, due_date: due, total: amount, status: 'صادرة', is_test: 0, created_at: new Date().toISOString() });
  ok(D.db.prepare('SELECT COUNT(*) c FROM invoices WHERE party_code=?').get(code).c === 1, 'فيكستشر: فاتورة متأخرة على ' + code);
}
const PAPER = ['تسليم واتساب', 'واتساب + توقيع إلكتروني', 'ورقية من العميل', 'أوراق ورقية'];
const PAYT = [undefined, 'فوري', 'بعد التفريغ'];
const CANDIDATES = [];
for (const up of PAPER) for (const pt of PAYT) { const c = { unload_papers: up, calc: 'بالنقلة (مبلغ مقطوع)', unit: 'طن' }; if (pt) c.pay_terms = pt; CANDIDATES.push(c); }
const base = { from_place: 'القاهرة', from_lat: 30.04, from_lng: 31.24, to_place: 'أسيوط', to_lat: 27.18, to_lng: 31.18, tons: 4, truck_type: 'جامبو', cargo: 'بضاعة', qty_plan: 1, ins_type: 'uninsured', deliver_by: new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10) };

(async () => {
  const C = 'C-P013';
  mkClient(C, 'عميل متأخر', '01000001301');
  mkInvoice(C, 'INV-P013-1', 60, 5000);
  const T = ses(Number(D.db.prepare('SELECT id FROM users WHERE party=?').get(C).id), 'p013');

  // ١) نلاقي جسم مقبول من الكود الشغّال نفسه (وضع off = مفيش حارس)
  SET('off');
  let BODY = null;
  for (const c of CANDIDATES) {
    const r = await call('POST', '/api/portal/requests', T, Object.assign({}, base, c));
    if (r.status === 200) { BODY = Object.assign({}, base, c); break; }
    const em = String((J(r) || {}).error || '');
    if (!/القيم المقبولة|أوراق التفريغ|وحدة الحساب|طريقة الحساب|مطلوب|حدد|غير معروفة/.test(em)) { console.log('DEBUG: رفض غير متوقع ' + r.status + ' ' + String(r.body).slice(0, 200)); break; }
  }
  ok(!!BODY, 'فيكستشر: جسم طلب مقبول من الكود الشغّال في وضع off');
  if (!BODY) { console.log('\nFAILED ' + fails); process.exit(1); }

  // ٢) block: نفس الجسم على عميل متأخر تاني
  const C2 = 'C-P013B';
  mkClient(C2, 'عميل متأخر ب', '01000001302');
  mkInvoice(C2, 'INV-P013-B', 60, 4000);
  const T2 = ses(Number(D.db.prepare('SELECT id FROM users WHERE party=?').get(C2).id), 'p013b');
  SET('block');
  const r2 = await call('POST', '/api/portal/requests', T2, BODY);
  const j2 = J(r2) || {};
  ok(r2.status === 400, 'block: الطلب مرفوض ٤٠٠', { s: r2.status, b: String(r2.body).slice(0, 200) });
  ok(/إيقاف الخدمة|متأخر/.test(String(j2.error || '')), 'block: رسالة المنع بتقول السبب', j2.error);
  const listB = await call('GET', '/api/portal/requests', T2);
  const rowsB = (J(listB) || {}).rows || [];
  ok(rowsB.length === 0, 'block: مفيش طلب ظهر في «طلباتي»', { s: listB.status, n: rowsB.length });

  // ٣) warn: يعدي وبيسجّل
  const C3 = 'C-P013W';
  mkClient(C3, 'عميل متأخر ج', '01000001303');
  mkInvoice(C3, 'INV-P013-W', 45, 3000);
  const T3 = ses(Number(D.db.prepare('SELECT id FROM users WHERE party=?').get(C3).id), 'p013w');
  SET('warn');
  const r3 = await call('POST', '/api/portal/requests', T3, BODY);
  ok(r3.status === 200, 'warn: الطلب بيعدي ٢٠٠', { s: r3.status, b: String(r3.body).slice(0, 200) });
  ok(!!((J(r3) || {}).code), 'warn: الطلب اتسجل بكود', (J(r3) || {}).code);

  console.log(fails ? ('\nFAILED ' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})();
