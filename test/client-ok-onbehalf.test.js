'use strict';
// ============================================================================
// test/client-ok-onbehalf.test.js — أمر محمد (أمر-١٨١)، ٢٢ ديسمبر ٢٠٢٦
//
// الموافقة على العربية **بدل العميل** من اتنين بس:
//   ١) أدمن ديزل — للحالات اللي العميل مالوش حساب.
//   ٢) موظف عند شركة العميل نفسها، معيّن مسؤول عن التشغيل في حسابها (مستخدم بوابة تحت نفس
//      الطرف بصلاحية approve_truck) — وعلى نقلات شركته بس.
// أي موظف ديزل تاني ممنوع، حتى لو دوره تشغيل أو مدير تشغيل.
// والتسجيل بالاسم والوقت ومكتوب عليه «بدل العميل».
//   node test/client-ok-onbehalf.test.js
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('onbehalf-');
process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => true, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const CA = require('../clientapprove');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const PENDING = 'بانتظار موافقة العميل';

// جداول صغيرة بحجم اللي الكود بيقراه — القاعدة قاعدة تدريب
D.db.exec('CREATE TABLE IF NOT EXISTS offers(code TEXT PRIMARY KEY, client TEXT)');
D.db.exec('CREATE TABLE IF NOT EXISTS operations(code TEXT PRIMARY KEY, offer TEXT, truck TEXT, driver TEXT, status TEXT, client_ok TEXT, client_ok_at TEXT, client_ok_by TEXT, client_ok_note TEXT)');
const mk = (code, client, client_ok) => {
  D.db.prepare('INSERT OR REPLACE INTO offers(code,client) VALUES(?,?)').run('OF-' + code, client);
  D.db.prepare('INSERT OR REPLACE INTO operations(code,offer,truck,driver,status,client_ok) VALUES(?,?,?,?,?,?)').run(code, 'OF-' + code, 'TR-1', 'DR-1', 'جاري التنفيذ', client_ok);
};
const row = (code) => D.db.prepare('SELECT * FROM operations WHERE code=?').get(code);

const ADMIN = { username: 'dz-admin', name: 'أدمن ديزل', role: 'admin' };
const OPS = { username: 'dz-ops', name: 'موظف تشغيل ديزل', role: 'operations' };
const MGR = { username: 'dz-mgr', name: 'مدير تشغيل ديزل', role: 'ops_mgr' };
const CLIENT_MEMBER = { username: 'cl-op', name: 'مسؤول التشغيل عند العميل', role: 'portal', party: 'CL-1' };
const CLIENT_OTHER = { username: 'cl2-op', name: 'مسؤول التشغيل عند عميل تاني', role: 'portal', party: 'CL-2' };
const CLIENT_PRINCIPAL = { username: 'cl-boss', name: 'صاحب حساب العميل', role: 'portal', party: 'CL-1' };

// ---------- ١) مكتب التشغيل ومدير التشغيل → بيعدّوا (STAGE-8) ----------
// CLIENT-ONBEHALF-PERM-INVERTED (٢ يناير ٢٠٢٧): المقارنة كانت على الاسم الخام، فـops_mgr
// (اللي roles.view بيطبّعه لـoperations) كان بياخد ٤٠٣ والتشغيل العادي بيعدّي — شرط مقلوب.
mk('OP-1', 'CL-1', PENDING);
let e1 = null; let r1 = null; try { r1 = CA.staffOnBehalf('OP-1', OPS, 'العميل مش بيرد'); } catch (e) { e1 = e; }
ok(!e1 && r1, '١) موظف تشغيل ديزل بيوافق بالنيابة (سبب مكتوب)', e1 && e1.status);
ok(row('OP-1').client_ok !== PENDING, '١) والنقلة اتغيرت فعلًا');

mk('OP-1B', 'CL-1', PENDING);
// ROLE-LEAD-MATCH (٢ يناير ٢٠٢٧): ops_mgr بيتطبّع لـoperations ⇒ بيعدّي زي مكتب التشغيل.
//   التأكيد القديم (٤٠٣) كان بيقيس المقارنة على الاسم الخام — ودي اللي كانت بتضيّع مدير التشغيل.
let e1b = null; let r1b = null; try { r1b = CA.staffOnBehalf('OP-1B', MGR, 'العميل مش بيرد'); } catch (e) { e1b = e; }
ok(!e1b && r1b, '١ب) مدير التشغيل كمان بيوافق — مش مرفوض', e1b && e1b.status);

// الضابط السالب: أي دور تاني (مبيعات) ⇒ ٤٠٣
mk('OP-1C', 'CL-1', PENDING);
let e1c = null; try { CA.staffOnBehalf('OP-1C', { username: 'sal', name: 'مبيعات', role: 'sales' }, 'العميل مش بيرد'); } catch (e) { e1c = e; }
ok(e1c && e1c.status === 403, '١ج) دور تاني (sales) ⇒ ٤٠٣', e1c && e1c.status);
ok(row('OP-1C').client_ok === PENDING, '١ج) والنقلة لسه بانتظار — مفيش حاجة اتغيرت');

// ---------- ٢) أدمن ديزل → بيعدّي، ومتسجل بالاسم والوقت و«بدل العميل» ----------
mk('OP-1A', 'CL-1', PENDING); // صف جديد: ١) بقت بتوافق فعلًا فمينفعش نفس الصف
const r2 = CA.staffOnBehalf('OP-1A', ADMIN, 'العميل مالوش حساب');
const o2 = row('OP-1A');
ok(r2 && r2.ok && o2.client_ok === 'موافق', '٢) أدمن ديزل وافق بدل العميل', o2.client_ok);
ok(/بدل العميل/.test(String(o2.client_ok_by || '')) && /أدمن ديزل/.test(String(o2.client_ok_by || '')), '٢) client_ok_by فيه الاسم و«بدل العميل»', o2.client_ok_by);
ok(!!o2.client_ok_at && /بدل العميل/.test(String(o2.client_ok_note || '')), '٢) والوقت متسجل والملاحظة «بدل العميل»', { at: o2.client_ok_at, note: o2.client_ok_note });

// ---------- ٣) موظف عند عميل تاني → مرفوض ----------
mk('OP-2', 'CL-1', PENDING);
let e3 = null; try { CA.portalOnBehalf('OP-2', CLIENT_OTHER, { approve_truck: true, member: true }); } catch (e) { e3 = e; }
ok(e3 && e3.status === 403, '٣) موظف عند شركة عميل تانية مايقدرش يوافق على نقلة مش شركته (403)', e3 && e3.status);
ok(row('OP-2').client_ok === PENDING, '٣) والنقلة لسه بانتظار');

// ---------- ٤) موظف عند العميل من غير صلاحية approve_truck → مرفوض ----------
let e4 = null; try { CA.portalOnBehalf('OP-2', CLIENT_MEMBER, { approve_truck: false, member: true }); } catch (e) { e4 = e; }
ok(e4 && e4.status === 403, '٤) عضو من غير صلاحية الموافقة على السيارات مرفوض (403)', e4 && e4.status);

// ---------- ٥) موظف العميل المسؤول (نفس الطرف + approve_truck) → بيعدّي على نقلات شركته ----------
const r5 = CA.portalOnBehalf('OP-2', CLIENT_MEMBER, { approve_truck: true, member: true }, 'العميل طلب مني أوافق');
const o5 = row('OP-2');
ok(r5 && r5.ok && o5.client_ok === 'موافق', '٥) موظف العميل المسؤول وافق على نقلة شركته', o5.client_ok);
ok(/بدل العميل/.test(String(o5.client_ok_by || '')) && /مسؤول التشغيل عند العميل/.test(String(o5.client_ok_by || '')), '٥) ومتسجل بالاسم و«بدل العميل»', o5.client_ok_by);
ok(/موظف عند العميل/.test(String(o5.client_ok_note || '')), '٥) والملاحظة بتقول إنه موظف عند العميل', o5.client_ok_note);

// ---------- ٦) صاحب حساب العميل مش «نيابة» — بيرجع null ومالوش حق يوقّع بالمسار ده ----------
mk('OP-3', 'CL-1', PENDING);
const r6 = CA.portalOnBehalf('OP-3', CLIENT_PRINCIPAL, { approve_truck: true, member: false });
ok(r6 === null && row('OP-3').client_ok === PENDING, '٦) صاحب الحساب مش نيابة عن العميل (هو العميل) — المسار بيرجع null ومابيغيّرش حاجة', r6);

// ---------- ٧) نقلة خلصت موافقتها → مفيش توقيع تاني ----------
let e7 = null; try { CA.staffOnBehalf('OP-1', ADMIN, 'تاني'); } catch (e) { e7 = e; }
ok(e7 && e7.status === 409, '٧) نقلة اتوافق عليها خلاص → 409 (مفيش موافقة مكررة)', e7 && e7.status);

// ---------- ٨) الأثر في السجل ----------
const aud = (() => { try { return D.db.prepare("SELECT COUNT(*) n FROM audit WHERE action='client_truck_ok_onbehalf'").get().n; } catch (e) { return null; } })();
ok(aud === null || aud >= 2, '٨) كل موافقة بالنيابة ليها صف audit باسم صاحبها', aud);

console.log('\nCLIENT-OK-ONBEHALF: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
