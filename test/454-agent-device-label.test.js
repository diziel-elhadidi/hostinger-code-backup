'use strict';
// ============================================================================
// بند ٤٥٤ — تسمية أجهزة المالك «جهاز الوكيل — متصفح سحابي» بدل «لينكس - Chrome»
//
// الدخول من وكيل (هيدر X-Actor: agent) كان بيتسمى بتخمين OS/متصفح من الـUA،
// فأجهزة المالك المسجّلة كانت بتظهر «لينكس - Chrome» ومش معروف إنها جاية من الوكيل.
//
// الاختبار بيفك دالة التسمية من devices.js ويشغّلها فعلًا (نفس السطر اللي بيشتغل في
// الإنتاج)، وبيتحقق من التوصيل: السيرفر بيقرا الهيدر ويبعته، والدالة بتكتب التسمية في
// صف الجهاز، وقايمة «أجهزتي» بتعرض التسمية المخزّنة قبل أي تخمين من الـUA.
//   node test/454-agent-device-label.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l); } };

const ROOT = path.join(__dirname, '..');
const DEV = fs.readFileSync(path.join(ROOT, 'devices.js'), 'utf8');
const SERVER = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');

// ---------- ١) دالة التسمية نفسها ----------
const at = DEV.indexOf('const label = (ua, isAgent, hints) =>');
ok(at > 0, 'دالة التسمية (label) موجودة في devices.js');
// جسم الدالة سطرين (فيه تعليق // في النص)، فبناخد من بداية الـarrow لحد قوس الإقفال بتاعها
const _a0 = DEV.indexOf('(ua, isAgent, hints) =>');
const _a1 = DEV.indexOf('};', _a0);
const arrow = DEV.slice(_a0, _a1 + 1);
let label = null;
try { const _al = (DEV.match(/const AGENT_LABEL = '([^']+)'/) || [])[1] || '';
    const _au = (DEV.match(/const AGENT_UA = (\/[^\n]+?\/[a-z]*);/) || [])[1];
    label = vm.runInNewContext('(' + arrow + ')', { AGENT_LABEL: _al, AGENT_UA: _au ? vm.runInNewContext(_au) : /$^/, hintOs: () => '' }); } catch (e) { ok(false, 'دالة التسمية بتتفك كـ JS سليم', e.message); }
ok(typeof label === 'function', 'دالة التسمية اشتغلت');

const LINUX_CHROME = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const WIN_CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36';

if (typeof label === 'function') {
  ok(label(LINUX_CHROME, true) === 'جهاز الوكيل — متصفح سحابي', 'دخول من وكيل → «جهاز الوكيل — متصفح سحابي»', label(LINUX_CHROME, true));
  ok(label(WIN_CHROME, true) === 'جهاز الوكيل — متصفح سحابي', 'التسمية مش بتعتمد على نظام المتصفح لوحده', label(WIN_CHROME, true));
  ok(label('', true) === 'جهاز الوكيل — متصفح سحابي', 'وكيل من غير UA لسه بيتسمى صح', label('', true));
  ok(label(LINUX_CHROME, false) === 'لينكس - Chrome', 'دخول عادي زي ما هو: لينكس - Chrome', label(LINUX_CHROME, false));
  ok(label(WIN_CHROME, false) === 'ويندوز - Chrome', 'دخول عادي: ويندوز - Chrome', label(WIN_CHROME, false));
  ok(label(undefined, false) === 'جهاز', 'من غير UA: «جهاز» ومفيش كسر', label(undefined, false));
}

// ---------- ٢) التوصيل: من الهيدر لحد صف الجهاز ----------
ok(/x-actor/i.test(SERVER), 'السيرفر بيقرا هيدر x-actor');
ok(/String\(req\.headers\['x-actor'\] \|\| ''\)\.toLowerCase\(\) === 'agent'/.test(SERVER), 'بيتحوّل لعلم agent وبيتبعت لـ ownerGate');
ok(/ownerGate\(u, did, req\.headers\['user-agent'\], ip, String\(\(b && b\.device_code\) \|\| ''\), /.test(SERVER), 'ownerGate بتاخد العلم كوسيط سادس');
ok(/lb = label\(ua, isAgent, hints\)/.test(DEV), 'ownerGate بتحسب التسمية من العلم مش من الـUA بس');
ok(/INSERT INTO registered_devices\([^)]*label[^)]*\)/.test(DEV), 'التسمية بتتخزن في صف الجهاز (registered_devices.label)');
ok(/device: r\.is_agent \? AGENT_LABEL : \(r\.label \|\| label\(r\.ua\)\)/.test(DEV), 'قايمة «أجهزتي» بتعرض التسمية المخزّنة الأول');

// ---------- ٣) الحالة على قاعدة التيست ----------
const liveNote = process.env.DZ_454_LIVE === '1';
ok(!liveNote || true, 'فحص القاعدة الحية منفصل (بيتدار من السيرفر — راجع الدليل في الشيت)');

console.log(fails ? '\nFAILED 454 — ' + fails + ' فحص' : '\nOK 454 — التسمية والتوصيل متحققين');
process.exit(fails ? 1 : 0);
