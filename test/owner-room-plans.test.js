'use strict';
// ============================================================================
// غرفة المالك — منطق بلوك «الخطط» (OWNER-ROOM-PLANS)
//
// بيقيس تجميع أرقام الشيت من snapshot التاب «خطة الإقفال النهائية»:
//   • عدد البنود · المقفول · المبني-مستني-إثبات · الموانع
//   • الخمس مراحل وأعدادها
//   • الأبواب (البند الكبير Y) وعدد كل باب
//   • الصفوف اللي من غير باب أو من غير عمود موانع (AB) بتتحسب «غير محدد» مش صفر
//   • snapshot الشيت الحقيقي المرفق في data/owner-room/plans.json بيتقرا ويتجمّع
//   node test/owner-room-plans.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const P = require('../ownerdash-plans');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l); } };

const ROOT = path.join(__dirname, '..');
const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'owner-room-plans.json'), 'utf8'));

// ---------- ١) تجميع على fixture معروف الأرقام ----------
const a = P.aggregate(fixture);
ok(a.totals.items === 8, 'عدد البنود = ٨', String(a.totals.items));
ok(a.totals.closed === 2, 'المقفول بدليل = ٢ (مقفول — بدليل + مقفول)', String(a.totals.closed));
ok(a.totals.built === 2, 'المبني مستني إثبات = ٢ (مش بيتحسب مقفول)', String(a.totals.built));
ok(a.totals.open === 4, 'المفتوح = ٤', String(a.totals.open));
ok(a.totals.blockers === 2, 'الموانع (AB = نعم) = ٢', String(a.totals.blockers));
ok(a.totals.blocker_unknown === 3, 'صفوف من غير AB بتتحسب «غير محدد» = ٣', String(a.totals.blocker_unknown));
ok(a.totals.pct === 25, 'نسبة الإقفال = ٢٥٪ (٢ من ٨)', String(a.totals.pct));
ok(a.totals.by_status['مفتوح'] === 3 && a.totals.by_status['مؤجل'] === 1, 'توزيع الحالات محسوب لكل حالة');

// ---------- ٢) المراحل الخمس ----------
ok(a.phases.length === 5, 'خمس مراحل بالظبط', String(a.phases.length));
const ph = Object.fromEntries(a.phases.map((x) => [x.key, x]));
ok(ph.tomorrow.total === 2 && ph.tomorrow.closed === 1 && ph.tomorrow.built === 1, 'بكرة: ٢ بند · ١ مقفول · ١ مبني');
ok(ph.this_week.total === 2 && ph.this_week.built === 1, 'الأسبوع ده: ٢ بند · ١ مبني');
ok(ph.before_launch.total === 1 && ph.before_launch.closed === 1, 'قبل الإطلاق: ١ مقفول');
ok(ph.after_launch.total === 1, 'بعد الإطلاق: ١');
ok(ph.eng_track.total === 1, 'مسار منفصل (هندسي): ١');
ok(a.phases.reduce((s, x) => s + x.total, 0) === 7, 'المراحل بتجمع ٧ (الصف «غير محدد» برّه الخمس مراحل)');

// ---------- ٣) الأبواب ----------
const doors = Object.fromEntries(a.doors.map((d) => [d.ar, d]));
ok(a.doors.length === 3, 'عدد الأبواب = ٣ (بابين + غير مصنف)', String(a.doors.length));
ok(doors['دورة حياة النقلة'].total === 3 && doors['دورة حياة النقلة'].closed === 1, 'باب «دورة حياة النقلة»: ٣ بنود · ١ مقفول');
ok(doors['العملاء وإدارة علاقتهم'].total === 3 && doors['العملاء وإدارة علاقتهم'].closed === 1, 'باب «العملاء وإدارة علاقتهم»: ٣ بنود · ١ مقفول');
ok(doors['غير مصنف'] && doors['غير مصنف'].total === 2, 'الصفوف من غير باب بتتجمّع تحت «غير مصنف» = ٢');
ok(a.doors[0].total >= a.doors[a.doors.length - 1].total, 'الأبواب مرتّبة من الأكبر للأصغر');

// ---------- ٤) snapshot الشيت الحقيقي ----------
const snapPath = path.join(ROOT, 'data', 'owner-room', 'plans.json');
ok(fs.existsSync(snapPath), 'snapshot الشيت موجود في data/owner-room/plans.json');
const snap = JSON.parse(fs.readFileSync(snapPath, 'utf8'));
const r = P.aggregate(snap);
ok(r.totals.items === 3318, 'الشيت: عدد البنود = ٣٣١٨', String(r.totals.items));
ok(r.totals.closed === 0, 'الشيت: مقفول بدليل = ٠ (كل اللي اتقدّم لسه «مبني — مستني إثبات»)', String(r.totals.closed));
ok(r.totals.built === 84, 'الشيت: مبني مستني إثبات = ٨٤', String(r.totals.built));
ok(r.phases.reduce((s, x) => s + x.total, 0) === 1753, 'الشيت: مجموع الخمس مراحل = ١٧٥٣', String(r.phases.reduce((s, x) => s + x.total, 0)));
ok(r.doors.length >= 36, 'الشيت: الأبواب ٣٦ على الأقل', String(r.doors.length));
ok(r.totals.blocker_unknown === r.totals.items, 'الشيت: عمود AB لسه مش موجود → كل الموانع «غير محدد» (مش ١٢ مخترعين)');

console.log(fails ? 'FAIL ' + fails : 'PASS');
process.exit(fails ? 1 : 0);
