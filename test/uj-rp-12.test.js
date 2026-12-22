'use strict';
// ============================================================================
// UJ-RP-12 — تقرير «الوكيل والوقود»
//   node test/uj-rp-12.test.js
//
// العيب اللي بيتقفل: مفيش تقرير بيجمع الوكيل مع الوقود — لا في #/reports ولا راوت.
// التيست بيثبت: الحساب صح لكل وكيل (نقلات + لتر + جنيه)، إن التعبئة بتتوزع صح،
// إن اللي بلا وكيل بيظهر مش بيختفي، وإن الصلاحية بتفرّق.
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const { EventEmitter } = require('node:events');

let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const eq = (a, b, m) => { if (a !== b) throw new Error((m || '') + ' متوقع ' + b + ' وطلع ' + a); };

const DIR = path.join(os.homedir(), '.dz-test-rp12');
require('node:fs').rmSync(DIR, { recursive: true, force: true }); require('node:fs').mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Rp12!pass1234'; process.env.FEATURE_2FA = '0';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const { server } = require('../server');
try { require('../fuel').ensureTables(); } catch (e) { }
const AF = require('../agentfuel');
const ROOT = path.join(__dirname, '..');
const cols = (tb) => new Set(D.db.prepare(`PRAGMA table_info("${tb}")`).all().map(r => r.name));
function ins(tb, o) { const have = cols(tb); const k = Object.keys(o).filter(x => have.has(x)); return D.db.prepare(`INSERT INTO "${tb}" (${k.map(x => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }
function user(name, role) { const h = D.hashPw('pw-' + name); return ins('users', { username: name, name: name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@diziel-staff.com', email_verified: 1, phone_verified: 1 }); }
function sess(uid) { const tok = 'tok-' + uid + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: Date.now() + 86400000 }); return tok; }
function call(method, url, opt) {
  opt = opt || {};
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url;
    req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 't-rp12' }, opt.headers || {});
    if (opt.cookie) req.headers.cookie = opt.cookie;
    req.socket = { remoteAddress: '9.9.9.3' }; req.destroy = () => { };
    let done = false; const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const res = new EventEmitter(); res.status = 0; res.headers = {}; res.body = '';
    res.setHeader = function (k, v) { this.headers[k] = v; }; res.getHeader = function (k) { return this.headers[k]; };
    res.writeHead = function (s, h) { this.status = s; if (h) Object.assign(this.headers, h); };
    res.write = function () { return true; };
    res.end = function (b) { this.body = String(b || ''); let j = null; try { j = JSON.parse(this.body); } catch (e) { } finish({ status: this.status, json: j, body: this.body }); };
    server.emit('request', req, res);
    setTimeout(() => { if (opt.body !== undefined) req.emit('data', Buffer.from(JSON.stringify(opt.body))); req.emit('end'); }, 20);
    setTimeout(() => finish({ status: 0, json: null, body: '', timeout: true }), 8000);
  });
}

// --- بيانات اختبار نضيفة: وكيلين + عربية لكل واحد + رحلة لكل وكيل + تعبئات ---
function seed() {
  D.db.exec('CREATE TABLE IF NOT EXISTS op_agent (id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT UNIQUE, agent TEXT, party TEXT, pct REAL, status TEXT, reason TEXT, created_at TEXT, decided_at TEXT, set_by TEXT)');
  for (const tb of ['fuel_fills', 'op_agent', 'operations', 'trucks', 'agents']) { try { D.db.prepare(`DELETE FROM "${tb}"`).run(); } catch (e) { } }
  ins('agents', { code: 'AG-A', name: 'وكيل ألف', status: 'نشط' });
  ins('agents', { code: 'AG-B', name: 'وكيل باء', status: 'نشط' });
  ins('trucks', { code: 'TR-A', head_plate: 'أ أ أ', agent: 'AG-A' });
  ins('trucks', { code: 'TR-B', head_plate: 'ب ب ب', agent: 'AG-B' });
  ins('operations', { code: 'OP-A1', start_date: '2026-12-05', status: 'منفذة', truck: 'TR-A' });
  ins('operations', { code: 'OP-A2', start_date: '2026-12-09', status: 'منفذة', truck: 'TR-A' });
  ins('operations', { code: 'OP-B1', start_date: '2026-12-07', status: 'منفذة', truck: 'TR-B' });
  ins('operations', { code: 'OP-CAN', start_date: '2026-12-08', status: 'ملغاة', truck: 'TR-A' });   // ملغاة: متتحسبش
  ins('op_agent', { operation: 'OP-A1', agent: 'AG-A', party: 'AG-A', pct: 2, status: 'accepted' });
  // OP-B1 وكيلها من op_agent مش من العربية — نتأكد إن op_agent هو اللي بيفوز
  ins('trucks', { code: 'TR-X', head_plate: 'س س س', agent: 'AG-A' });
  D.db.prepare("UPDATE operations SET truck='TR-X' WHERE code='OP-B1'").run();
  ins('op_agent', { operation: 'OP-B1', agent: 'AG-B', party: 'AG-B', pct: 3, status: 'accepted' });
  // تعبئات: 100 لتر/1350ج على OP-A1 · 50 لتر/700ج على TR-A من غير رحلة (وكيل العربية AG-A) · 40 لتر/560ج على TR-B من غير وكيل معروف
  ins('fuel_fills', { code: 'F1', date: '2026-12-06', truck: 'TR-A', operation: 'OP-A1', liters: 100, price: 13.5, total: 1350 });
  ins('fuel_fills', { code: 'F2', date: '2026-12-10', truck: 'TR-A', liters: 50, price: 14, total: 700 });
  ins('fuel_fills', { code: 'F3', date: '2026-12-11', truck: 'TR-ZZ', liters: 40, price: 14, total: 560 });
  ins('fuel_fills', { code: 'F4', date: '2026-11-30', truck: 'TR-A', liters: 999, price: 14, total: 13986 });   // بره الفترة
}

const adminId = user('t12-admin', 'admin');
const tok = sess(adminId);
const salesId = user('t12-sales', 'sales');
const tokSales = sess(salesId);

(async () => {
  await t('الحساب لكل وكيل: نقلات + لتر + جنيه + لتر/نقلة', async () => {
    const r = AF.build({
      ops: [
        { code: 'OP1', start_date: '2026-12-01', status: 'منفذة', truck: 'T1' },
        { code: 'OP2', start_date: '2026-12-02', status: 'منفذة', truck: 'T1' },
        { code: 'OP3', start_date: '2026-12-03', status: 'منفذة', truck: 'T2' },
        { code: 'OPX', start_date: '2026-12-03', status: 'ملغاة', truck: 'T1' },
      ],
      fills: [
        { date: '2026-12-02', truck: 'T1', operation: 'OP1', liters: 100, total: 1350 },
        { date: '2026-12-04', truck: 'T1', operation: null, liters: 50, total: 700 },
      ],
      opAgents: [{ operation: 'OP3', agent: 'B', status: 'accepted' }],
      trucks: [{ code: 'T1', agent: 'A' }, { code: 'T2', agent: 'A' }],
      agents: [{ code: 'A', name: 'وكيل ألف' }, { code: 'B', name: 'وكيل باء' }],
      from: '2026-12-01', to: '2026-12-31',
    });
    const a = r.rows.find(x => x.agent === 'A'), b = r.rows.find(x => x.agent === 'B');
    ok(a && b, 'مفيش صف للوكيلين: ' + JSON.stringify(r.rows.map(x => x.agent)));
    eq(a.trips, 2, 'نقلات A');
    eq(a.liters, 150, 'لتر A');
    eq(a.egp, 2050, 'جنيه A');
    eq(a.liters_per_trip, 75, 'لتر/نقلة A');
    eq(a.name, 'وكيل ألف', 'اسم A');
    eq(b.trips, 1, 'نقلات B');
    eq(b.egp, 0, 'جنيه B');
    eq(r.totals.liters, 150, 'إجمالي اللتر');
    eq(r.totals.egp, 2050, 'إجمالي الجنيه');
  });

  await t('op_agent بيفوز على وكيل العربية، والملغاة والنقلة بره الفترة متتحسبش', async () => {
    const r = AF.build({
      ops: [{ code: 'OP3', start_date: '2026-12-03', status: 'منفذة', truck: 'T2' }, { code: 'OP9', start_date: '2026-11-01', status: 'منفذة', truck: 'T1' }],
      fills: [{ date: '2026-11-20', truck: 'T1', operation: null, liters: 10, total: 140 }],
      opAgents: [{ operation: 'OP3', agent: 'B', status: 'accepted' }, { operation: 'OP3', agent: 'X', status: 'rejected' }],
      trucks: [{ code: 'T1', agent: 'A' }, { code: 'T2', agent: 'A' }],
      from: '2026-12-01', to: '2026-12-31',
    });
    eq(r.rows.length, 1, 'عدد الصفوف');
    eq(r.rows[0].agent, 'B', 'وكيل النقلة');
    eq(r.rows[0].trips, 1, 'نقلات B');
    eq(r.rows[0].liters, 0, 'لتر B');
  });

  await t('التعبئة بلا وكيل بتظهر في «بدون وكيل» مش بتختفي', async () => {
    const r = AF.build({
      ops: [], fills: [{ date: '2026-12-05', truck: 'T9', liters: 40, total: 560 }], opAgents: [], trucks: [], from: '2026-12-01', to: '2026-12-31',
    });
    const u = r.rows.find(x => x.agent === 'بدون وكيل');
    ok(u, 'مفيش صف بدون وكيل');
    eq(u.liters, 40, 'لتر بدون وكيل');
    eq(r.unassigned.egp, 560, 'جنيه بدون وكيل');
    eq(r.agents, 0, 'عدد الوكلاء');
  });

  await t('الراوت بيرجّع أرقام من الداتابيز (وكيلين + بدون وكيل)', async () => {
    seed();
    const r = await call('GET', '/api/reports/agent-fuel?month=2026-12', { cookie: 'sid=' + tok });
    ok(r.status === 200, 'الرد: ' + r.status + ' ' + String(r.body).slice(0, 160));
    const d = r.json || {};
    const a = (d.rows || []).find(x => x.agent === 'AG-A'), b = (d.rows || []).find(x => x.agent === 'AG-B');
    ok(a && b, 'مفيش صف للوكيلين: ' + JSON.stringify((d.rows || []).map(x => x.agent)));
    eq(a.name, 'وكيل ألف', 'اسم الوكيل A من جدول الوكلاء');
    eq(a.trips, 2, 'نقلات A (والملغاة متحسبتش)');
    eq(a.liters, 150, 'لتر A');
    eq(a.egp, 2050, 'جنيه A');
    eq(b.trips, 1, 'نقلات B');
    ok(d.rows.some(x => x.agent === 'بدون وكيل'), 'التعبئة بلا وكيل مش ظاهرة');
    eq(d.totals.liters, 190, 'إجمالي اللتر (شامل بدون وكيل)');
    eq(d.totals.egp, 2610, 'إجمالي الجنيه');
  });

  await t('الصلاحية: السيلز ممنوع من التقرير', async () => {
    const r = await call('GET', '/api/reports/agent-fuel?month=2026-12', { cookie: 'sid=' + tokSales });
    eq(r.status, 403, 'رد السيلز');
  });

  await t('البطاقة والشاشة موجودين في #/reports', () => {
    const app = require('node:fs').readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
    ok(/\['agentfuel', 'الوكيل والوقود'/.test(app), 'البطاقة مش في reportTiles');
    ok(/async function pageAgentFuel\(/.test(app), 'الشاشة مش موجودة');
    ok(/api\('reports\/agent-fuel'/.test(app), 'الشاشة مش بتنادي الراوت');
    ok(/k === 'agentfuel'/.test(app), 'مفيش توجيه للشاشة');
  });

  console.log('\nuj-rp-12: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); process.exit(1); });
