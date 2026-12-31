'use strict';
// ============================================================================
// PERMS-FAIL-CLOSED — غياب الصلاحية = رفض، و«مش قادر أحدد» = خطأ مسجل (٢٢ ديسمبر ٢٠٢٦)
//   node test/perms-fail-closed.test.js
// الفرق اللي البند بيطلبه: «مفيش صلاحية» رفض عادي وصامت، لكن «مش عارف الصلاحية» خطأ
// لازم يتسجل — وإلا عطل حقيقي يفضل مستخبي ورا رفض شكله طبيعي.
// TEST-EDIT-CITES-DECISION: أمر main ٢٢ ديسمبر — بند «الصلاحيات مقفولة افتراضيًا لكل حد».
// ============================================================================
const H = require('./_evharness').boot('permsfc');
const D = H.D;
const OT = require('../orgteam');
const RL = require('../roles');
const M = require('../meta');

const boom = new Proxy({}, { get() { throw new Error('boom'); } });
const KEYS = ['request', 'approve_shipment', 'accountant', 'finance_read', 'accounts'];
const anyKey = (u) => KEYS.some((k) => OT.permsOf(u)[k] === true);
// العدّاد بالاسم/بالموضع — الجدول audit زوّد فقط (DELETE عليه بيرمي)، فالعدّاد لازم يبقى مش مشترك بين الفحوص.
const cntUser = (name) => { try { return +D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='perm_unresolved' AND user=?").get(name).c; } catch (e) { return -1; } };
const cntCode = (code) => { try { return +D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='perm_unresolved' AND code=?").get(code).c; } catch (e) { return -1; } };

H.ok('١) مستخدم بلا دور → صفر صلاحيات + الخطأ اتسجل', (() => {
  const u = { id: 901, username: 'no-role', role: '', perms: null };
  return anyKey(u) === false && cntUser('no-role') > 0;
})(), 'cnt=' + cntUser('no-role'));

H.ok('٢) دور غير معروف → صفر صلاحيات + الخطأ اتسجل', (() => {
  const u = { id: 902, username: 'odd-role', role: 'auditor_x', perms: null };
  return anyKey(u) === false && cntUser('odd-role') > 0;
})(), 'cnt=' + cntUser('odd-role'));

H.ok('٣) حساب بوابة بلا طرف → صفر صلاحيات + الخطأ اتسجل', (() => {
  const u = { id: 903, username: 'orphan-party', role: 'portal', party: null, perms: null };
  return anyKey(u) === false && cntUser('orphan-party') > 0;
})(), 'cnt=' + cntUser('orphan-party'));

H.ok('٤) permsOf بترمي → can بترفض (مش ترمي) + الخطأ اتسجل', (() => {
  const r = OT.can(boom, 'approve_shipment');
  return r === false && cntCode('can:approve_shipment') > 0;
})(), 'cnt=' + cntCode('can:approve_shipment'));

H.ok('٥) gateRole لدور مش قادر يتحدد → سلسلة فاضية (رفض) + الخطأ اتسجل', (() => {
  const g = RL.gateRole({ username: 'x-gate', role: '' });
  return g === '' && cntUser('x-gate') > 0;
})(), 'cnt=' + cntUser('x-gate'));

H.ok('٦) الحراس الأربعة (رؤية/تعديل/حذف/اعتماد) مقفولة لدور مش معروف', (() => {
  const u = { username: 'odd2', role: 'auditor_y' };
  const def = M.entities.offers;
  const read = RL.allows ? RL.allows(u, def, 'read') : def.read.includes(RL.gateRole(u));
  const create = def.create.includes(RL.gateRole(u));
  const update = def.update.includes(RL.gateRole(u));
  const del = (def.del || []).includes(RL.gateRole(u));
  return read === false && create === false && update === false && del === false;
})(), JSON.stringify({ role: RL.gateRole({ username: 'odd2', role: 'auditor_y' }) }));

H.ok('٧) التسجيل مقيّد (مش سطر في التدقيق لكل طلب)', (() => {
  const u = { id: 904, username: 'spam-role', role: 'auditor_z', perms: null };
  for (let i = 0; i < 5; i++) OT.permsOf(u);
  return cntUser('spam-role') === 1;
})(), 'cnt=' + cntUser('spam-role'));

H.ok('٨) السلوك السليم ما اتغيّرش: أدمن بياخد كل المفاتيح', (() => {
  const u = { id: 905, username: 'adm-perm', role: 'admin', perms: null };
  return KEYS.every((k) => OT.permsOf(u)[k] === true) && cntUser('adm-perm') === 0;
})(), 'admin');

H.done();
