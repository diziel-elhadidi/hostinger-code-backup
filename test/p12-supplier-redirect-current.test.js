'use strict';
// p12-supplier-redirect-current.test.js — بند الشيت TEST-SUPPLIER-REDIRECT-STALE (P12)
// البند: فحص حماية في uj-driver-08 بيثبت إن /supplier/ ما اتغيّرش، وده بقى ٣٠٢ بعد إصلاح ٢٥ ديسمبر.
// التيست ده بيقيس السلوك الحالي بدقة (المسار + الكود + الهيدر + المدى) بدل التأكيد الفضفاض القديم.
const fs = require('node:fs'), path = require('node:path');
const SRV = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

const m = SRV.match(/\/\^\\\/supplier\(\\\/\|\$\)\/\.test\(_pu0\)\) \{ res\.writeHead\((\d+), \{ Location: '([^']+)'([^}]*)\}/);
ok(!!m, '١) لقينا تحويل /supplier/ في server.js');
ok(m && m[1] === '302', '٢) التحويل ٣٠٢ (مؤقت) — مش ٣٠١', m && m[1]);
ok(m && m[2] === '/', '٣) بيوجّه على «/» — الصفحة الرئيسية', m && m[2]);
ok(m && /X-Robots-Tag/.test(m[3]), '٤) بيحمل X-Robots-Tag (مش بيتفهرس)', m && m[3]);
ok(/\(req\.method === 'GET' \|\| req\.method === 'HEAD'\) && \/\^\\\/supplier\(\\\/\|\$\)\//.test(SRV), '٥) المقاس GET/HEAD بس وعلى /supplier و/supplier/… — مش على أي مسار فيه الكلمة');
const cnt = (SRV.match(/\^\\\/supplier\(\\\/\|\$\)\//g) || []).length;
ok(cnt === 1, '٦) قاعدة واحدة بس لـ/supplier/ — مفيش نسخة تانية بتتصارع معاها', cnt);

console.log('\np12-supplier-redirect-current: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
