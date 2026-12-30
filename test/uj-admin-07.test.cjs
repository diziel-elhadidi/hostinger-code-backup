'use strict';
// needs: empty-db — التيست بيفترض قاعدة فاضية (بيانات البذر من القاعدة الحقيقية بتخليه يفشل في الران الكامل).
// test/uj-admin-07.test.cjs — بند UJ-ADMIN-07: «النسخ الاحتياطي — حالة النسخ المحلية والسحابية».
// العيب الحي: شاشة #/backup كانت بتقول «تعذر قراءة الحالة: التعديل مقفول» و«محتاج منحة من المالك (٣٠ يوم)».
// السبب الأول: الكارت بيقرا الحالة بـPOST action=status → بوابة «التعديل مقفول» (428) قبل أي حاجة.
// السبب التاني: مسار /api/backup-x كان بيرفض أي حد غير المالك حتى في القراءة، ومنحة IT «backup» مكانت بتعدي.
const H = require('./_uj-backup-helper.cjs');
const { D, cleanup } = H.boot('uj-admin-07');
const { ok, done } = H.mk();
const BX = require('../backupx');
const st = BX.status();

// ١) الحالة بتحتوي المحلي والسحابي
ok(st && Array.isArray(st.files), 'الحالة فيها قايمة النسخ المحفوظة (محلي)', typeof st);
ok(st && st.files_total_bytes != null && st.db_bytes != null, 'الحالة فيها أحجام (النسخ والقاعدة)', JSON.stringify({ f: st.files_total_bytes, d: st.db_bytes }));
ok(st && Array.isArray(st.dests) && st.dests.some((d) => d.id === 'server') && st.dests.some((d) => d.id === 'drive'), 'الحالة فيها الوجهات: السيرفر (محلي) ودرايف (سحابي)', JSON.stringify(st.dests));
ok(st && st.last_saved !== undefined, 'الحالة فيها آخر نسخة محفوظة', String(st.last_saved));

// ٢) المسار: القراءة مش محتاجة مهمة، والكتابة لسه للمالك
const src = H.read('server.js');
const blk = src.split("p[0] === 'backup-x'")[1].split("p[0] === 'accounts-import'")[0] || '';
ok(/_bxRead/.test(blk) && /itperms'\)\.has\(u, 'backup'\)/.test(blk), 'القراءة بتقبل منحة IT «backup» مش المالك بس', '');
ok(/method !== 'GET' && !BX\.isOwner\(u\)/.test(blk), 'الكتابة (نسخة/حذف/استرجاع/تنزيل) لسه للمالك بس', '');
ok(/method === 'GET'\)\s*\{\s*const st0 = BX\.status\(\)/.test(blk), 'GET بيرجّع الحالة من غير أي كتابة', '');

// ٣) الشاشة: القراءة بـGET مش POST
const app = H.read('public/app.js');
ok(/apiGet\('backup-x'\)/.test(app), 'كارت النسخ الاحتياطي بيقرا الحالة بـGET', '');
ok(!/api\('backup-x\/now', \{ action: 'status' \}\)/.test(app), 'مفيش قراءة حالة بـPOST (اللي كانت بترجع 428 «التعديل مقفول»)', '');

console.log('');
process.exit(done() ? 1 : 0);
