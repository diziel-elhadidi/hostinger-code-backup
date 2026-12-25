'use strict';
// test/uj-client-08-sharp.test.js — UJ-CLIENT-08 (دليل أحدّ)
// البند: العمولة متضمّنة في نولون العميل — البنود الظاهرة لازم تجمع للإجمالي، ومفيش سطر «عمولة»،
// وسطر «فرق التحويلة» لازم يبان لأنه جوّه client_price.
// الأب: a3a9ef5^ (النولون = c_rate بس، ومفيش سطر فرق تحويلة → فجوة = عمولة + فرق) · البناء: a3a9ef5.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-client08-'));
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0'; process.env.ADMIN_PASSWORD = 'Gr!pass1234';
const Module = require('node:module');
const _origLoad = Module._load;
Module._load = function (request) {
  if (request === '@simplewebauthn/server') return { verifyRegistrationResponse: () => ({}), verifyAuthenticationResponse: () => ({}), generateRegistrationOptions: () => ({}), generateAuthenticationOptions: () => ({}) };
  return _origLoad.apply(this, arguments);
};
const D = require('../db');
const { server } = require('../server');
const { Readable } = require('node:stream');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])); };
const ses = (uid, who) => { const tok = 'tok-' + who + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() }); return tok; };
const call = (method, url, tok) => new Promise((resolve) => {
  const req = Readable.from([Buffer.alloc(0)]); req.method = method; req.url = url;
  req.headers = { host: '127.0.0.1', 'x-requested-with': 'app', cookie: 'sid=' + tok, 'content-length': '0' };
  req.socket = { remoteAddress: '127.0.0.1' };
  const chunks = []; let status = 0;
  const res = { statusCode: 200, setHeader: () => {}, getHeader: () => undefined, removeHeader: () => {}, writeHead: (s) => { status = s; }, write: (c) => { if (c) chunks.push(Buffer.from(c)); return true; }, end: (c) => { if (c) chunks.push(Buffer.from(c)); resolve({ status: status || res.statusCode, body: Buffer.concat(chunks).toString('utf8') }); }, on: () => {}, once: () => {}, emit: () => {} };
  try { server.emit('request', req, res); } catch (e) { resolve({ status: 0, body: 'THROW ' + e.message }); }
});
const J = (r) => { try { return JSON.parse(r.body); } catch (e) { return null; } };

(async () => {
  const P = 'C-SHP';
  ins('parties', { code: P, name: 'عميل بنود', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000077', email: 'shp@x.co', is_test: 0 });
  const U = Number(ins('users', { username: 'shp_u', name: 'عميل بنود', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: P, email: 'shp@x.co', perms: JSON.stringify({ accounts: true, map: true }) }).lastInsertRowid);
  const T = ses(U, 'shp');
  ins('offers', { code: 'OF-SHP', client: P, status: 'تم الاتفاق', approval: 'معتمد', is_test: 0 });
  ins('operations', { code: 'OP-SHP', offer: 'OF-SHP', status: 'جاري التنفيذ', approval: 'معتمد', is_test: 0, c_cur: 'EGP', c_rate: 1000, c_overnight: 100, c_det: 50, c_road: 25, c_div: 200, commission_pct: 10, det_on: 'نعم', det_days: 1 });
  D.bump();

  const K = require('../compute'); const cc = K.computeAll();
  const op = cc.maps.ops.get('OP-SHP') || {};
  const r = await call('GET', '/api/portal/shipment/OP-SHP', T); const j = J(r);
  ok(r.status === 200 && j && Array.isArray(j.breakdown), 'تفاصيل حساب العميل راجعة', r.status + ' ' + String(r.body).slice(0, 90));
  const bd = (j && j.breakdown) || [];
  const total = (bd.find((x) => x.l === 'الإجمالي') || {}).v;
  const lines = bd.filter((x) => x.k !== 'sum' && x.k !== 'num' && x.l !== 'الإجمالي').reduce((a, x) => a + (Number(x.v) || 0), 0);
  ok(!bd.some((x) => String(x.l).indexOf('عمولة') >= 0), 'مفيش سطر «عمولة» في عرض العميل', bd.map((x) => x.l));
  ok(Math.abs(Number(total) - Number(op.client_price)) < 0.01, 'الإجمالي = client_price', { total, cp: op.client_price });
  ok(Math.abs(lines - Number(total)) < 0.02, 'مجموع البنود الظاهرة = الإجمالي (مفيش فجوة عمولة)', { lines, total, gap: +(Number(total) - lines).toFixed(2) });
  ok(bd.some((x) => String(x.l).indexOf('فرق التحويلة') >= 0), 'سطر «فرق التحويلة» ظاهر (جوّه client_price)', bd.map((x) => x.l));

  console.log('\nUJ-CLIENT-08: ' + pass + ' passed, ' + fail + ' failed');
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
  process.exit(fail ? 1 : 0);
})();
