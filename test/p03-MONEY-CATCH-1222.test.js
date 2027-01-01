'use strict';
// MONEY-CATCH-1222 — فشل قراءة نسب توزيع النقلة كان بيرجّع null بصمت فيتوزّع بنسب الإعدادات.
// التيست بينادي invoicesplit.resolveOrThrow الحقيقية بتبعية بتفشل.
const DIR = require('./_drill').mk('p03split-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('p03split');
const S = require('../invoicesplit');

// (١) tripsplit بيرمي → لازم يرمي SPLIT_UNRESOLVED مش يرجّع null
let e1 = null;
try { S.resolveOrThrow('OP-P03', { tripsplit: { resolve() { throw new Error('db down'); } } }); } catch (e) { e1 = e; }
H.ok(!!e1 && e1.code === 'SPLIT_UNRESOLVED', 'MONEY-CATCH-1222: فشل قراءة نسب النقلة بيرمي SPLIT_UNRESOLVED', e1 && (e1.code + ' ' + e1.message));
H.ok(/مش هنستخدم نسب الإعدادات/.test(String(e1 && e1.message)), 'MONEY-CATCH-1222: الرسالة بتقول صريح إنه مش هيستعمل نسب الإعدادات', e1 && e1.message);

// (٢) رجعت فاضية → SPLIT_EMPTY
let e2 = null;
try { S.resolveOrThrow('OP-P03', { tripsplit: { resolve() { return null; } } }); } catch (e) { e2 = e; }
H.ok(!!e2 && e2.code === 'SPLIT_EMPTY', 'MONEY-CATCH-1222: نتيجة فاضية بتوقف الحساب (SPLIT_EMPTY)', e2 && e2.code);

// (٣) نسب النقلة موجودة → override حقيقي بالمبالغ
const ov = S.resolveOrThrow('OP-P03', { tripsplit: { resolve() { return { source: 'trip', pct: { admin_fee_pct: 0.05, diesel_margin_pct: 0.07, agent_commission_pct: 0.02 } }; } } });
H.ok(ov && ov.admin_pct === 0.05 && ov.comm_pct === 0.07 && ov.agent_pct === 0.02, 'MONEY-CATCH-1222: نسب النقلة بتتحول لـoverride بالحرف', JSON.stringify(ov));

// (٤) نسب الإعدادات (مش نقلة) → مفيش override، ومفيش رمي
const none = S.resolveOrThrow('OP-P03', { tripsplit: { resolve() { return { source: 'settings' }; } } });
H.ok(none === null, 'MONEY-CATCH-1222: مصدر الإعدادات مابيديش override (ومش بيرمي)', JSON.stringify(none));

H.done();
