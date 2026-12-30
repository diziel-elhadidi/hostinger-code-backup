'use strict';
// test/_perms17.js — مساعد مشترك لاختبارات دفعة PERMS-17 (٣٠ ديسمبر ٢٠٢٦).
// بيحط بدايل للموديولات التقيلة قبل تحميل الموديول اللي بيتاخد، عشان الاختبار يقيس الحارس مش الداتابيز.
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const mem = new DatabaseSync(':memory:');
mem.exec('CREATE TABLE IF NOT EXISTS trucks (code TEXT PRIMARY KEY, supplier TEXT, owner1 TEXT, owner2 TEXT)');
mem.exec('CREATE TABLE IF NOT EXISTS operations (code TEXT PRIMARY KEY, truck TEXT, driver TEXT, status TEXT, odo_end REAL)');
mem.exec('CREATE TABLE IF NOT EXISTS expenses (code TEXT PRIMARY KEY, date TEXT, category TEXT, amount REAL, bearer TEXT, details TEXT, status TEXT, requested_by TEXT, decided_by TEXT, decided_at TEXT, truck TEXT, operation TEXT)');

// البديل بيتسجل بمسار مطلق: لو الملف مش موجود عندي (زي notifyfail) بنحلّه بنفسنا بدل require.resolve.
const Module = require('node:module');
const REG = new Map();
const _origResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, isMain, opts) {
  try { return _origResolve.call(this, request, parent, isMain, opts); }
  catch (e) {
    if (parent && parent.filename && (request.startsWith('./') || request.startsWith('../'))) {
      const fake = path.resolve(path.dirname(parent.filename), request);
      if (REG.has(fake) || REG.has(fake + '.js')) return REG.has(fake) ? fake : fake + '.js';
    }
    throw e;
  }
};
const stub = (mod, exports) => {
  let p;
  try { p = require.resolve(path.join(__dirname, '..', mod)); }
  catch (e) { p = path.resolve(__dirname, '..', mod + '.js'); }
  REG.set(p, true);
  require.cache[p] = { id: p, filename: p, loaded: true, exports };
};

const AUDIT = [];
let OWNERS = {};        // طرف → عربياته
let AGENTLINKS = [];    // [{agent_party, truck}]
let COMP = { R: { offers: [], operations: [], trucks: [] }, maps: { off: new Map(), par: new Map(), ops: new Map(), trk: new Map() } };

stub('db', {
  db: mem, now: () => new Date().toISOString(), bump: () => {}, tx: (f) => f(),
  audit: (u, a, e, c, d) => AUDIT.push({ u, a, e, c, d }),
  getSettings: () => ({}), noTest: () => '', isTestEnv: () => false,
  insert: () => 0, update: () => {}, getRow: () => null,
});
stub('notify', { safe: (f) => { try { f(); } catch (e) { } }, notify: () => {}, payment: () => {}, tripStage: () => {}, paymentVoid: () => {}, party: () => [] });
stub('notifyfail', { note: () => {} });
stub('compute', { computeAll: () => COMP, N: (v) => { const n = Number(String(v == null ? 0 : v).replace(/[^\d.\-]/g, '')); return Number.isFinite(n) ? n : 0; }, round2: (v) => Math.round(v * 100) / 100, blank: (v) => v == null || v === '', curOf: (v) => String(v || 'EGP'), BASE: 'EGP', TEST_FLAG: () => false });
stub('meta', { entities: { offers: { read: ['admin', 'executive', 'sales', 'operations', 'reviewer'] } }, FINANCE: ['admin', 'executive', 'accountant', 'fin_mgr'], BASE_CUR: 'EGP', MANAGERS: ['admin', 'executive'] });
stub('scope', { top: (u) => !!(u && ['admin', 'executive'].includes(u.role)), seeCode: () => true, seeRow: () => true });
stub('tripsplit', { setOverride: () => ({}), ensure: () => {}, splitOf: () => ({ parts: {} }) });
stub('truckmaint', { log: () => ({ ok: true }), status: () => ({ due: [] }) });
stub('linking', { ownerTruckSet: (p) => new Set(OWNERS[String(p || '')] || []), ownsTruck: (c, p) => (OWNERS[String(p || '')] || []).includes(String(c)) });
stub('extgates', { state: () => ({ available: false }), notAvailable: () => ({}) });
stub('itperms', { isOwner: (u) => !!(u && u.is_owner === true) });
stub('warngate', {});
stub('expbearer', {});
stub('agent', { activeAgent: () => null });

// لقطات جدول truck_agent_links للوكيل
try { mem.exec("CREATE TABLE IF NOT EXISTS truck_agent_links (id INTEGER PRIMARY KEY, agent_party TEXT, truck TEXT, status TEXT)"); } catch (e) { }
mem.exec("CREATE TABLE IF NOT EXISTS agents (id INTEGER PRIMARY KEY, code TEXT, own_party TEXT, user_id INTEGER, status TEXT, name TEXT, trip_pct REAL)");
mem.exec("CREATE TABLE IF NOT EXISTS parties (code TEXT PRIMARY KEY, name TEXT, type TEXT, phone TEXT, status TEXT)");
const setAgents = (rows) => { mem.exec('DELETE FROM agents'); for (const r of rows || []) mem.prepare("INSERT INTO agents(code,own_party,user_id,status,name,trip_pct) VALUES(?,?,?,?,?,?)").run(r.code || null, r.own_party || null, r.user_id || null, r.status || 'نشط', r.name || null, r.trip_pct || 0); };
const setAgentLinks = (rows) => { mem.exec('DELETE FROM truck_agent_links'); for (const r of rows || []) mem.prepare("INSERT INTO truck_agent_links(agent_party,truck,status) VALUES(?,?,'نشط')").run(r.agent_party, r.truck); };
const setOwners = (m) => { OWNERS = m || {}; };
const setCompute = (c) => { COMP = c; };

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const err403 = (m) => { const e = new Error(m); e.status = 403; return e; };
const err400 = (m) => { const e = new Error(m); e.status = 400; return e; };
const err404 = (m) => { const e = new Error(m); e.status = 404; return e; };
let SENT = null;
const ctx = (p, method, u, body, qs) => ({
  p, method, u, res: {}, url: { searchParams: new URLSearchParams(qs || {}) },
  send: (res, code, b) => { SENT = { code, b }; return true; },
  readBody: async () => (body || {}), forbid: err403, bad: err400, nf: err404,
});
const call = async (route, c) => { SENT = null; let err = null; try { await route(c); } catch (e) { err = e; } return { err, sent: SENT }; };
// الحارس عدّى؟ (مفيش 403)
const passed = (r) => !r.err || r.err.status !== 403;
const done = (name) => { console.log(name + ' pass=' + pass + ' fail=' + fail); process.exit(fail ? 1 : 0); };

module.exports = { mem, AUDIT, stub, setOwners, setAgentLinks, setAgents, setCompute, ok, ctx, call, passed, done, err403 };
