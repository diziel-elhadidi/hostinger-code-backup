'use strict';
// فحص لينك الدليل (مهمة ٧) — قاعدة مؤقتة، ومفيش شبكة حقيقية: dns و https متبدلين.
//   تشغيل: node test/evidence.js
const fs = require('fs'), os = require('os'), path = require('path'), dns = require('node:dns'), https = require('node:https'), EventEmitter = require('node:events');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ev-'));
const D = require('../db'); require('../schema-extra');
const EV = require('../evidence'); const dash = require('../dash');

const T = { pass: 0, fail: [] };
const ok = (n, c, x) => { if (c) T.pass++; else T.fail.push(n + (x ? ' :: ' + x : '')); };

const HOSTS = { 'good.example': '93.184.216.34', 'dead.example': '93.184.216.35', 'rebind.example': '127.0.0.1', 'hang.example': '93.184.216.36', 'jump.example': '93.184.216.37' };
const calls = [];
dns.promises.lookup = async (h) => { if (!HOSTS[h]) throw Object.assign(new Error('nx'), { code: 'ENOTFOUND' }); return [{ address: HOSTS[h], family: 4 }]; };
https.request = (u, opts, cb) => {
  const req = new EventEmitter();
  req.end = () => { let pinned; opts.lookup(u.hostname, {}, (e, a) => { pinned = a; }); calls.push({ host: u.hostname, pinned });
    if (u.hostname === 'hang.example') return;
    const res = u.hostname === 'jump.example' ? { statusCode: 302, headers: { location: 'https://169.254.169.254/meta' } } : { statusCode: u.hostname === 'good.example' ? 200 : 404, headers: {} };
    res.destroy = () => {}; setImmediate(() => cb(res)); };
  return req;
};

const row = (sql, ...a) => D.db.prepare(sql).get(...a);
const checks = (code) => D.db.prepare("SELECT note FROM dash_events WHERE item_code=? AND kind='evidence_check' ORDER BY id").all(code).map((r) => r.note);
let n = 0;
function item(extra) {
  const code = 'T-' + (++n);
  const o = Object.assign({ code, title: 'بند', status: 'شغال', owner: 'المالك', reviewed_by: 'x', reviewed_at: '2026-12-11', review_evidence: 'y', updated_at: '2026-12-11' }, extra);
  const cols = D.db.prepare('PRAGMA table_info("dash_items")').all();
  for (const c of cols) if (c.notnull && c.dflt_value === null && !c.pk && !(c.name in o)) o[c.name] = /INT/i.test(c.type) ? 0 : 'x';
  const k = Object.keys(o).filter((x) => cols.some((c) => c.name === x));
  D.db.prepare(`INSERT INTO dash_items (${k.join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x]));
  return code;
}
class H extends Error { constructor(s, m) { super(m); this.status = s; } }
async function post(code, body) {
  let status = 0;
  try { await dash.route({ req: {}, res: {}, p: ['dashboard', 'item', code], method: 'POST', u: { username: 'boss', role: 'admin' }, send: (r, s) => { status = s; }, readBody: async () => body, url: new URL('http://x/'), HttpErr: H }); }
  catch (e) { if (!e.status) throw e; status = e.status; }
  return status;
}

setInterval(() => {}, 1000);   // مهلة AbortSignal ما بتمسكش العملية لوحدها، والطلب المزيف مفيش وراه سوكت
(async () => {
  D.db.exec("INSERT OR IGNORE INTO dash_ctx (id, actor) VALUES (1,'system')");
  let c = item(); let s = await post(c, { status: 'خلص', evidence_url: 'https://good.example/a' });
  ok('لينك شغال → 200', s === 200, s); ok('لينك شغال → سطر evidence_check', checks(c).join() === '200', checks(c).join()); ok('الحالة بقت خلص', row('SELECT status FROM dash_items WHERE code=?', c).status === 'خلص');
  ok('الاتصال راح للـIP اللي اتفحص', calls[0] && calls[0].pinned === '93.184.216.34');
  for (const [name, link, code] of [['ميت', 'https://dead.example/a', '404'], ['http', 'http://good.example/a', 'https_only'], ['localhost', 'https://127.0.0.1/a', 'internal_address'],
    ['DNS داخلي', 'https://rebind.example/a', 'internal_address'], ['IPv6 داخلي', 'https://[::1]/a', 'internal_address'], ['تحويلة لعنوان داخلي', 'https://jump.example/a', 'internal_address'],
    ['بورت تاني', 'https://good.example:8443/a', 'bad_port'], ['مش موجود', 'https://nx.example/a', 'dns'], ['مهلة', 'https://hang.example/a', 'timeout']]) {
    c = item(); const before = calls.length; s = await post(c, { status: 'خلص', evidence_url: link });
    ok(name + ' → 400', s === 400, s); ok(name + ' → السبب متسجل', checks(c).join() === code, checks(c).join()); ok(name + ' → الحالة ما اتغيرتش', row('SELECT status FROM dash_items WHERE code=?', c).status === 'شغال');
    if (code === 'internal_address' && name !== 'تحويلة لعنوان داخلي') ok(name + ' → مفيش اتصال', calls.length === before);
  }
  c = item(); ok('من غير لينك → 400', (await post(c, { status: 'خلص' })) === 400);
  c = item(); const before = calls.length; ok('حالة تانية من غير فحص', (await post(c, { status: 'مفتوح', evidence_url: 'https://dead.example/a' })) === 200 && calls.length === before);
  c = item({ status: 'خلص', evidence_url: 'https://good.example/a' });
  ok('تعديل المسؤول على بند خلصان من غير فحص', (await post(c, { owner: 'المالك' })) === 200 && calls.length === before);
  ok('تغيير دليل بند خلصان للينك ميت → 400', (await post(c, { evidence_url: 'https://dead.example/b' })) === 400);
  for (const [ip, want] of [['10.1.2.3', false], ['172.20.0.1', false], ['192.168.1.1', false], ['100.100.0.1', false], ['::ffff:127.0.0.1', false], ['fd00::1', false], ['fe80::1', false], ['8.8.8.8', true], ['2606:4700::1111', true]])
    ok('publicIp ' + ip, EV.publicIp(ip) === want);
  console.log('PASS: ' + T.pass + '   FAIL: ' + T.fail.length);
  T.fail.forEach((f) => console.log('  ✗ ' + f));
  process.exit(T.fail.length ? 1 : 0);
})().catch((e) => { console.error('TEST CRASH', e); process.exit(2); });
