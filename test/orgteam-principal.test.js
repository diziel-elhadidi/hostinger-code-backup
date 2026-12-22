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
const member = OT.permsOf(u('portal', { member: true, request: true }));
H.ok('عضو بمفاتيحه → اللي اتحط بس', member.request === true && member.approve_shipment === false, JSON.stringify({ r: member.request, a: member.approve_shipment }));

// ٢) البوابة على التشغيل: من غير علامة ترحيل مابيقومش
H.ok('من غير علامة ترحيل: assertPrincipalMigrated بيرمي', (() => { try { OT.assertPrincipalMigrated(D); return false; } catch (e) { return e.code === 'ORGTEAM_MIGRATION_MISSING'; } })(), 'مافيهاش رمي');
D.setSetting(OT.MIGRATED_KEY, { at: new Date().toISOString(), count: 0 });
H.ok('بعد العلامة: بيعدي', OT.assertPrincipalMigrated(D) === true, 'لسه بيرمي');

// ٣) الترحيل: الحساب القديم بيتحول لعضو بكل مفاتيحه (نفس السلوك)
const old = H.user('qa-ogp-old', 'portal', { email_verified: 1 });
H.db.prepare('UPDATE users SET perms=NULL WHERE id=?').run(old);
const before = OT.permsOf(H.db.prepare('SELECT * FROM users WHERE id=?').get(old));
H.ok('قبل الترحيل: مقفول (وده اللي الترحيل بيمنعه)', before.request === false, String(before.request));
const MIG = require('../ops/migrate-orgteam-principal');
const { out: planOut, LABELS } = MIG.plan(D, OT);
H.ok('الترحيل لقى الحساب محتاج تحويل', planOut.migrate.some((m) => m.id === Number(old)), JSON.stringify(planOut.migrate.map((m) => m.id)));
MIG.apply(D, OT, planOut, LABELS);
H.ok('الترحيل اشتغل وحط العلامة', OT.migrated(D) === true, 'العلامة مش موجودة');
const after = OT.permsOf(H.db.prepare('SELECT * FROM users WHERE id=?').get(old));
H.ok('بعد الترحيل: نفس السلوك القديم (كل حاجة)', after.request === true && after.approve_shipment === true, JSON.stringify({ r: after.request, a: after.approve_shipment }));
H.done();
