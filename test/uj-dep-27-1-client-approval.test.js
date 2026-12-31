'use strict';
// TEST-FIXTURE-FILTER-OFF-1227 (قرار محمد ٢٧ ديسمبر، عبر main): التيست بيعمل صفوف is_test كفيكستشر،
// والفلتر شغال افتراضيًا زي برود — فلازم يتقفل جوه الملف ده بس عشان يقدر يقرا اللي عمله.
// الران كله بيفضل بفلتر شغال (run-all.js زي الأصل) — الإطفاء محلي على مستوى الملف.
process.env.FORCE_TEST_FILTER = '0';
// ============================================================================
// test/uj-dep-27-1-client-approval.test.js — UJ-DEP-27-1: مسار موافقة العميل على العربية
//   الراوت والصلاحية والشاشة موجودين — الناقص كان لحظة الإسناد: النقلة العادية كان
//   client_ok بتاعها بيفضل فاضي، فالراوت بيرفضها بـ«هذه الرحلة لا تحتاج موافقتك».
//   والقاعدة: توليد الطلب في سجل — مفيش إرسال آلي؛ الإرسال بزرار.
//   node test/uj-dep-27-1-client-approval.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-cappr-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

// بريد/إشعار مزيّف: بيعدّ الإرسال — ده اللي بيثبت «توليد» ≠ «إرسال»
let NOTIFS = 0, LAST = null;
const ntPath = require.resolve(path.join(ROOT, 'notify'));
const realNotify = require(ntPath);
require.cache[ntPath] = { id: ntPath, filename: ntPath, loaded: true, exports: Object.assign({}, realNotify, { notify: (ids, n) => { NOTIFS++; LAST = n; return Array.isArray(ids) ? ids.length : 0; } }) };

const D = require(path.join(ROOT, 'db'));
let CA = null;
try { CA = require(path.join(ROOT, 'clientapprove')); } catch (e) { console.log('✗ تحميل clientapprove فشل: ' + e.message); process.exit(1); }

(async () => {
  const now = D.now();
  const U = { username: 'ops1', role: 'operations' };
  // النقلة مالهاش عمود client — العميل على العرض
  const insOp = (code, extra) => {
    const o = Object.assign({ truck: null, driver: null, status: 'جاري التنفيذ', client_ok: null }, extra || {});
    D.db.prepare('INSERT INTO offers(code,client,date,status,created_at) VALUES(?,?,?,?,?)').run('OF-' + code, 'CL-A', '2026-12-22', 'تم الاتفاق', now);
    D.db.prepare('INSERT INTO operations(code,offer,truck,driver,status,client_ok,start_date,created_at) VALUES(?,?,?,?,?,?,?,?)')
      .run(code, 'OF-' + code, o.truck, o.driver, o.status, o.client_ok, '2026-12-22', now);
  };
  D.db.prepare('INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)').run('CL-A', 'شركة النور', 'عميل', 'نشط', now);
  D.db.prepare("INSERT INTO users(username,name,role,salt,hash,active,party,created_at) VALUES(?,?,?,?,?,1,?,?)").run('cl1', 'مسؤول العميل', 'portal', 's', 'h', 'CL-A', now);

  // ٠) الموديول والجدول
  ok(typeof CA.afterAssign === 'function' && typeof CA.sendAsk === 'function' && typeof CA.route === 'function', '٠) الموديول بيصدّر afterAssign/sendAsk/route');
  ok(CA.PENDING === 'بانتظار موافقة العميل', '٠) قيمة الانتظار هي نفس اللي portal.js بيرفض/بيقبل عليها', CA.PENDING);

  // ١) نقلة من غير عربية/سواق = مفيش طلب
  insOp('OP-1');
  const a1 = CA.afterAssign('OP-1', U);
  ok(a1.ok === false && a1.code === 'NOT_ASSIGNED', '١) من غير إسناد مفيش طلب موافقة', JSON.stringify(a1));

  // ٢) نقلة عليها عربية وسواق وحالتها «بانتظار» → يتولّد طلب واحد (مسودة) ومفيش إشعار
  D.db.prepare("UPDATE operations SET truck='TR-1', driver='DR-1', client_ok=? WHERE code='OP-1'").run(CA.PENDING);
  const before = NOTIFS;
  const a2 = CA.afterAssign('OP-1', U);
  ok(a2.ok === true && a2.generated === true && a2.id > 0, '٢) الطلب اتولّد', JSON.stringify(a2));
  ok(NOTIFS === before, '٢) التوليد مابيبعتش إشعار — توليد بس', before + '→' + NOTIFS);
  const a3 = CA.afterAssign('OP-1', U);
  ok(a3.already === true && a3.id === a2.id, '٢) مفيش طلب مكرر لنفس (نقلة/عربية/سواق)', JSON.stringify(a3));
  ok(D.db.prepare('SELECT COUNT(*) c FROM client_truck_asks WHERE op=?').get('OP-1').c === 1, '٢) صف واحد بس في السجل');

  // ٣) نقلة حالتها «موافق» = مفيش طلب
  insOp('OP-2', { truck: 'TR-2', driver: 'DR-2', client_ok: 'موافق' });
  const a4 = CA.afterAssign('OP-2', U);
  ok(a4.ok === false && a4.code === 'NOT_PENDING', '٣) نقلة متوافق عليها مابتطلبش موافقة', JSON.stringify(a4));

  // ٤) الإرسال بزرار
  const s1 = CA.sendAsk(a2.id, U);
  ok(s1.ok === true && s1.sent === true && NOTIFS === before + 1, '٤) الإرسال بزرار بيبعت إشعار واحد', JSON.stringify(s1));
  ok(LAST && LAST.kind === 'truck_approval' && String(LAST.url).indexOf('/shipments/OP-1') > 0, '٤) الإشعار مربوط بالنقلة وواجهة العميل', LAST && (LAST.kind + ' ' + LAST.url));
  const s2 = CA.sendAsk(a2.id, U);
  ok(s2.already === true && NOTIFS === before + 1, '٤) نفس الطلب مابيتبعتش مرتين', JSON.stringify(s2));
  const row = D.db.prepare('SELECT * FROM client_truck_asks WHERE id=?').get(a2.id);
  ok(Number(row.users) >= 1 && !!row.sent_at, '٤) السجل بيقول اتبعت امتى ولكام حساب', JSON.stringify({ users: row.users, sent_at: row.sent_at }));

  // ٥) تغيير العربية بيرجّع طلب جديد
  D.db.prepare("UPDATE operations SET truck='TR-9', client_ok=? WHERE code='OP-1'").run(CA.PENDING);
  const a5 = CA.afterAssign('OP-1', U);
  ok(a5.ok === true && a5.generated === true && a5.id !== a2.id, '٥) عربية جديدة = طلب جديد', JSON.stringify(a5));

  // ٦) الرفض مالوش علاقة بالإلغاء/الإرجاع — مجرد قيمة
  D.db.prepare("UPDATE operations SET client_ok='مرفوض' WHERE code='OP-1'").run();
  const a6 = CA.afterAssign('OP-1', U);
  ok(a6.ok === false && a6.code === 'NOT_PENDING', '٦) الرفض مابيولّدش طلبات جديدة');
  const l = CA.list({ op: 'OP-1' });
  ok(l.count === 2 && l.rows.some((r) => r.sent === true), '٦) القايمة بتفرّق المرسل من المسودة', JSON.stringify(l.rows.map((r) => r.sent)));

  // ٧) الراوت
  const call = async (role, method, pth) => {
    let out = null;
    const ctx = { req: {}, res: {}, url: new URL('http://x/api/client-approvals'), p: pth, method, u: { username: role + '1', role },
      send: (r, s, b) => { out = { status: s, body: b }; }, readBody: async () => ({}),
      forbid: (m) => { const e = new Error(m); e.status = 403; return e; }, nf: (m) => { const e = new Error(m); e.status = 404; return e; } };
    const served = typeof CA.route === 'function' ? await CA.route(ctx) : false;
    return { served, out };
  };
  const g = await call('operations', 'GET', ['client-approvals']);
  ok(g.served === true && g.out.status === 200 && g.out.body.count >= 2, '٧) GET /api/client-approvals شغال للتشغيل');
  let fb = null; try { await call('driver', 'GET', ['client-approvals']); } catch (e) { fb = e; }
  ok(!!fb && fb.status === 403, '٧) السواق مابيشوفش طلبات العميل');
  let fb2 = null; try { await call('accountant', 'POST', ['client-approvals', String(a5.id), 'send']); } catch (e) { fb2 = e; }
  ok(!!fb2 && fb2.status === 403, '٧) الحسابات مابتبعتش الطلب (إرسال للتشغيل/الإدارة)');

  // ٨) الوصلات: لحظة الإسناد على السيرفر + الراوت مركّب + مسار العميل لسه موجود
  const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  ok(/if \(!existing && \(byClient \|\| \(full\.truck && full\.driver\)\)\) out\.client_ok = full\.client_ok = '/.test(SRV), '٨) الإسناد بيحط «بانتظار موافقة العميل» لأي نقلة عليها عربية وسواق');
  ok(!/existing\.client_ok && \(full\.truck !== existing\.truck/.test(SRV), '٨) الشرط القديم (client_ok لازم يكون مليان) اتشال');
  ok(/require\('\.\/clientapprove'\)\.afterAssign\(code, u\)/.test(SRV), '٨) بعد الحفظ بينادي afterAssign');
  ok(/p\[0\] === 'client-approvals'/.test(SRV), '٨) راوت /api/client-approvals مركّب');
  const PORTAL = fs.readFileSync(path.join(ROOT, 'portal.js'), 'utf8');
  ok(/p\[3\] === 'truck' && kind === 'client'/.test(PORTAL), '٨) مسار موافقة العميل في البوابة لسه موجود');
  const dbSrc = fs.readFileSync(path.join(ROOT, 'db.js'), 'utf8');
  ok(/'client_truck_asks'/.test(dbSrc), '٨) الجدول في TEST_ENTITIES');

  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
  console.log('\n' + (fail ? 'FAILED' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
  process.exit(fail ? 1 : 0);
})();
