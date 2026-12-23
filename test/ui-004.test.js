'use strict';
// test/ui-004.test.js — UI-004
// العيب: اختيار «إسناد موظف أوبريشن» في #/dashboard بينادي POST taskplan/tasks
// والراوت مكانش موجود ⇒ 405 «للقراءة فقط» فكل اختيار بيفشل.
// القرار (main، ٢٣ ديسمبر): نبني الراوت، مش نشيل الزرار.
//   node test/ui-004.test.js
const fs = require('node:fs'), path = require('node:path');
const H = require('./_harness');
H.prepare('ui004');
const ROOT = path.join(__dirname, '..');
// perms stub: المالك هو role==='owner' — بدل الاعتماد على إعدادات الإنتاج
try { const pp = require.resolve(path.join(ROOT, 'perms')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { isOwner: (u) => !!(u && String(u.role) === 'owner'), depts: () => [] } }; } catch (e) {}
const D = require('../db');
const T = require('../taskplan');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const SRC = fs.readFileSync(path.join(ROOT, 'taskplan.js'), 'utf8');
ok(/p\[1\] === 'tasks'/.test(SRC), 'taskplan.js فيها راوت tasks (كان 405)');

function mkCtx(p, body, u) {
  const res = { status: 0, body: null, headers: {} };
  res.writeHead = (s, h) => { res.status = s; res.headers = h || {}; return res; };
  res.end = (b) => { res.raw = b; try { res.body = JSON.parse(b); } catch (e) { res.body = b; } };
  const send = (r, code, obj) => { r.status = code; r.body = obj; };
  const json = body == null ? '' : JSON.stringify(body);
  // 2026-12-23: req الحقيقي stream — الراوت بيقرا الجسم بـreadJson(req) اللي بيستعمل req.on.
  // الكائن الفاضي كان بيرمي "req.on is not a function" فمسار الإنشاء ماكانش بيتقاس أصلًا.
  const req = new (require('node:events').EventEmitter)();
  Object.assign(req, { headers: { 'x-requested-with': 'app', 'content-type': 'application/json', host: 'x' }, url: '/api/taskplan/' + p[1], method: 'POST' });
  setImmediate(() => { if (json) req.emit('data', Buffer.from(json, 'utf8')); req.emit('end'); });
  return { req, res, method: 'POST', u, send, p, body: json };
}

(async () => {
  const OWNER = { username: 'ui004-owner', role: 'owner' };
  // ١) المالك بينشئ تاسك — بيرجع code
  const c1 = mkCtx(['taskplan', 'tasks'], { title: 'تنبيه: عروض تحتاج تدخل (3)' }, OWNER);
  const r1 = await T.route(c1);
  ok(r1 === true && c1.res.status === 200, 'POST taskplan/tasks بيرجع 200', c1.res.status);
  ok(!!(c1.res.body && c1.res.body.code), 'الرد فيه code (الواجهة بتنادي assign بيه)', c1.res.body);
  const code = c1.res.body && c1.res.body.code;
  ok(/^TASK-/.test(String(code || '')), 'الكود بالشكل TASK-…', code);
  // ٢) الحالة الابتدائية والمالك زي create() بالحرف
  const row = code ? D.db.prepare('SELECT code,title,status,owner,dept FROM task WHERE code=?').get(code) : null;
  ok(!!row, 'الصف اتكتب في جدول task');
  ok(row && row.status === 'مخطط', "الحالة الابتدائية 'مخطط'", row && row.status);
  ok(row && row.owner === 'مش متحدد', "المالك الابتدائي 'مش متحدد'", row && row.owner);
  ok(row && row.dept === 'operations', "القسم 'operations'", row && row.dept);
  ok(row && /عروض تحتاج تدخل/.test(String(row.title)), 'العنوان زي ما الكارت بيبعته');
  // ٣) نفس حارس assign بالحرف
  const NON = { username: 'ui004-ops', role: 'operations' };
  const c2 = mkCtx(['taskplan', 'tasks'], { title: 'x' }, NON);
  await T.route(c2);
  const c3 = mkCtx(['taskplan', 'assign'], { task: code, who: 'x' }, NON);
  await T.route(c3);
  ok(c2.res.status === 403, 'غير المالك/الأدمن بيترفض 403', c2.res.status);
  ok(c3.res.status === 403, 'ونفس الحارس على assign (تطابق)', c3.res.status);
  ok(c2.res.body && c3.res.body && c2.res.body.error === c3.res.body.error, 'نفس رسالة الرفض في الاتنين', [c2.res.body, c3.res.body]);
  // ٤) عنوان فاضي = 400
  const c4 = mkCtx(['taskplan', 'tasks'], { title: '   ' }, OWNER);
  await T.route(c4);
  ok(c4.res.status === 400, 'عنوان فاضي ⇒ 400', c4.res.status);
  console.log('\nui-004: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('FAIL threw: ' + (e && e.stack || e)); process.exit(1); });
