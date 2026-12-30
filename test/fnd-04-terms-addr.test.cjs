'use strict';
// FND-04 — صفحة الشروط /terms لازم تستبدل __ADDR__ بعنوان الشركة من الإعدادات، ومتعرضهوش خام.
// الدليل: بنضرب السيرفر في نفس العملية (server.emit('request')) ونقرا الـHTML اللي راجع فعليًا.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { EventEmitter } = require('node:events');
const DIR = path.join(os.homedir(), '.dz-fnd04-proof');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
process.env.ADMIN_PASSWORD = 'Fd!pass1234'; process.env.FEATURE_2FA = '0'; process.env.DIZIEL_BREAKGLASS = '1';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
function stub(rel, ex) { try { const r = require.resolve(rel); require.cache[r] = { id: r, filename: r, loaded: true, exports: ex }; } catch (e) { } }
stub('../envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });

const D = require('../db');
const { server } = require('../server');

function call(url) {
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = 'GET'; req.url = url;
    req.headers = { accept: 'text/html' };
    req.socket = { remoteAddress: '9.9.9.9' };
    req.destroy = () => { };
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const res = {
      status: 0, headers: {}, body: '',
      setHeader(k, v) { this.headers[k] = v; }, getHeader(k) { return this.headers[k]; },
      writeHead(s, h) { this.status = s; if (h) Object.assign(this.headers, h); },
      end(b) { this.body = String(b || ''); finish({ status: this.status, headers: this.headers, body: this.body }); },
    };
    server.emit('request', req, res);
    setTimeout(() => { req.emit('end'); }, 25);
    setTimeout(() => finish({ status: 0, headers: {}, body: '', timeout: true }), 5000);
  });
}
const setS = (k, v) => (typeof D.setSetting === 'function' ? D.setSetting(k, v) : D.db.prepare('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, JSON.stringify(v)));

const rows = [];
const ok = (name, cond, extra) => { rows.push(!!cond); console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond ? '' : '  ' + (extra === undefined ? '' : String(extra).slice(0, 120)))); };

(async () => {
  const ADDR = '١٢ شارع التحرير — القاهرة';
  setS('company_address', ADDR);

  console.log('== بعنوان شركة مسجل ==');
  const r1 = await call('/terms');
  ok('صفحة /terms بترد 200', r1.status === 200, 'status=' + r1.status);
  ok('مفيش __ADDR__ خام في الصفحة', r1.body.indexOf('__ADDR__') < 0);
  ok('مفيش بلوكات __ADDR_BLOCK_ خام', r1.body.indexOf('__ADDR_BLOCK_') < 0);
  ok('عنوان الشركة ظاهر في الصفحة', r1.body.indexOf(ADDR) >= 0);

  console.log('== من غير عنوان شركة ==');
  setS('company_address', '');
  const r2 = await call('/terms');
  ok('لسه بترد 200', r2.status === 200, 'status=' + r2.status);
  ok('مفيش __ADDR__ خام', r2.body.indexOf('__ADDR__') < 0);
  ok('بلوك العنوان اتشال بالكامل', r2.body.indexOf('__ADDR_BLOCK_') < 0);
  ok('مفيش سطر عنوان فاضي غريب', r2.body.indexOf(ADDR) < 0);

  const fail = rows.filter((x) => !x).length;
  console.log('\nالنتيجة: ' + (rows.length - fail) + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
