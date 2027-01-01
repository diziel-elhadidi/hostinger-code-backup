'use strict';
// ============================================================================
// test/WIZARD-SUBMIT-READS-MODEL-NOT-DOM.test.js — ١ يناير ٢٠٢٧
//   المعالج بيركّب **الخطوة النشطة بس** (box.replaceChildren(... activePane(step))).
//   فأي قراءة من الـDOM وقت الإرسال لحقل في خطوة مش مركّبة بترجع فاضي — وده كان سبب
//   تلات عيوب: التأمين · الدولة والمنفذ الجمركي · سطر الوزن.
//   الحارس: جسم الإرسال بيتقرا من الموديل (mv) والـDOM احتياطي — مش العكس.
//   التشغيل: node test/WIZARD-SUBMIT-READS-MODEL-NOT-DOM.test.js
// ============================================================================
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x ? ' — ' + String(x).slice(0, 260) : ''))); };

t('١) فيه موديل للمعالج', /const wizModel = Object\.create\(null\);/.test(src));
t('٢) mv بتقرا الموديل الأول والـDOM احتياطي', /const mv = \(nm, el\) => \{[\s\S]{0,220}wizModel\[nm\][\s\S]{0,120}return domV\(nm, el\);/.test(src));
t('٣) الموديل بيتحدّث مع كل إعادة رسم', /for \(const _k of Object\.keys\(_keep\)\)[\s\S]{0,160}wizModel\[_k\]/.test(src));
t('٤) الموديل بيتحدّث قبل كل تنقّل', /const snapshot = \(\) => \{\s*try \{ const _c = _captureFields\(\);[\s\S]{0,200}wizModel\[_k\]/.test(src));

// جسم الإرسال
const wizAt = src.indexOf('const requestForm = async (startStep)');
const sStart = src.indexOf('const send = async () => {', wizAt);
const sEnd = src.indexOf("api('portal/requests'", sStart);
const body = sStart >= 0 && sEnd > sStart ? src.slice(sStart, sEnd) : '';
t('٥) جسم الإرسال موجود', body.length > 500, String(body.length));
const raw = (body.match(/\bdomV\(/g) || []).length;
const viaModel = (body.match(/\bmv\(/g) || []).length;
t('٦) جسم الإرسال بيقرا من الموديل (mv)', viaModel > 0, 'mv=' + viaModel);
t('٧) مفيش قراءة domV خام في جسم الإرسال', raw === 0, 'domV=' + raw);

// الوزن كمان
t('٨) قراءة الوزن بتفضّل الموديل', /const _valOf = \(nm, el\) => \{[\s\S]{0,260}wizModel\[nm\]/.test(src));
t('٩) التأمين من الموديل مش من الـDOM', /String\(insPicked \|\| domV\('ins_type'/.test(src));
// REVIEW-SHOWS-ALL-REQUIRED (١ يناير ٢٠٢٧): نفس المرض في المراجعة — الدولة والمنفذ والحامل الجمركي
//   كانوا غايبين عنها خالص. المراجعة بقت بتقراهم من الموديل، وحارس مستقل بيعدّ الحقول الإجبارية
//   على السيرفر ويقارنها باللي ظاهر في المراجعة (test/REVIEW-SHOWS-ALL-REQUIRED.test.js).
{ const ri = src.indexOf('const reviewNodes = () => {'), rj = src.indexOf('const syncDates = ', ri);
  const review = ri > 0 && rj > ri ? src.slice(ri, rj) : '';
  t('١١) المراجعة بتقرا الدولة والمنفذ والحامل من الموديل (mv)', ['country', 'customs_port', 'customs_bearer'].every((k) => review.indexOf("mv('" + k + "'") > 0));
  t('١٢) مفيش قراءة domV للحقول الدولية في المراجعة', ['country', 'customs_port', 'customs_bearer'].every((k) => review.indexOf("domV('" + k + "'") < 0));
  t('١٣) حارس REVIEW-SHOWS-ALL-REQUIRED موجود', require('fs').existsSync(require('path').join(__dirname, 'REVIEW-SHOWS-ALL-REQUIRED.test.js'))); }

t('١٠) الحقول الدولية بتتقرا بـmv في الجسم', /mv\('country'|'country'/.test(body) || /for \(const k of \[[^\]]*'country'/.test(body));

console.log('\nWIZARD-SUBMIT-READS-MODEL-NOT-DOM: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
