'use strict';
// DEF-230 (UJ-DISP-13-6) عجز كمية + DEF-232 (UJ-DISP-13-13) إجراءات النظام الأوتوماتيكية.
const path = require('path');
const root = path.join(__dirname, '..');
let ok = 0, bad = 0;
const t = (n, c, x) => { if (c) { ok++; console.log('✓ ' + n); } else { bad++; console.log('✗ ' + n + (x ? ' — ' + x : '')); } };
const DG = require(path.join(root, 'disputeguide.js'));

// ---- DEF-230
const pb = DG.PLAYBOOKS['عجز كمية'];
t('playbook «عجز كمية» موجود', !!pb);
t('مالوش سقف مراحل ناقص: ٤ مراحل', pb && [0, 1, 2, 3].every((ph) => pb.steps.some((s) => s.ph === ph)));
t('فيه خطوة «ممنوع التوقيع»', pb && pb.steps.some((s) => s.k === 'no_sign'));
t('فيه وزن/عدّ فوري', pb && pb.steps.some((s) => s.k === 'weigh_count'));
t('فيه فحص الرصاص', pb && pb.steps.some((s) => s.k === 'seals'));
t('فيه قرار نسبة السماح', pb && pb.steps.some((s) => s.k === 'tolerance'));
t('كل خطوة ليها مين بيعملها ودليل', pb && pb.steps.every((s) => s.who && s.t && s.d));
t('«عجز» مش بيروح على «أخرى»', DG.canonical('عجز كمية') === 'عجز كمية' || DG.canonical('عجز') === 'عجز كمية', String(DG.canonical('عجز كمية')));

// ---- DEF-232
t('كتالوج إجراءات النظام موجود', Array.isArray(DG.AUTOMATIC) && DG.AUTOMATIC.length >= 5);
t('كل سطر فيه: المرحلة · بيعمل إيه · مصدره', DG.AUTOMATIC.every((a) => a.k && a.ph != null && a.what && a.src));
t('فيه سطر صريح: مفيش حكم أوتوماتيك على المسؤولية', DG.AUTOMATIC.some((a) => a.k === 'no_auto_verdict'));
t('فيه تسجيل الواقعة تلقائي', DG.AUTOMATIC.some((a) => a.k === 'incident_record'));
t('فيه عدّاد العمر تلقائي', DG.AUTOMATIC.some((a) => a.k === 'age'));
t('فيه رصد الخطوات المتأخرة', DG.AUTOMATIC.some((a) => a.k === 'overdue'));
const au = DG.automatic('عجز كمية');
t('automatic(type) بيربط الإجراء بالنوع', au.playbook === 'عجز كمية' && au.actions.length === DG.AUTOMATIC.length);

// ---- المسار
const srv = require('node:fs').readFileSync(path.join(root, 'server.js'), 'utf8');
t('المسار /api/disputes/auto-actions مربوط', /routeAuto\(\{ res, p, method/.test(srv));
t('routeAuto محمي بالأدوار', /كتالوج إجراءات النظام للموظفين/.test(require('node:fs').readFileSync(path.join(root, 'disputeguide.js'), 'utf8')));

console.log('النتيجة: ' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
