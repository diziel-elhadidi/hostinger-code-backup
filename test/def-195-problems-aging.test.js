'use strict';
// DEF-195 — تقرير أعمار المشاكل: فاتحة من كام يوم · مستنية مين · نوعها.
const path = require('path');
const root = path.join(__dirname, '..');
let ok = 0, bad = 0;
const t = (n, c, x) => { if (c) { ok++; console.log('✓ ' + n); } else { bad++; console.log('✗ ' + n + (x ? ' — ' + x : '')); } };
const PA = require(path.join(root, 'problemsaging.js'));

const c = {
  today: '2026-12-31',
  R: {
    incidents: [
      { code: 'IC-1', status: 'مفتوح', type: 'تلف بضاعة', date: '2026-12-20', operation: 'OP-9', owner_name: 'سامي', severity: 'عالية' },
      { code: 'IC-2', status: 'تحت المعالجة', type: 'تأخير', date: '2026-12-29', operation: 'OP-10', owner_name: '' },
      { code: 'IC-3', status: 'تم الحل', type: 'تأخير', date: '2026-12-01', operation: 'OP-11', owner_name: 'سامي' },
      { code: 'IC-4', status: 'مغلق بدون حل', type: 'أخرى', date: '2026-12-02', operation: '' },
    ],
    shortages: [
      { code: 'SH-1', status: 'بانتظار القرار', date: '2026-12-21', operation: 'OP-12' },
      { code: 'SH-2', status: 'معتمد', date: '2026-12-01', operation: 'OP-13' },
    ],
  },
};

const rep = PA.report(c);
t('المفتوح بس هو اللي بيظهر (٤ صفوف → ٣)', rep.count === 3, String(rep.count));
t('المغلق مستبعد', !rep.rows.some((r) => r.code === 'IC-3' || r.code === 'IC-4'));
t('العمر بالأيام: IC-1 = ١١ يوم', rep.rows.find((r) => r.code === 'IC-1').days === 11, String(rep.rows.find((r) => r.code === 'IC-1').days));
t('العمر: SH-1 = ١٠ أيام', rep.rows.find((r) => r.code === 'SH-1').days === 10);
t('مستنية مين: IC-1 = سامي', rep.rows.find((r) => r.code === 'IC-1').waiting_on === 'سامي');
t('مستنية مين: IC-2 = مش مسند لحد', rep.rows.find((r) => r.code === 'IC-2').waiting_on === 'مش مسند لحد');
t('مستنية مين: عجز = قرار الإدارة', rep.rows.find((r) => r.code === 'SH-1').waiting_on === 'قرار الإدارة');
t('النوع موجود على كل صف', rep.rows.every((r) => typeof r.kind === 'string' && r.kind));
t('مرتّب بالأقدم أول', rep.rows[0].code === 'IC-1', rep.rows[0].code);
t('الإجمالي بالنوع', rep.by_type['نزاع/حادثة'] === 2 && rep.by_type['عجز'] === 1);
t('الأقدم في الملخص', rep.oldest.code === 'IC-1' && rep.oldest.days === 11);
t('تاريخ مقطوع = عمر null مش صفر', PA.days('', '2026-12-31') === null);

// المسار مربوط
const srv = require('node:fs').readFileSync(path.join(root, 'server.js'), 'utf8');
t('المسار /api/problems-aging موجود', /p\[0\] === 'problems-aging'/.test(srv));
t('المسار محمي بالأدوار', /تقرير أعمار المشاكل للتشغيل والإدارة والحسابات/.test(srv));
t('المسار بيرجّع report من problemsaging', /require\('\.\/problemsaging'\)\.report\(K\.computeAll\(\)\)/.test(srv));

console.log('النتيجة: ' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
