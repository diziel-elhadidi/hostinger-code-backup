'use strict';
// ============================================================================
// test/PAYGATE-OVERRIDE-NO-SCOPE-NO-AUDIT.test.js
// العيب: تجاوز بوابة الدفع كان ممكن من غير صلاحية مخصّصة، ومن غير أثر تدقيق.
// القاعدة (أمر ٢٧٧): مفيش صلاحية تلقائية لأي دور — لا أدمن ولا مالك.
//   لازم صف منحة صريح في caps، وسبب مكتوب ٥ حروف على الأقل، وكل استخدام مسجّل.
// الفحص سلوكي: بننادي `gateoverride.decide` و`paygate.guard` نفسهم على مستخدمين
//   حقيقيين وبنقيس القرار + صف التدقيق في قاعدة البيانات.
//   node test/PAYGATE-OVERRIDE-NO-SCOPE-NO-AUDIT.test.js
// ============================================================================
const { boot } = require('./_evharness');
const H = boot('paygate-ovr');
const ok = H.ok;
const GO = require('../gateoverride');
const D = H.D;

const adminId = H.user('qa-ovr-admin', 'admin');
const financeId = H.user('qa-ovr-fin', 'fin_mgr');
const U = (id, name, role) => ({ id: id, username: name, name: name, role: role });
const admin = U(adminId, 'qa-ovr-admin', 'admin');
const fin = U(financeId, 'qa-ovr-fin', 'fin_mgr');

const R = { ok: false, why: 'BALANCE_OPEN', required: 1000, collected: 400, missing: 600, cur: 'EGP', pct: 40 };

// (١) مفيش صلاحية تلقائية — لا أدمن ولا مدير مالي
ok(GO.has(admin) === false, 'الأدمن بلا منحة صريحة = مالوش صلاحية التجاوز', GO.has(admin));
ok(GO.has(fin) === false, 'المدير المالي بلا منحة صريحة = مالوش صلاحية التجاوز', GO.has(fin));
const d1 = GO.decide(admin, { pay_gate_override: 'سبب مكتوب كفاية' }, 'OP-1', R);
ok(d1.ok === false && d1.allowed === false, 'التجاوز بيترفض من غير منحة صريحة', JSON.stringify(d1));

// (٢) منحة صريحة بالاسم ⇒ مسموح، بس بشرط سبب مكتوب
D.db.prepare("INSERT INTO caps (subject, cap, granted_by, granted_at, expires_at, revoked_at, note) VALUES (?,?,?,?,NULL,NULL,?)").run('qa-ovr-fin', GO.CAP, 'owner', new Date().toISOString(), 'اختبار');
ok(GO.has(fin) === true, 'بعد منحة صريحة بالاسم: الصلاحية بقت موجودة', GO.has(fin));
const d2 = GO.decide(fin, { pay_gate_override: 'سبب مكتوب كفاية' }, 'OP-1', R);
ok(d2.ok === true && d2.allowed === true, 'المنحة الصريحة + سبب مكتوب = التجاوز مسموح', JSON.stringify(d2));

// (٣) السبب إلزامي: قصير أو فاضي ⇒ رفض
const d3 = GO.decide(fin, { pay_gate_override: 'اب' }, 'OP-1', R);
ok(d3.ok === false && d3.allowed === true, 'سبب أقصر من ٥ حروف = مرفوض (الصلاحية موجودة بس السبب ناقص)', JSON.stringify(d3));
const d4 = GO.decide(fin, {}, 'OP-1', R);
ok(d4.ok === false, 'تجاوز بلا سبب خالص = مرفوض', JSON.stringify(d4));

// (٤) كل استخدام بيتسجل في التدقيق — مين · النقلة · المبلغ الناقص · السبب
const before = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='move_pay_gate_override'").get().c;
const d5 = GO.decide(fin, { pay_gate_override: 'عميل كبير ووعد بالتحصيل' }, 'OP-OVR-9', R);
if (d5.ok && typeof d5.log === 'function') d5.log();
const after = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='move_pay_gate_override'").get().c;
ok(Number(after) === Number(before) + 1, 'التجاوز الناجح بيكتب صف تدقيق واحد', JSON.stringify({ before: before, after: after }));
const row = D.db.prepare("SELECT user, action, code, detail FROM audit WHERE action='move_pay_gate_override' ORDER BY id DESC LIMIT 1").get() || {};
const det = (() => { try { return JSON.parse(row.detail || '{}'); } catch (e) { return {}; } })();
ok(row.code === 'OP-OVR-9', 'التدقيق مسجّل على النقلة الصح', row.code);
ok(Number(det.missing) === 600, 'التدقيق فيه المبلغ الناقص الفعلي', JSON.stringify(det).slice(0, 160));
ok(String(det.reason || '').length >= 5, 'التدقيق فيه السبب المكتوب', det.reason);
ok(String(det.by_user || '') === 'qa-ovr-fin', 'التدقيق فيه مين عمل التجاوز', det.by_user);

// (٥) السحب: مش أي أدمن — لازم اللي اسمه في قايمة الاستثناء (بالإسم مش بالدور)
let denied = null; try { GO.revoke({ actor: admin, username: 'qa-ovr-fin', reason: 'محاولة سحب من أدمن عادي' }); } catch (e) { denied = e; }
ok(!!denied && Number(denied.status) === 403, 'أدمن عادي مايقدرش يسحب الاستثناء (٤٠٣)', denied && denied.message);
const owner = { username: 'melhadidi', name: 'محمد', role: 'admin' };
let revoked = null; try { revoked = GO.revoke({ actor: owner, username: 'qa-ovr-fin', reason: 'اختبار سحب الاستثناء' }); } catch (e) { revoked = { error: e && e.message }; }
ok(revoked && revoked.ok === true, 'المالك بالاسم بيسحب الاستثناء', JSON.stringify(revoked));
ok(GO.has(fin) === false, 'بعد السحب: الصلاحية اتشالت (مفيش بقايا)', GO.has(fin));
const rev = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='gate_override_revoke'").get().c;
ok(Number(rev) >= 1, 'السحب نفسه مسجّل في التدقيق', rev);

H.done();
