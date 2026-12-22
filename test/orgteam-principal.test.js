'use strict';
// test/orgteam-principal.test.js — ORGTEAM-PRINCIPAL (٢٢ ديسمبر ٢٠٢٦)
// القاعدة القديمة: member !== true = كل الصلاحيات. النتيجة: أي حساب مش متسجل كعضو بياخد كل حاجة،
// وأي قيود مكتوبة على حساب مش عضو كانت بتتجاهل بصمت.
const H = require('./_evharness').boot('ogp');
const OT = require('../orgteam');
const D = H.D;

const u = (role, perms) => ({ id: 1, username: 'x', role, perms: perms == null ? null : JSON.stringify(perms) });

// ١) القاعدة الجديدة
const portalNull = OT.permsOf(u('portal', null));
H.ok('portal بـperms=null → مش principal (مقفول)', portalNull.member === false && portalNull.request === false, JSON.stringify({ m: portalNull.member, r: portalNull.request }));
const ownerRole = OT.permsOf(u('owner', null));
H.ok('دور owner → principal (كل حاجة)', ownerRole.request === true, String(ownerRole.request));
const ownerKey = OT.permsOf(u('portal', { owner: true }));
H.ok('perms.owner === true → principal', ownerKey.request === true, String(ownerKey.request));
// ٢٢ ديسمبر ٢٠٢٦ (ORGTEAM-TIGHTEN): حساب البوابة بياخد سقف دوره من partyroles — لازم طرف حقيقي.
// من غير طرف الحساب مقفول بالكامل، وده الفحص اللي بعده.
D.db.prepare("INSERT INTO parties(code,name,type) VALUES('CD-OGP','عميل تجريبي','عميل مباشر')").run();
H.ok('حساب بوابة من غير طرف → مقفول', OT.permsOf(u('portal', { member: true, request: true })).request === false, 'لسه فاتح');
const member = OT.permsOf({ id: 1, username: 'x', role: 'portal', party: 'CD-OGP', perms: JSON.stringify({ member: true, request: true }) });
H.ok('عضو بوابة على طرف عميل: بيطلب بس (السقف من مصفوفة الدور)', member.request === true && member.approve_shipment === false, JSON.stringify({ r: member.request, a: member.approve_shipment }));

// ٢) البوابة على التشغيل: من غير علامة ترحيل مابيقومش
H.ok('من غير علامة ترحيل: assertPrincipalMigrated بيرمي', (() => { try { OT.assertPrincipalMigrated(D); return false; } catch (e) { return e.code === 'ORGTEAM_MIGRATION_MISSING'; } })(), 'مافيهاش رمي');
D.setSetting(OT.MIGRATED_KEY, { at: new Date().toISOString(), count: 0 });
H.ok('بعد العلامة: بيعدي', OT.assertPrincipalMigrated(D) === true, 'لسه بيرمي');

// ٣) الترحيل: الحساب القديم بيتحول لعضو بكل مفاتيحه
// ٢٢ ديسمبر ٢٠٢٦: حساب بوابة من غير طرف مقفول تمامًا (السقف من مصفوفة الدور)،
// فحساب «قبل الترحيل» من غير طرف، والحساب اللي بنقيس عليه بعد الترحيل مربوط بطرف عميل.
const old = H.user('qa-ogp-old', 'portal', { email_verified: 1 });
H.db.prepare('UPDATE users SET perms=NULL WHERE id=?').run(old);
const before = OT.permsOf(H.db.prepare('SELECT * FROM users WHERE id=?').get(old));
H.ok('قبل الترحيل: مقفول (وده اللي الترحيل بيمنعه)', before.request === false, String(before.request));
const old2 = H.user('qa-ogp-old2', 'portal', { email_verified: 1 });
H.db.prepare('UPDATE users SET perms=NULL, party=? WHERE id=?').run('CD-OGP', old2);
const MIG = require('../ops/migrate-orgteam-principal');
const { out: planOut, LABELS } = MIG.plan(D, OT);
H.ok('الترحيل لقى الحسابين محتاجين تحويل', planOut.migrate.some((m) => m.id === Number(old)) && planOut.migrate.some((m) => m.id === Number(old2)), JSON.stringify(planOut.migrate.map((m) => m.id)));
MIG.apply(D, OT, planOut, LABELS);
H.ok('الترحيل اشتغل وحط العلامة', OT.migrated(D) === true, 'العلامة مش موجودة');
const after = OT.permsOf(H.db.prepare('SELECT * FROM users WHERE id=?').get(old2));
// بعد التشديد السقف بقى من الدور: العميل بيطلب، approve_shipment سلطة تشغيل ومش بتوصله.
H.ok('بعد الترحيل: الحساب على طرف عميل لسه بيطلب، وapprove_shipment سقفها الدور', after.request === true && after.approve_shipment === false, JSON.stringify({ r: after.request, a: after.approve_shipment }));
H.done();
