'use strict';
// ============================================================================
// INFRA-MONEY-MISSING — «مسار الفلوس مش على برود» (جرد المسار)
//   الفحص ده بيثبت إن كل موديول فلوس **متوصل فعليًا** في السيرفر، مش مجرد ملف في الشجرة:
//   إما require مباشر في server.js، أو موديول متوصل في server.js بيستدعيه (زي taxclients → tax).
//   الغرض: يمنع رجوع عيب «الملف موجود والمسار مش موصّل» اللي اتكرر أكتر من مرة.
//   node test/infra-money-wiring.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const ROOT = path.join(__dirname, '..');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');

// موديولات مسار الفلوس اللي لازم تكون موصولة
const MONEY = [
  'paygate', 'payoutgate', 'paytransfer', 'collect', 'custodycap', 'depositreceipts',
  'invoices', 'journal', 'statements', 'tax', 'taxclients', 'bank', 'creditnotes',
  'payremind', 'paydemand', 'truckmoney', 'moneyguard', 'gatefail', 'warngate',
];
// السيرفر بيوصل موديولات اختيارية بـoptReq وبعضها بـrequire مع .js — الاتنين «متوصل»
const used = (src, m) => new RegExp("(?:require|optReq)\\('\\./" + m + "(?:\\.js)?'\\)").test(src);
const wired = (m) => used(SRV, m);
// «موصول» = السيرفر بيطلبه مباشرة، أو موديول السيرفر بيطلبه (خطوة واحدة) — الاتنين مسار حقيقي.
const reachable = (m) => wired(m) || fs.readdirSync(ROOT).some((g) => g.endsWith('.js') && g !== m + '.js' && used(fs.readFileSync(path.join(ROOT, g), 'utf8'), m));
const missing = MONEY.filter((m) => !reachable(m));
ok(missing.length === 0, 'INFRA-MONEY: كل موديولات الفلوس (' + MONEY.length + ') موصولة (مباشر أو خطوة)', missing.join(' · '));

// اللي مش متوصل مباشرة لازم يكون متوصل من موديول متوصل (سلسلة واحدة)
const viaChain = { taxclients: 'server', easykashfee: 'compute' };   // taxclients متوصل مباشرة في السيرفر وبيربط tax
for (const [child, parent] of Object.entries(viaChain)) {
  const parentSrc = fs.readFileSync(path.join(ROOT, (parent === 'server' ? 'server' : parent) + '.js'), 'utf8');
  ok(used(parentSrc, child), 'INFRA-MONEY: ' + child + ' موصول عبر ' + parent);
}

// كل ملف فلوس في الشجرة لازم يكون له مستهلك (مش ملف يتيم)
const orphans = [];
for (const f of fs.readdirSync(ROOT)) {
  if (!/\.js$/.test(f)) continue;
  const base = f.replace(/\.js$/, '');
  if (!/money|pay|tax|bank|invoice|journal|collect|custody|credit|settle|statement/.test(base)) continue;
  if (['server.js', 'db.js', 'meta.js', 'compute.js'].includes(f)) continue;
  if (['health-collect.js'].includes(f)) continue;   // عامل قياس بيتشغّل كعملية منفصلة بالمسار مش بـrequire
  const isUsed = used(SRV, base)
    || fs.readdirSync(ROOT).some((g) => g.endsWith('.js') && g !== f && used(fs.readFileSync(path.join(ROOT, g), 'utf8'), base));
  if (!isUsed) orphans.push(base);
}
ok(orphans.length === 0, 'INFRA-MONEY: مفيش موديول فلوس يتيم (مش بيتطلب من أي مكان)', orphans.join(' · '));

console.log('\n' + (fails ? '✗ فشل ' + fails : 'INFRA-MONEY-MISSING: جرد المسار سليم — كل موديولات الفلوس موصولة'));
process.exit(fails ? 1 : 0);
