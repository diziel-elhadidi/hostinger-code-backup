// ٢٢ ديسمبر ٢٠٢٦ — التيست اتبدل من فحص نص الكود إلى فحص السلوك بأمر من main:
// النسخة القديمة كانت بتعدّي لو الجملة موجودة في المصدر حتى لو الشاشة مش شغالة.
'use strict';
// test/uj-client-05-pending-request-deliver-by.test.js — 2026-12-22 · UJ-CLIENT-05
// الحكم من السلوك مش من نص الكود: طلب النقل من بوابة العميل.
//   حساب «بانتظار الموافقة» + body كامل  → 200
//   حساب «بانتظار الموافقة» + body ناقص → 400 (شرط بيانات، مش حاجز اعتماد)
//   حساب «معتمد» + نفس الحالتين          → نفس النتيجة
//   + آخر ميعاد التسليم (deliver_by) بيتحفظ على الطلب
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { EventEmitter } = require('node:events');
const DIR = path.join(os.homedir(), '.dz-ujc05');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
process.env.ADMIN_PASSWORD = 'Uc!pass1234'; process.env.FEATURE_2FA = '0'; process.env.DIZIEL_BREAKGLASS = '1';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
function stub(rel, ex) { try { const r = require.resolve(rel); require.cache[r] = { id: r, filename: r, loaded: true, exports: ex }; } catch (e) { } }
stub('../envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true });

const D = require('../db');
const T = { pass: 0, fail: [] };
const ok = (n, c, x) => { if (c) { T.pass++; console.log('✓ ' + n); } else { T.fail.push(n); console.log('✗ ' + n + (x !== undefined ? ' :: ' + String(x).slice(0, 200) : '')); } };
const cols = (t) => { try { return new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map(r => r.name)); } catch (e) { return new Set(); } };
function ins(t, o) { const h = cols(t); const k = Object.keys(o).filter(x => h.has(x)); if (!k.length || !h.size) return null; return D.db.prepare(`INSERT INTO "${t}" (${k.map(x => `"${x}"`).join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])); }
function user(n, role, party, opts) { const h = D.hashPw('pw-' + n); return ins('users', Object.assign({ username: n, name: n, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: n + '@t.test', party: party }, opts || {})) && D.db.prepare('SELECT id FROM users WHERE username=?').get(n).id; }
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
    const res = { status: 0, headers: {}, body: '', setHeader(k, v) { this.headers[k] = v; }, getHeader(k) { return this.headers[k]; }, writeHead(s, h) { this.status = s; if (h) Object.assign(this.headers, h); return this; }, end(ch) { if (ch) this.body += ch; fin({ status: this.status, body: this.body, json: (() => { try { return JSON.parse(this.body); } catch (e) { return null; } })() }); } };
    server.emit('request', req, res);
    setTimeout(() => { if (opt.body !== undefined) req.emit('data', Buffer.from(JSON.stringify(opt.body))); req.emit('end'); }, 25);
    setTimeout(() => fin({ status: 0, json: null, body: '', timeout: true }), 8000);
  });
}

const FULL = { from_place: 'القاهرة', to_place: 'الإسكندرية', tons: 20, truck_type: 'تريلا', cargo: 'حديد', deliver_by: '2026-12-30', from_lat: 30.04, from_lng: 31.24, to_lat: 31.20, to_lng: 29.92, calc: 'بالوزن (طن)', ins_type: 'uninsured', pay_terms: 'فوري', need_waybill: 'لا', unit: 'طن', unload_papers: 'تسليم واتساب' };

(async () => {
  const P_PEND = 'CD-UJ05P', P_OK = 'CD-UJ05A';
  ins('parties', { code: P_PEND, name: 'عميل بانتظار الموافقة', type: 'عميل مباشر', status: 'نشط', approval: 'بانتظار الموافقة', phone: '01000000501', is_test: 0 });
  ins('parties', { code: P_OK, name: 'عميل معتمد', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000502', is_test: 0 });
  const perms = JSON.stringify({ owner: true, request: true });
  const uPend = user('ujc05_pend', 'portal', P_PEND, { perms });
  const uOk = user('ujc05_ok', 'portal', P_OK, { perms });
  const ckPend = 'csid=' + sess(uPend), ckOk = 'csid=' + sess(uOk);

  for (const [label, ck, code] of [['بانتظار الموافقة', ckPend, P_PEND], ['معتمد', ckOk, P_OK]]) {
    const r1 = await call('POST', '/api/portal/requests', { cookie: ck, body: FULL });
    console.log('  [' + label + ' · body كامل] ' + r1.status + ' ' + String(r1.json && (r1.json.error || r1.json.code) || r1.body).slice(0, 120));
    ok(label + ': body كامل → 200', r1.status === 200, r1.status);

    const row = D.db.prepare("SELECT * FROM offers WHERE client=? ORDER BY id DESC LIMIT 1").get(code);
    ok(label + ': الطلب اتسجل فعلًا', !!row, row ? row.code : 'مفيش صف');
    if (row) ok(label + ': آخر ميعاد التسليم محفوظ على الطلب', String(row.deliver_by || '') === '2026-12-30', row.deliver_by);

    const noTruck = Object.assign({}, FULL); delete noTruck.truck_type;
    const r2 = await call('POST', '/api/portal/requests', { cookie: ck, body: noTruck });
    console.log('  [' + label + ' · body ناقص] ' + r2.status + ' ' + String(r2.json && r2.json.error || r2.body).slice(0, 120));
    ok(label + ': body ناقص (من غير truck_type) → 400', r2.status === 400, r2.status);
    ok(label + ': رفض الحقل مش رفض الحالة', /نوع النقل/.test(String((r2.json && r2.json.error) || '')), String((r2.json && r2.json.error) || '').slice(0, 80));
  }

  const pend = D.db.prepare("SELECT COUNT(*) c FROM offers WHERE client=?").get(P_PEND).c;
  const appr = D.db.prepare("SELECT COUNT(*) c FROM offers WHERE client=?").get(P_OK).c;
  ok('الحالتين سجّلوا نفس العدد من الطلبات', pend === appr && pend === 1, pend + ' / ' + appr);

  console.log('\n' + T.pass + ' ✓ / ' + T.fail.length + ' ✗');
  process.exit(T.fail.length ? 1 : 0);
})();
