'use strict';
// DEF-029 (UJ-SEED-01) — «الزرع بيرمي DINSERT-UNKNOWN-COLUMN: العمود driver مش معرّف على trucks».
// إيه اللي بيحصل غلط: زارع البيانات (١٠٠ رحلة / ٦٠ عربية) بيرمي استثناء في أول عربية، والمعاملة
// كلها بترجع ⇒ مفيش بيانات تجريبية خالص، وأي شاشة بتتفحص على الزرع بتطلع فاضية.
// السبب: العربية مالهاش «سواق» في الموديل (السواق بيتسند على النقلة)، فتمرير driver في إدخال
// trucks بيضرب DINSERT-UNKNOWN-COLUMN.
const fs = require('fs'); const os = require('os'); const path = require('path');
const ROOT = path.join(__dirname, '..');
process.env.DATA_DIR = path.join(os.tmpdir(), 'dz-test-def029-' + process.pid);
process.env.DZ_ENVGUARD_TEST_ALLOW = '1';
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ok   ' + n); } else { fail++; console.log('  FAIL ' + n + (x === undefined ? '' : ' — got ' + JSON.stringify(x))); } };

console.log('DEF-029 — زرع البيانات: مفيش driver على العربية');

// ١) الموديل: trucks مالهاش حقل driver
const M = require(path.join(ROOT, 'meta'));
const fields = (M.entities.trucks.fields || []).map((f) => f.k || f.key || f.name);
ok('حقل driver مش موجود على trucks', !fields.includes('driver'), fields.length);

// ٢) مفيش إدخال عربية بيمرّر driver — في أي ملف زرع
const files = ['scripts/seedops.js', 'demo.js', 'seed-20-trucks.js', 'fix-test-trucks-a8d11e02.js'];
let offenders = [];
for (const f of files) {
  const p = path.join(ROOT, f); if (!fs.existsSync(p)) continue;
  const src = fs.readFileSync(p, 'utf8');
  const re = /(?:insert|ins)\(\s*'trucks'\s*,\s*(?:T\()?\s*\{([^}]*)\}/g;
  let m;
  while ((m = re.exec(src))) { if (/(^|[\s,{])driver\s*:/.test(m[1])) offenders.push(f + ': ' + m[1].slice(0, 80)); }
}
ok('مفيش إدخال trucks بيمرّر driver', offenders.length === 0, offenders);

// ٣) السواق لسه بيتسند على النقلة (المكان الصح)
const seed = fs.readFileSync(path.join(ROOT, 'scripts', 'seedops.js'), 'utf8');
ok('السواق بيتسند على النقلة', /ins\('operations'[\s\S]{0,200}driver: drivers\[/.test(seed));

// ٤) ميعاد التسليم على العرض لسه بيتحفظ (البند التاني في نفس الصف)
ok('العرض فيه ميعاد تسليم', /deliver_by: r\.promised/.test(seed));
ok('النقلة فيها delivery_date', /delivery_date: r\.delivery_date/.test(seed));

// ٥) إدخال العربية لسه فيه الحقول المطلوبة
ok('العربية فيها لوحة ونوع وحمولة ومورد', /head_plate:[\s\S]{0,200}type:[\s\S]{0,120}tons:[\s\S]{0,80}supplier:/.test(seed));

console.log('\n' + pass + ' ok / ' + fail + ' fail');
process.exit(fail ? 1 : 0);
