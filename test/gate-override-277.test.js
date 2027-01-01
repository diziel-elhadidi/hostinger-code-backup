'use strict';
// ============================================================================
// test/gate-override-277.test.js — أمر-٢٧٧ (قرار محمد):
//   «استثناء البوابة يبقى صلاحية لوحدها على حسابه هو بس. ماحدش ياخدها تلقائي —
//    لا أدمن ولا مالك ولا أي دور. هو بس اللي يقدر يديها أو يشيلها لشخص بالاسم.
//    كل استخدام: سبب مكتوب + مسجّل (مين · إمتى · النقلة · المبلغ الناقص).»
//
// الحالات الخمسة:
//   ١) مفيش منحة ⇒ مفيش استثناء (حتى للأدمن/المالك)
//   ٢) المالك يمنحها لشخص بالاسم ⇒ الاستثناء يشتغل
//   ٣) استثناء بلا سبب ⇒ مرفوض
//   ٤) حساب تاني من غير منحة ⇒ مرفوض
//   ٥) بعد السحب ⇒ مرفوض تاني، وكل استخدام مسجّل في التدقيق
//
//   node test/gate-override-277.test.js
// ============================================================================
const H = require('./_evharness').boot('gateovr277');
const { ins, ok, db } = H;

let GO = {}; try { GO = require('../gateoverride'); } catch (e) { GO = {}; }
const PG = require('../paygate');
const K = require('../compute');
const CAPS = require('../caps');

// ---- تجهيزة: عميل فرد + عرض + نقلة بسعر عميل ومفيش تحصيل ----
ins('parties', { code: 'CL-9', name: 'عميل فرد', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', tax_class: 'فرد' });   // فرد ⇒ مش داخل استثناء الشركات
// وضع بوابة التحرك: block (warn كان بيعدّي بتحذير ومش بيختبر الاستثناء)
db.prepare("DELETE FROM settings WHERE k='move_pay_gate_mode'").run();
ins('settings', { k: 'move_pay_gate_mode', v: '"block"' });
try { require('../db').bump(); } catch (e) { }   // كاش الإعدادات بيتقرا من جديد بعد الكتابة
ins('offers', { code: 'ORD-9', client: 'CL-9', from_place: 'القاهرة', to_place: 'أسيوط', date: '2026-12-20', tons: 10, price: 10000, status: 'تم الاتفاق', approval: 'معتمد' });
ins('operations', { code: 'OP-9', offer: 'ORD-9', client: 'CL-9', status: 'جاري التنفيذ', start_date: '2026-12-20', c_rate: 1000, qty: 10, qty_plan: 10, c_cur: 'EGP' });

// حسابات: أدمن ومالك وموظف تاني
const adminId = H.user('adm', 'admin');
const ownerId = H.user('elhadidi', 'admin');
const staffId = H.user('ops9', 'operations');
// المالك الحقيقي: أدمن موجود + صف في owner_accounts (نفس تعريف backupx.isOwner)
ins('owner_accounts', { username: 'elhadidi', decision_txt: 'تيست أمر-٢٧٧', set_by: 'test', at: new Date().toISOString() });

// المالك = صاحب النسخ الاحتياطية (نفس تعريف caps.isOwner)
const ownerNames = (() => { try { return require('../backupx').ownerNames(); } catch (e) { return []; } })();
const OWNER_USER = ownerNames[0] || 'elhadidi';   // من backupx: أدمن موجود + صف owner_accounts

// سياق مصغّر: نقلة بسعر عميل ومفيش تحصيل — الفحص بيتنادى على guardMove مباشرة
const comp = () => ({ maps: { ops: new Map([['OP-9', { code: 'OP-9', status: 'جاري التنفيذ', c_class: 'فرد', client_price: 10000, c_cur: 'EGP', offer: 'ORD-9' }]]) }, R: { ledger: [] } });
const tryMove = (username, extra) => {
  const u = { username, role: 'admin', name: username };
  try { const r = PG.guardMove('OP-9', u, Object.assign({}, extra || {}), comp()); return { threw: false, r }; }
  catch (e) { return { threw: true, status: e.status, msg: String(e.message || '') }; }
};

// ===== ١) مفيش منحة ⇒ مفيش استثناء، حتى للأدمن والمالك =====
{
  // 2027-01-01 (أمر main): بعد GATE-OVERRIDE-EMPTY-IS-NOT-A-GRANT، المالك بقى **مذكور بالاسم**
  //   في زرعة `gate_override_allow` — يعني عنده منحة صريحة، مش حق تلقائي بالدور.
  //   عشان الفحص يفضل بيقيس «مفيش منحة ⇒ مفيش استثناء»، بنفضّي القايمة صريحًا هنا:
  //   القايمة [] ⇒ لا أدمن ولا مالك. (الزرعة مابتلمسش قايمة موجودة.)
  H.D.setSetting('gate_override_allow', []);
  const a = tryMove('adm', { pay_gate_override: 'سبب واضح للاستثناء' });
  const o = tryMove(OWNER_USER, { pay_gate_override: 'سبب واضح للاستثناء' });
  ok(a.threw === true && o.threw === true, '١) مفيش منحة ⇒ مفيش استثناء (لا أدمن ولا مالك تلقائي)', JSON.stringify({ adminThrew: a.threw, ownerThrew: o.threw, admin: String(a.msg).slice(0,120), owner: String(o.msg).slice(0,120) }));
  // نرجّع المالك للقايمة: الفحوص اللي بعد كده بتفترض إنه صاحب صلاحية المنح بالاسم.
  H.D.setSetting('gate_override_allow', [String(OWNER_USER).toLowerCase()]);
}

// ===== ٢) المالك يمنحها لشخص بالاسم ⇒ الاستثناء يشتغل =====
{
  let g = { ok: false };
  try { g = GO.grant({ actor: { username: OWNER_USER, role: 'admin' }, username: 'ops9', reason: 'مسؤول تشغيل مخوّل بالاستثناء' }); } catch (e) { g = { err: String(e.message || e) }; }
  const r = tryMove('ops9', { pay_gate_override: 'الشكوى اتحلت والتحصيل جاي بكرة' });
  ok(g.ok === true && r.threw === false && r.r && r.r.override === true, '٢) المالك منحها لشخص بالاسم ⇒ الاستثناء شغال', JSON.stringify({ g, r: r.msg || r.r }).slice(0, 300));
}

// ===== ٣) استثناء بلا سبب ⇒ مرفوض =====
{
  const r = tryMove('ops9', {});
  ok(r.threw === true, '٣) استثناء بلا سبب ⇒ مرفوض', JSON.stringify(r).slice(0, 250));
}

// ===== ٤) حساب تاني من غير منحة ⇒ مرفوض =====
{
  const r = tryMove('adm', { pay_gate_override: 'سبب واضح للاستثناء' });
  ok(r.threw === true, '٤) حساب تاني من غير منحة ⇒ مرفوض', JSON.stringify(r).slice(0, 250));
}

// ===== ٥) السحب ⇒ مرفوض تاني + كل استخدام مسجّل =====
{
  let rv = { ok: false };
  try { rv = GO.revoke({ actor: { username: OWNER_USER, role: 'admin' }, username: 'ops9', reason: 'انتهى سبب الاستثناء' }); } catch (e) { rv = { err: String(e.message || e) }; }
  const r = tryMove('ops9', { pay_gate_override: 'الشكوى اتحلت والتحصيل جاي بكرة' });
  ok(rv.ok === true && r.threw === true, '٥أ) بعد السحب ⇒ مرفوض تاني', JSON.stringify({ rv, r: r.msg }).slice(0, 250));

  let logs = [];
  try { logs = db.prepare("SELECT * FROM audit WHERE action='move_pay_gate_override'").all(); } catch (e) { logs = []; }
  const det = logs.map((x) => String(x.detail || '')).join(' | ');
  ok(logs.length >= 1 && /OP-9/.test(det) && /missing/.test(det) && /ops9|reason/.test(det),
    '٥ب) كل استخدام مسجّل: مين · إمتى · النقلة · المبلغ الناقص · السبب', (logs.length + ' rows :: ' + det).slice(0, 300));
}

// ===== المنح نفسه محكوم: مش أي حد يمنح، ومش بلا سبب =====
{
  let a = { ok: false }, b = { ok: false };
  try { a = GO.grant({ actor: { username: 'adm', role: 'admin' }, username: 'ops9', reason: 'محاولة من أدمن' }); } catch (e) { a = { err: String(e.message || e) }; }
  try { b = GO.grant({ actor: { username: OWNER_USER, role: 'admin' }, username: 'ops9', reason: 'لا' }); } catch (e) { b = { err: String(e.message || e) }; }
  ok(!!a.err && !!b.err, '٦) المنح بإيد المالك بس، وبسبب مكتوب', JSON.stringify({ a, b }).slice(0, 300));
}

// ===== استثناء الشركات (CLIENT_EXEMPT) ما اتغيّرش =====
{
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'paygate.js'), 'utf8');
  // 2027-01-01 (أمر main): الفحص كان بيثبّت **نص عربي مكتوب** (`EXEMPT_CLASSES = ['شركة','مصنع']`).
  //   الكود بقى بياخد القيمة من الثابت ST.CLIENT_COMPANY (GATES-ARABIC: «القيمة من الثابت مش نص») —
  //   يعني الاستثناء بقى أقوى مش أضعف، والتيست كان بيثبّت الشكل القديم.
  //   السلوك المطلوب: الشركة بتعدّي بـCLIENT_EXEMPT من الثابت.
  ok(/CLIENT_EXEMPT/.test(src) && /ST\.CLIENT_COMPANY/.test(src), '٧) استثناء الشركات في البوابة زي ما هو (من الثابت)');
  ok(/require\('\.\/gateoverride'\)\.decide/.test(src), '٨) البوابة بقت بتسأل الصلاحية الشخصية');
}

H.done();
