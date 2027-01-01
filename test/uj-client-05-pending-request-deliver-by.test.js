// ٢٢ ديسمبر ٢٠٢٦ — التيست اتبدل من فحص نص الكود إلى فحص السلوك بأمر من main:
// النسخة القديمة كانت بتعدّي لو الجملة موجودة في المصدر حتى لو الشاشة مش شغالة.
'use strict';
const _DELIVER_BY = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10); // آخر ميعاد تسليم محسوب من تاريخ النهارده — مفيش تاريخ مكتوب بإيد
// test/uj-client-05-pending-request-deliver-by.test.js — 2026-12-22 · UJ-CLIENT-05
// الحكم من السلوك مش من نص الكود: طلب النقل من بوابة العميل.
// ٢٢ ديسمبر ٢٠٢٦ (أمر main، قاعدة ١٠٤): التوقع القديم «حساب بانتظار الموافقة + body كامل → ٢٠٠»
// اتبدل. السبب: SIGNUP-PENDING-GUARD (634f288c) بقفل حساب البوابة المعلّق عند الدخول — والحساب
// المعلّق معندوش طرف (party = null) فمش قادر يعمل طلب أصلًا. المسألة مش صلاحية، المسألة إنه لسه مش عميل.
// فالبند بقى: المعلّق → مرفوض، والمعتمد → ٢٠٠ وdeliver_by بيتحفظ.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { EventEmitter } = require('node:events');
// ٢٢ ديسمبر ٢٠٢٦ (أمر main): مجلد التيست في tmpdir مش الـhome — الكتابة في الـhome بتاكل من كوتة السيرفر
const DIR = path.join(os.tmpdir(), 'dz-ujc05-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
process.env.ADMIN_PASSWORD = 'Uc!pass1234'; process.env.FEATURE_2FA = '0'; process.env.DIZIEL_BREAKGLASS = '1';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
function stub(rel, ex) { try { const r = require.resolve(rel); require.cache[r] = { id: r, filename: r, loaded: true, exports: ex }; } catch (e) { } }
stub('../envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });

const D = require('../db');
const T = { pass: 0, fail: [] };
const ok = (n, c, x) => { if (c) { T.pass++; console.log('✓ ' + n); } else { T.fail.push(n); console.log('✗ ' + n + (x !== undefined ? ' :: ' + String(x).slice(0, 200) : '')); } };
const cols = (t) => { try { return new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map(r => r.name)); } catch (e) { return new Set(); } };
function ins(t, o) { const h = cols(t); const k = Object.keys(o).filter(x => h.has(x)); if (!k.length || !h.size) return null; return D.db.prepare(`INSERT INTO "${t}" (${k.map(x => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])); }
function user(n, role, party, opts) { const h = D.hashPw('pw-' + n); return ins('users', Object.assign({ username: n, name: n, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0 }, { party }, opts || {})).lastInsertRowid; }
function sess(uid) { const t = 'tok-' + uid + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: t, user_id: uid, expires: Date.now() + 86400000 }); return t; }
const { server } = require('../server');
function call(method, url, opt) {
  opt = opt || {};
  return new Promise((resolve) => {
    const req = new EventEmitter(); req.method = method; req.url = url;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app' }, opt.headers || {});
    if (opt.cookie) req.headers.cookie = opt.cookie;
    req.socket = { remoteAddress: '9.9.9.9' }; req.destroy = () => { };
    let done = false; const fin = (v) => { if (!done) { done = true; resolve(v); } };
    const res = { status: 0, headers: {}, body: '', setHeader(k, v) { this.headers[k] = v; }, getHeader(k) { return this.headers[k]; }, writeHead(s, h) { this.status = s; if (h) Object.assign(this.headers, h); }, end(b) { this.body = b ? String(b) : ''; let j = null; try { j = JSON.parse(this.body); } catch (e) { } fin({ status: this.status, json: j, body: this.body }); } };
    server.emit('request', req, res);
    setTimeout(() => { if (opt.body !== undefined) req.emit('data', Buffer.from(JSON.stringify(opt.body))); req.emit('end'); }, 25);
    setTimeout(() => fin({ status: 0, json: null, body: '', timeout: true }), 40000);
  });
}

const FULL = { from_place: 'القاهرة', to_place: 'الإسكندرية', tons: 20, truck_type: 'تريلا', cargo: 'حديد', deliver_by: _DELIVER_BY, from_lat: 30.04, from_lng: 31.24, to_lat: 31.20, to_lng: 29.92, calc: 'بالوزن (طن)', ins_type: 'uninsured', pay_terms: 'فوري', need_waybill: 'لا', unit: 'طن', unload_papers: 'تسليم واتساب', // ٢٨ ديسمبر ٢٠٢٦ (UJ-ORDER-11): القيمة المعلنة للبضاعة بقت إجبارية على كل طلب — كانت ناقصة فالطلب بيرجع ٤٠٠ قبل ما يقيس آخر ميعاد التسليم.
  cargo_value: 500000 };

(async () => {
  const P_PEND = 'CD-UJ05P', P_OK = 'CD-UJ05A';
  ins('parties', { client_class: 'فرد', national_id: '29001011234540', code: P_PEND, name: 'عميل بانتظار الموافقة', type: 'عميل مباشر', status: 'نشط', approval: 'بانتظار الموافقة', phone: '01000000501', is_test: 0 });
  D.db.prepare("UPDATE parties SET client_class='فرد' WHERE code=?").run(P_PEND);
  ins('attachments', { entity: 'parties', ref_code: P_PEND, kind: 'بطاقة الرقم القومي', name: 'id.pdf', mime: 'application/pdf', size: 1, stored: 'test/id.pdf', review: 'معتمد', created_at: '2026-12-20', created_by: 'ops' });
  ins('parties', { client_class: 'فرد', national_id: '29001011234541', code: P_OK, name: 'عميل معتمد', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000502', is_test: 0 });
  ins('attachments', { entity: 'parties', ref_code: P_OK, kind: 'بطاقة الرقم القومي', name: 'id.pdf', mime: 'application/pdf', size: 1, stored: 'test/id.pdf', review: 'معتمد', created_at: '2026-12-20', created_by: 'ops' });
  const perms = JSON.stringify({ owner: true, request: true });
  const uPend = user('ujc05_pend', 'portal', P_PEND, { perms });
  const uOk = user('ujc05_ok', 'portal', P_OK, { perms });
  const ckPend = 'csid=' + sess(uPend), ckOk = 'csid=' + sess(uOk);

  // ٢٢ ديسمبر ٢٠٢٦ (أمر main): تعليق حساب البوابة الموقوف/المعلّق بيتقاس في
  // test/uj-client-05-pending-party-request.test.js (401 + account_stopped) — مش هنا.
  // التيست ده بيقيس آخر ميعاد التسليم (deliver_by) والتحقق من الحقول على حساب معتمد.
  const label = 'معتمد', ck = ckOk, code = P_OK;
  const r1 = await call('POST', '/api/portal/requests', { cookie: ck, body: FULL });
  console.log('  [' + label + ' · body كامل] ' + r1.status + ' ' + String((r1.json && (r1.json.error || r1.json.code)) || r1.body).slice(0, 120));
  ok(label + ': body كامل → 200', r1.status === 200, r1.status);

  const row = D.db.prepare('SELECT * FROM offers WHERE client=? ORDER BY id DESC LIMIT 1').get(code);
  ok(label + ': الطلب اتسجل فعلًا', !!row, row ? row.code : 'مفيش صف');
  if (row) ok(label + ': آخر ميعاد التسليم محفوظ على الطلب', String(row.deliver_by || '') === _DELIVER_BY, row.deliver_by);

  const noTruck = Object.assign({}, FULL); delete noTruck.truck_type;
  const r2 = await call('POST', '/api/portal/requests', { cookie: ck, body: noTruck });
  console.log('  [' + label + ' · body ناقص] ' + r2.status + ' ' + String((r2.json && r2.json.error) || r2.body).slice(0, 120));
  ok(label + ': body ناقص (من غير truck_type) → 400', r2.status === 400, r2.status);
  ok(label + ': رفض الحقل مش رفض الحالة', /نوع النقل/.test(String((r2.json && r2.json.error) || '')), String((r2.json && r2.json.error) || '').slice(0, 80));

  console.log('\n' + T.pass + ' ✓ / ' + T.fail.length + ' ✗');
  process.exit(T.fail.length ? 1 : 0);
})();
