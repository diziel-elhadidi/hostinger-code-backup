'use strict';
// test/uj-sc-02-client-employees.test.cjs — بند UJ-SC-02 «صلاحيات موظفين العميل» (٢٥ ديسمبر ٢٠٢٦).
// المطلوب: كيان موظفين العميل على السيرفر (العميل · الاسم · التليفون · الرقم القومي · الحالة)،
// و/api/client-employees للإضافة والتعديل والتعطيل والعرض، محصور في العميل صاحب الحساب،
// وصلاحيات لكل موظف على حدة بمفاتيح تطبيق Flutter عند clientEmployee.
const H = require('./_ujops');
const { D } = H.boot('sce02');
const t = H.harness();
const CE = require('../clientemployees');
const s = H.seed(D);
const other = H.code(D.insert('parties', { name: 'عميل تاني', type: 'عميل مباشر', phone: '01000000009', status: 'نشط' }, 'test'));
const u = { id: 1, username: 'client1', role: 'portal', party: s.client };
const u2 = { id: 2, username: 'client2', role: 'portal', party: other };

// ١) الجدول والكيان
CE.ensure();
const cols = D.db.prepare('PRAGMA table_info(client_employees)').all().map((c) => c.name);
t.ok(['client', 'name', 'phone', 'national_id', 'status', 'perms'].every((k) => cols.includes(k)), 'جدول client_employees فيه العميل والاسم والتليفون والرقم القومي والحالة', JSON.stringify(cols));

// ٢) مفاتيح الصلاحيات = مفاتيح التطبيق عند clientEmployee (team.dart · EmployerKind.client)
// قرار main ٢٥ ديسمبر ٢٠٢٦: ٩ صلاحيات هي الصح — التطبيق هو المصدر والبند في الشيت مفيهوش قايمة (مفيش اختراع مفاتيح).
const APP = ['order.create', 'order.approve_quote', 'order.view_all', 'order.cancel', 'finance.view', 'finance.pay', 'tracking.view', 'tracking.share', 'team.manage'];
t.ok(JSON.stringify(CE.KEYS) === JSON.stringify(APP), 'مفاتيح الصلاحيات هي نفس مفاتيح تطبيق Flutter عند clientEmployee', JSON.stringify(CE.KEYS));

// ٣) إضافة موظف بصلاحيات
const e1 = CE.add(s.client, { name: 'موظف أول', phone: '01000000011', national_id: '29001011234567', perms: { 'order.create': true, 'finance.view': true } }, u);
t.ok(!!e1 && e1.id > 0 && e1.status === 'نشط' && e1.active === true, 'إضافة موظف بتتحفظ بحالة نشط', JSON.stringify(e1 && { id: e1.id, status: e1.status }));
t.ok(e1.perms['order.create'] === true && e1.perms['finance.view'] === true && e1.perms['order.cancel'] === false, 'الصلاحيات بتتحفظ لكل موظف على حدة (مش دور جاهز)', JSON.stringify(e1.perms));
t.ok(e1.national_id === '29001011234567' && e1.phone === '01000000011', 'الرقم القومي والتليفون بيتحفظوا على الموظف', JSON.stringify({ nid: e1.national_id, phone: e1.phone }));

// ٤) صلاحية غريبة = رفض (مش تجاهل صامت)
let badKey = null; try { CE.add(s.client, { name: 'موظف غلط', perms: { 'root.everything': true } }, u); } catch (e) { badKey = e; }
t.ok(!!badKey && badKey.status === 400, 'مفتاح صلاحية غير معروف بيترفض برسالة', badKey && badKey.message);

// ٥) العرض والتعديل
const e2 = CE.add(s.client, { name: 'موظف تاني', perms: { 'tracking.view': true } }, u);
t.ok(CE.list(s.client).length === 2, 'العرض بيرجّع موظفي العميل بس', CE.list(s.client).length);
const up = CE.update(s.client, e2.id, { name: 'موظف تاني معدّل', perms: { 'tracking.view': true, 'finance.pay': true } }, u);
t.ok(up.name === 'موظف تاني معدّل' && up.perms['finance.pay'] === true, 'التعديل بيحفظ الاسم والصلاحيات', JSON.stringify({ name: up.name, perms: up.perms }));

// ٦) التعطيل (مش حذف) — الحالة بتتغير والصف بيفضل
const dis = CE.setStatus(s.client, e2.id, CE.SUSPENDED, u);
t.ok(dis.status === 'موقوف' && dis.active === false, 'التعطيل بيغير الحالة لموقوف', dis.status);
t.ok(CE.list(s.client).some((x) => x.id === e2.id), 'الموظف المعطَّل بيفضل في الكيان (تعطيل مش حذف)', '');

// ٧) الحصر: موظفين عميل تاني مش باينين ومش بيتعدلوا
t.ok(CE.list(other).length === 0, 'موظفي عميل تاني مش ظاهرين على حساب العميل ده', CE.list(other).length);
let cross = null; try { CE.update(other, e1.id, { name: 'محاولة' }, u2); } catch (e) { cross = e; }
t.ok(!!cross && cross.status === 404, 'تعديل موظف عميل تاني مرفوض (٤٠٤)', cross && cross.status);

// ٨) حصر الحساب: حساب مش عميل مايشوفش الكيان
let notClient = null; try { CE.scopeOf({ id: 3, username: 'sup', role: 'portal', party: s.supplier }); } catch (e) { notClient = e; }
t.ok(!!notClient && notClient.status === 403, 'حساب مش عميل مرفوض على /api/client-employees (٤٠٣)', notClient && notClient.status);

// ٩) الراوت نفسه: GET بيرجّع الموظفين + قايمة الصلاحيات
const calls = [];
const fakeCtx = { req: {}, res: {}, p: ['client-employees'], method: 'GET', u, send: (r, st, body) => { calls.push({ st, body }); return true; }, readBody: async () => ({}), forbid: (m) => { throw Object.assign(new Error(m), { status: 403 }); }, bad: (m) => { throw Object.assign(new Error(m), { status: 400 }); }, nf: () => { throw Object.assign(new Error('nf'), { status: 404 }); } };
Promise.resolve(CE.route(fakeCtx)).then((handled) => {
  const out = calls[0] || {};
  t.ok(handled === true && out.st === 200 && Array.isArray(out.body.employees) && out.body.employees.length === 2, 'GET /api/client-employees بيرجّع موظفي الحساب', JSON.stringify(out.st));
  t.ok(!!(out.body && Array.isArray(out.body.perms) && out.body.perms.length === APP.length), 'الراوت بيرجّع قايمة الصلاحيات المتاحة', '');
  // ١٠) كل تغيير متسجل في التدقيق
  const n = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action LIKE 'client_employee_%'").get().c;
  t.ok(n >= 4, 'كل إضافة/تعديل/تعطيل متسجلة في audit', n);
  t.done();
});
