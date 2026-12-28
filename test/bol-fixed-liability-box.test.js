'use strict';
// BOL-FIXED-LIABILITY-BOX — قرار محمد: البوليصة تطبع نص مسؤولية واحد من الإعدادات.
// الافتراضي = النص القديم بالحرف (مفيش تغيير سلوك)، وأي تعديل في الإعداد بيغيّر المطبوع.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const DIR = path.join(os.homedir(), '.dz-test-bolcap');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) { }
const ROOT = path.join(__dirname, '..');
let ok = 0, bad = 0;
const t = (n, c, x) => { if (c) { ok++; console.log('✓ ' + n); } else { bad++; console.log('✗ ' + n + (x ? ' :: ' + String(x).slice(0, 180) : '')); } };
let src = ''; try { src = fs.readFileSync(path.join(ROOT, 'bol.js'), 'utf8'); } catch (e) { }
t('BOL-FIXED-LIABILITY-BOX · ملف البوليصة موجود', !!src, 'bol.js مش موجود');
const TITLE = 'قبل التوقيع — حدود مسؤولية ديزل';
const n = (src.match(/قبل التوقيع — حدود مسؤولية ديزل/g) || []).length;
t('BOL-FIXED-LIABILITY-BOX · الصندوق اتشال من جسم البوليصة وبقى دالة', /function liabilityCap\(\)/.test(src) && /\$\{liabilityCap\(\)\}/.test(src) && n === 2, 'عدد مرات النص ' + n + ' (المتوقع ٢: ثابت العنوان + النص الافتراضي)');
t('BOL-FIXED-LIABILITY-BOX · نص المسؤولية بيتقرا من الإعدادات', /bol_liability_text/.test(src) && /getSettings\(\)/.test(src), null);
let B = null; try { B = require('../bol'); } catch (e) { }
const cap = (B && B.liabilityCap) || null;
t('BOL-FIXED-LIABILITY-BOX · الدالة متصدّرة للاستخدام', typeof cap === 'function', B ? Object.keys(B).slice(0, 12) : 'bol.js مش بيتحمّل');
if (typeof cap === 'function') {
  const def = cap();
  t('BOL-FIXED-LIABILITY-BOX · الافتراضي فيه النص القديم بالحرف', def.includes('ديزل وسيط نقل بري وليست ناقلًا') && def.includes('ولا يسري أي حد للمسؤولية'), def.slice(0, 160));
  const D = require('../db');
  try { D.setSetting('bol_liability_text', 'نص مسؤولية جديد للاختبار'); } catch (e) { }
  const changed = cap();
  t('BOL-FIXED-LIABILITY-BOX · تغيير الإعداد بيغيّر النص المطبوع', changed.includes('نص مسؤولية جديد للاختبار') && !changed.includes('وليست ناقلًا'), changed.slice(0, 160));
}
console.log('\nالنتيجة: نجح ' + ok + ' · فشل ' + bad);
process.exit(bad ? 1 : 0);
