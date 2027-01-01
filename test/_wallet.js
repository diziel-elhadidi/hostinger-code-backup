'use strict';
// test/_wallet.js — بيئة مشتركة لتيستات محفظة العميل (بنود CLIENT-WALLET*)
// كل تيست بياخد دريل مستقل في مجلد مؤقت، ويحط طرف عميل + حساب بوابة + حساب حسابات،
// وبينادي راوتس البوابة زي ما السيرفر بيناديها (PO.route بنفس التوقيع).
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

function setup(tag) {
  const DIR = path.join(os.homedir(), '.dz-wallet-' + tag + '-' + process.pid);
  fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
  process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
  const stub = (mod, exp) => { try { const p = require.resolve(mod); require.cache[p] = { id: p, filename: p, loaded: true, exports: exp }; } catch (e) { } };
  stub('../envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });
  stub('../procsafe', { alert: () => { }, note: () => { }, warn: () => { } });
  return DIR;
}

let pass = 0, fail = 0;
const ok = (label, cond, extra) => {
  if (!cond) { fail++; console.log('x ' + label + (extra !== undefined ? ' — ' + String(extra).slice(0, 300) : '')); }
  else { pass++; console.log('ok ' + label); }
};
const done = (name) => { console.log('\n' + name + ': ' + pass + ' ✓ / ' + fail + ' ✗'); process.exit(fail ? 1 : 0); };

// نداء راوت زي السيرفر: p = مسار من غير /api، u = الحساب، body = جسم POST
function caller(PO) {
  const mkE = (c, d) => (m) => { const e = new Error(m || d); e.status = c; throw e; };
  return async function call(p, method, u, body) {
    const res = { status: null, payload: null };
    const send = (r, code, payload) => { res.status = code; res.payload = payload; };
    const raw = body == null ? '' : JSON.stringify(body);
    const req = { url: '/api/' + p.join('/'), method, headers: raw ? { 'content-length': String(raw.length) } : {}, socket: {} };
    try {
      const prepare = (e, input) => ({ out: Object.assign({}, input) });
      await PO.route({
        req, res, url: new URL('http://x/api/' + p.join('/')), p, method, u, send, prepare,
        readBody: async () => (raw ? JSON.parse(raw) : {}),
        bad: mkE(400, 'bad'), forbid: mkE(403, 'forbid'), nf: mkE(404, 'nf'),
      });
      return { status: res.status, payload: res.payload, error: null };
    } catch (e) { return { status: e.status || 500, payload: null, error: e.message, code: e.code || null }; }
  };
}

// طرف عميل + حساب بوابة + حساب حسابات
function people(D, codes) {
  const t = D.now();
  const out = {};
  let id = 9000;
  for (const [key, code, role, username] of codes) {
    D.db.prepare('INSERT INTO parties(code,name,type,status,client_class,created_at) VALUES(?,?,?,?,?,?)').run(code, 'طرف ' + code, role === 'portal' ? 'عميل مباشر' : 'عميل مباشر', 'نشط', 'فرد', t);
    D.db.prepare('INSERT INTO users(id,username,role,party,active,created_at) VALUES(?,?,?,?,?,?)').run(++id, username, role, role === 'portal' ? code : null, 1, t);
    out[key] = { id, username, role, party: code };
  }
  return out;
}

module.exports = { setup, ok, done, caller, people, counts: () => ({ pass, fail }) };
