'use strict';
// UJ-EXP-01-5 — إقرار العميل بدفع العهدة: شاشة في تطبيق العميل «أقرّ بدفع العهدة».
// التيست سلوكي من الراوت POST /api/portal/ops/<op>/custody-ack بحساب العميل صاحب النقلة:
//   قبل الإقرار: شرط «إقرار العميل بدفع العهدة» في بوابة التحرك مقفول (custodyflow.gate).
//   بعد الإقرار: الشرط بيتحقق، والإقرار متسجل في custody_acks باسم حساب العميل.
//   التكرار: ٤٠٩ (مش بيكتب فوق الموقّع).
// التشغيل: node test/uj-exp-01-5-client-custody-payment-ack.test.js
const fs = require('node:fs'), path = require('node:path');
const DIR = path.join(require('node:os').homedir(), 'dz-test-exp015-' + Math.random().toString(36).slice(2));
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.on('exit', () => { try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {} });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0'; process.env.ADMIN_PASSWORD = 'E5!pass1234';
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
const today = () => { try { return require('../compute').todayISO(); } catch (e) { return new Date().toISOString().slice(0, 10); } };

(async () => {
  let CF = null; try { CF = require('../custodyflow'); } catch (e) { CF = null; }
  const C = 'C-E015', S = 'S-E015', TR = 'TR-E015', DR = 'D-E015', OF = 'OF-E015', OP = 'OP-E015';
  const iso = new Date().toISOString();
  ins('parties', { code: C, name: 'عميل عهدة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000001501', client_class: 'فرد', is_test: 0 });
  ins('parties', { code: S, name: 'مورد عهدة', type: 'مورد', status: 'نشط', approval: 'معتمد', phone: '01000001502', is_test: 0 });
  ins('trucks', { code: TR, head_plate: 'E015-1', supplier: S, status: 'متاحة', is_test: 0 });
  ins('drivers', { code: DR, name: 'سواق عهدة', phone: '01000001503', status: 'نشط', approval: 'معتمد', is_test: 0 });
  ins('offers', { code: OF, client: C, from_place: 'القاهرة', to_place: 'الإسكندرية', status: 'تم الاتفاق', approval: 'معتمد', date: today(), tons: 20, qty_plan: 20, cargo: 'بضاعة', is_test: 0 });
  ins('operations', { code: OP, offer: OF, client: C, supplier: S, truck: TR, driver: DR, status: 'جاري التنفيذ', start_date: today(), c_rate: 1000, s_rate: 800, c_cur: 'جنيه', s_cur: 'جنيه', owner_ok: 'نعم', driver_ok: 'نعم', approval: 'معتمد', has_custody: 'نعم', load_arrived_at: iso, is_test: 0 });
  ins('custody', { date: today(), operation: OP, side: 'العميل والمورد', amount: 5000, method: 'نقدي', received_by: 'سواق عهدة', state: 'سارية', custody_place: 'مخزن القاهرة', custody_at: iso, created_at: iso, by_user: 'ops' });
  const U = Number(ins('users', { username: 'u_e015_client', name: 'عميل عهدة', role: 'portal', salt: 's', hash: 'h', active: 1, must_change: 0, party: C, phone: '01000001501' }).lastInsertRowid);
  const T = ses(U, 'e015');
  ok(!!D.db.prepare('SELECT 1 x FROM operations WHERE code=?').get(OP), 'فيكستشر: النقلة موجودة في القاعدة');
  ok(Number(D.db.prepare('SELECT COUNT(*) c FROM custody WHERE operation=?').get(OP).c) === 1, 'فيكستشر: سجل العهدة موجود');

  const cond = () => (CF ? ((CF.gate(OP).conditions || []).find((x) => x.key === 'client_ack') || {}) : { ok: false, missing_module: 'custodyflow' });
  console.log('== قبل الإقرار ==');
  ok(cond().ok === false, 'شرط إقرار العميل مقفول قبل الإقرار', cond());

  console.log('== العميل بيقر من بوابته ==');
  const r = await call('POST', '/api/portal/ops/' + OP + '/custody-ack', T, { note: 'دفعت العهدة كاش' });
  ok(r.status === 200, 'الإقرار بيرد ٢٠٠', { s: r.status, b: String(r.body).slice(0, 240) });
  ok(cond().ok === true, 'شرط إقرار العميل بقى متحقق في البوابة', cond());
  const rows = D.db.prepare("SELECT * FROM custody_acks WHERE operation=? AND party='client' AND void=0").all(OP);
  ok(rows.length === 1, 'الإقرار متسجل في custody_acks للعميل', rows.length);
  ok(rows.length === 1 && String(rows[0].by_user || '') === 'u_e015_client', 'الإقرار متسجل باسم حساب العميل', rows[0] && rows[0].by_user);

  console.log('== التكرار ==');
  const r2 = await call('POST', '/api/portal/ops/' + OP + '/custody-ack', T, { note: 'تاني' });
  ok(Number(D.db.prepare("SELECT COUNT(*) c FROM custody_acks WHERE operation=? AND party='client' AND void=0").get(OP).c) === 1, 'إقرار تاني مايعملش سجلين ساريين (القديم بيتلغي مش بيتكرر)', { s: r2.status });

  console.log(fails ? ('\nFAILED ' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})();
