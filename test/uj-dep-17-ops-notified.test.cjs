'use strict';
// UJ-DEP-17 — لما العميل يختار عرض، التشغيل (operations) لازم يوصله إشعار «العميل اختار عرض».
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { EventEmitter } = require('node:events');
const DIR = path.join(os.homedir(), '.dz-dep17');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
process.env.ADMIN_PASSWORD = 'Dp!pass1234'; process.env.FEATURE_2FA = '0'; process.env.DIZIEL_BREAKGLASS = '1';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
function stub(rel, ex) { try { const r = require.resolve(rel); require.cache[r] = { id: r, filename: r, loaded: true, exports: ex }; } catch (e) { } }
stub('../envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });

const D = require('../db');
const T = { pass: 0, fail: [] };
const ok = (n, c, x) => { if (c) { T.pass++; console.log('✓ ' + n); } else { T.fail.push(n); console.log('✗ ' + n + (x !== undefined ? ' :: ' + String(x).slice(0, 160) : '')); } };
const cols = (t) => { try { return new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map(r => r.name)); } catch (e) { return new Set(); } };
function ins(t, o) { const h = cols(t); const k = Object.keys(o).filter(x => h.has(x)); if (!k.length || !h.size) return null; return D.db.prepare(`INSERT INTO "${t}" (${k.map(x => `"${x}"`).join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }
function user(n, role, party, opts) { const h = D.hashPw('pw-' + n); return ins('users', Object.assign({ username: n, name: n, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: n + '@example.com', phone: '0100' + n.length, party: party || null }, opts || {})); }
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
    const res = { status: 0, headers: {}, body: '', setHeader(k, v) { this.headers[k] = v; }, getHeader(k) { return this.headers[k]; }, writeHead(s, h) { this.status = s; if (h) Object.assign(this.headers, h); }, end(b) { this.body = String(b || ''); let j = null; try { j = JSON.parse(this.body); } catch (e) { } fin({ status: this.status, json: j, body: this.body }); } };
    server.emit('request', req, res);
    setTimeout(() => { if (opt.body !== undefined) req.emit('data', Buffer.from(JSON.stringify(opt.body))); req.emit('end'); }, 25);
    setTimeout(() => fin({ status: 0, json: null, body: '', timeout: true }), 8000);
  });
}

(async () => {
  const CL = 'CD-DP17', SP = 'SP-DP17', OF = 'OF-DP17', Q = 'SQ-DP17';
  ins('parties', { code: CL, name: 'عميل تجربة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000717', is_test: 0 });
  ins('parties', { code: SP, name: 'مورد تجربة', type: 'مورد', status: 'نشط', approval: 'معتمد', phone: '01000000718', is_test: 0 });
  ins('offers', { code: OF, client: CL, client_name: 'عميل تجربة', status: 'جديد', market: 'نعم', approval: 'معتمد', date: '2026-12-22', from_place: 'القاهرة', to_place: 'أسيوط', tons: 10, trucks_needed: 1, quote_commission: 0, is_test: 0 });
  ins('supplier_quotes', { code: Q, offer: OF, supplier: SP, price: 1000, basis: 'للنقلة', status: 'تم الرد', trucks: 1, take: 1 });
  const uOwn = user('own_dp17', 'portal', CL, { perms: JSON.stringify({ owner: true, offers: true }) });
  const uOps = user('ops_dp17', 'operations');
  const before = D.db.prepare('SELECT COUNT(*) c FROM notifications WHERE user_id=?').get(uOps).c;

  const r = await call('POST', '/api/portal/requests/' + OF + '/offers/' + Q, { cookie: 'csid=' + sess(uOwn), body: { ok: true, price: 1000 } });
  const msg = String((r.json && (r.json.error || r.json.message)) || r.body || '');
  console.log('  [رد]', r.status, msg.slice(0, 140));
  // ٢٨ ديسمبر ٢٠٢٦ (قرار main ٤:٠٦م): القبول يترفض لو السعر مش معتمد (UJ-DEP-17)، **والإشعار للتشغيل
  // بيطلع على المحاولة المرفوضة** عشان يعتمد السعر — التعديل ده بيحفظ الإشعار مش بيلغيه.
  ok('اختيار العميل اترفض (400) — سعر مش معتمد', r.status === 400, r.status + ' · ' + msg);

  const rows = D.db.prepare('SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 5').all(uOps);
  const after = D.db.prepare('SELECT COUNT(*) c FROM notifications WHERE user_id=?').get(uOps).c;
  ok('التشغيل استلم إشعار جديد', after > before, before + ' → ' + after);
  ok('عنوان الإشعار «العميل اختار عرض»', rows.some(x => String(x.title || '').indexOf('العميل اختار عرض') >= 0), JSON.stringify(rows.map(x => x.title)).slice(0, 160));

  console.log(T.fail.length ? '\nFAILED (' + T.fail.length + ')' : '\nكل الفحوص نجحت');
  process.exit(T.fail.length ? 1 : 0);
})();
