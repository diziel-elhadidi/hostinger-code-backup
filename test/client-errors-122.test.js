'use strict';
// بند 122: أي زر/طلب بيفشل بيتسجل تلقائيًا في سجل الأخطاء باسم الشاشة والإجراء.
// الاختبار بيشغّل دالة التسجيل نفسها (منقولة نصًّا من app.js) في sandbox بستابات،
// وبيتأكد من الشكل والتجميع، وكمان من ربطها بنقطة الفشل الوحيدة وبمسارات السيرفر.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert'), vm = require('node:vm');
const ROOT = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');
const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
let pass = 0, fail = 0;
const t = (n, f) => { try { f(); pass++; console.log('PASS ' + n); } catch (e) { fail++; console.log('FAIL ' + n + ' — ' + e.message); } };

const start = app.indexOf('const __dzFaultSeen = new Map();');
const end = app.indexOf("window.addEventListener('error'");
assert.ok(start > 0 && end > start, 'helper block not found in app.js');
const helper = app.slice(start, end);

t('dzLogFault posts screen+action+status+message to /api/client-errors', () => {
  const calls = [];
  const ctx = { fetch: (u, o) => { calls.push({ u, o }); return Promise.resolve({}); }, location: { hash: '#/operations/OP-1' }, navigator: { userAgent: 'UA' }, APP: 'admin', Date, Map, String, JSON, Promise };
  vm.createContext(ctx); vm.runInContext(helper + '\n;globalThis.__log = dzLogFault;', ctx);
  ctx.__log({ kind: 'api', action: 'operations/OP-1', status: 500, message: 'خطأ داخلي' });
  assert.equal(calls.length, 1, 'no request sent');
  assert.equal(calls[0].u, '/api/client-errors');
  const body = JSON.parse(calls[0].o.body);
  assert.equal(body.screen, '#/operations/OP-1');
  assert.equal(body.action, 'operations/OP-1');
  assert.equal(body.status, 500);
  assert.equal(body.message, 'خطأ داخلي');
});

t('the same fault is not logged twice within a minute', () => {
  const calls = [];
  const ctx = { fetch: (u, o) => { calls.push(u); return Promise.resolve({}); }, location: { hash: '#/x' }, navigator: { userAgent: 'UA' }, APP: '', Date, Map, String, JSON, Promise };
  vm.createContext(ctx); vm.runInContext(helper + '\n;globalThis.__log = dzLogFault;', ctx);
  ctx.__log({ kind: 'api', action: 'save', status: 400, message: 'الاسم مطلوب' });
  ctx.__log({ kind: 'api', action: 'save', status: 400, message: 'الاسم مطلوب' });
  assert.equal(calls.length, 1, 'duplicate fault was logged');
});

t('a failing request is reported from the single api() failure point', () => {
  assert.ok(/if \(!r\.ok\) dzLogFault\(\{ kind: 'api'/.test(app), 'not wired into apiRawCore');
});

t('javascript errors and unhandled rejections are reported too', () => {
  assert.ok(/addEventListener\('error', \(e\) => dzLogFault/.test(app), 'no window error hook');
  assert.ok(/addEventListener\('unhandledrejection', \(e\) => dzLogFault/.test(app), 'no rejection hook');
});

t('server stores the faults and guards the reader', () => {
  assert.ok(/CREATE TABLE IF NOT EXISTS client_errors/.test(srv), 'no client_errors table');
  assert.ok(/if \(p\[0\] === 'client-errors' && method === 'POST'\)/.test(srv), 'no POST endpoint');
  assert.ok(/if \(p\[0\] === 'client-errors' && method === 'GET'\)/.test(srv), 'no GET endpoint');
  assert.ok(/rateHit\('clienterr\|'/.test(srv), 'no rate limit');
  assert.ok(/\['admin', 'executive'\]\.includes\(u\.role\)/.test(srv), 'reader is not role-guarded');
});

console.log('RESULT ' + (fail ? 'FAIL' : 'PASS') + ' ' + pass + '/' + (pass + fail));
process.exitCode = fail ? 1 : 0;
