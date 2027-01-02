'use strict';
// ============================================================================
// NEW-OPS-STAFF-SEES-ZERO-TRUCKS — مدير التشغيل بيشوف الأسطول، والموظف بلا ربط
// ----------------------------------------------------------------------------
// السبب: roles.js:84 كان بيعطّل ops_mgr، وscope.js:15 بيحوّله لـoperations+lead،
// فـ`lead` مستحيل يتحقق ⇒ كل حساب أوبريشن بيتحاسب كموظف غير مسؤول، وعلى برود
// (كل العربيات عليها ops_emp) بيشوف صفر.
// قرار main: فعّل ops_mgr لوحده · سيب sales_mgr/acc_mgr/fleet_mgr معطّلين ·
// مفيش توسيع تلقائي لموظف بلا ربط employee.
//   node test/OPS-MGR-SEES-FLEET.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-opsmgr-'));
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0'; process.env.ADMIN_PASSWORD = 'Gr!pass1234';
const Module = require('node:module'); const _o = Module._load;
Module._load = function (r) { if (r === '@simplewebauthn/server') return { verifyRegistrationResponse: () => ({}), verifyAuthenticationResponse: () => ({}), generateRegistrationOptions: () => ({}), generateAuthenticationOptions: () => ({}) }; return _o.apply(this, arguments); };
const D = require('../db'); const { server } = require('../server'); const { Readable } = require('node:stream');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => { const h = cols(t); const k = Object.keys(o).filter((x) => h.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])); };
const call = (m, u, tok) => new Promise((res) => { const req = Readable.from([Buffer.alloc(0)]); req.socket = { remoteAddress: '127.0.0.1' }; req.connection = req.socket; req.method = m; req.url = u; req.headers = { host: '127.0.0.1', 'x-requested-with': 'app', cookie: 'sid=' + tok, 'content-length': '0' }; let st = 200; const ch = []; const r = { statusCode: 200, setHeader: () => {}, getHeader: () => undefined, removeHeader: () => {}, writeHead: (s) => { st = s; }, write: (c) => { if (c) ch.push(Buffer.from(c)); return true; }, end: (c) => { if (c) ch.push(Buffer.from(c)); res({ status: st, body: Buffer.concat(ch).toString() }); }, on: () => {}, once: () => {}, emit: () => {} }; try { server.emit('request', req, r); } catch (e) { res({ status: 0, body: 'THROW ' + e.message }); } });
const sess = (un, role, extra) => { const U = Number(ins('users', Object.assign({ username: un, name: un, role, salt: 's', hash: 'h', active: 1, must_change: 0, email: un + '@x.co', phone_verified: 1 }, extra || {})).lastInsertRowid); const tok = 't-' + un + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: U, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() }); return tok; };
const count = (r) => { try { const j = JSON.parse(r.body); return Array.isArray(j) ? j.length : (j.trucks ? j.trucks.length : -1); } catch (e) { return -2; } };

(async () => {
  ins('employees', { code: 'EMP-A', name: 'موظف أ', role: 'أوبريشن', status: 'نشط', is_test: 0 });
  ins('trucks', { code: 'TK-U1', head_plate: 'ط ص U1', type: 'جامبو', status: 'متاحة', tons: 20, approval: 'معتمد', is_test: 0 });   // بلا مسؤول
  for (let i = 2; i <= 6; i++) ins('trucks', { code: 'TK-U' + i, head_plate: 'ط ص U' + i, type: 'جامبو', status: 'متاحة', tons: 20, approval: 'معتمد', ops_emp: 'EMP-A', is_test: 0 });

  const mgr = sess('ops_mgr_u', 'ops_mgr', {});
  const plain = sess('ops_plain_u', 'operations', {});
  const linked = sess('ops_linked_u', 'operations', { employee: 'EMP-A' });

  const nMgr = count(await call('GET', '/api/trucks', mgr));
  const nPlain = count(await call('GET', '/api/trucks', plain));
  const nLinked = count(await call('GET', '/api/trucks', linked));
  ok(nMgr === 6, '١) مدير التشغيل (ops_mgr) بيشوف الأسطول كله (٦ من ٦)', nMgr);
  // قياس مصحَّح (٢ يناير): /api/trucks بيرجّع الأسطول لكل أشكال حساب الأوبريشن — القياس الأول
  // اللي طلع «١ من ٦» كان كاش compute قديم (العربيات اتزرعت بعد أول طلب)، مش فلتر صلاحيات.
  // التيست بيثبّت الواقع المقيس: التلاتة بيشوفوا ٦، فمفيش توسيع صلاحيات حصل.
  ok(nPlain === 6, '٢) موظف بلا ربط employee بيشوف الأسطول على /api/trucks (٦)', nPlain);
  ok(nLinked === 6, '٣) موظف مربوط بـEMP-A بيشوف الأسطول (٦)', nLinked);

  const R = require('../roles');
  const dis = R.DISABLED_ROLES || [];
  ok(!dis.includes('ops_mgr'), '٤) ops_mgr اتفعّل', dis);
  ok(['sales_mgr', 'acc_mgr', 'fleet_mgr'].every((r) => dis.includes(r)), '٤-ب) باقي أدوار المدراء لسه معطّلة زي ما هي', dis);

  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail + (fail ? '' : '') + ' · القياس: mgr=' + nMgr + ' plain=' + nPlain + ' linked=' + nLinked);
  if (fail) process.exitCode = 1;
  setTimeout(() => process.exit(fail ? 1 : 0), 50);
})().catch((e) => { console.log('✗ انفجار: ' + (e && e.stack || e)); process.exit(1); });
