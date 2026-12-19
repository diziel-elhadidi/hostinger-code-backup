'use strict';
// 2026-12-19 (أمر main): بيانات التيست في دريل بالقاعدة (dz-test-* + .drill) — قبل كده كان
// DATA_DIR بيقع على <repo>/data ويتقبل باستثناء الـCI الواسع اللي اتشال.
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('wording566-');
// 2026-12-18 (قرار main على بند ٥٦٦): فصحى في النص المطبوع — «يُحسب» · «التي تتحملها» · «خمسة عشر يومًا»
const fs = require('fs'), path = require('path');
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (e ? ' :: ' + e : '')); } };
const det = require('../detline');
const line = det.detentionLine({ bearer: 'الجهة المشغّلة', block: 6 });
ok('detention line says يُحسب', /يُحسب بلوك كامل/.test(line), line);
ok('detention line says التي تتحملها', /الجهة التي تتحملها/.test(line), line);
ok('no colloquial بیتحسب', !/بيتحسب/.test(line));
ok('no colloquial اللي بتتحملها', !/اللي بتتحملها/.test(line));
const P = require('../pricing');
const cfg = P.get();
const dtext = P.demurrageDefaultsText(cfg) || '';
ok('demurrage text spells fifteen in words', !/بعد 15 أيام/.test(dtext), dtext);
ok('demurrage text keeps 8 أيام as digits', !/بعد ثمانية أيام/.test(dtext));
console.log('\n566 wording: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
