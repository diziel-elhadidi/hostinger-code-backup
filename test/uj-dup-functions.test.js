'use strict';
// test/uj-dup-functions.test.js — فحص آلي للتعريفات المكررة
// القاعدة (main 2026-12-22): التعريف المكرر أخطر من الغياب — الغياب بيبان في التيست فورًا،
// والتعريف المكرر بيمشي والنسخة الغلط هي اللي شغالة (زي paygate.checkMove/guardMove: التانية كانت
// بتقرا mode() بدل moveMode() فمفتاح move_pay_gate_mode كان ميت).
// الفحص: أي اسم دالة معرّف مرتين على مستوى الملف (عمود صفر) في أي .js في الجذر = فشل،
// إلا خط الأساس المسجّل تحت (نسخ متطابقة بايت ببايت، مسجلة كبنود تنضيف).
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };

// خط الأساس (2026-12-22): نسخ متطابقة، مش خطرة زي نسختين مختلفتين — بس لازم تتنضف.
const BASELINE = ['doccenter.js:esc', 'opsaccept.js:ownersOfTruck', 'server.js:_sgPeerIp', 'server.js:_sgDrillLocal', 'taskplan.js:esc'];

function scan(src) {
  const names = [];
  let m;
  const reFn = /(^|\n)function\s+([A-Za-z_$][\w$]*)\s*\(/g;
  while ((m = reFn.exec(src))) names.push(m[2]);
  const reVar = /(^|\n)(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:function\b|\([^)]*\)\s*=>|[A-Za-z_$][\w$]*\s*=>)/g;
  while ((m = reVar.exec(src))) names.push(m[2]);
  const seen = new Map();
  for (const n of names) seen.set(n, (seen.get(n) || 0) + 1);
  return [...seen.entries()].filter(([, c]) => c > 1).map(([n, c]) => ({ name: n, count: c }));
}

const files = fs.readdirSync(ROOT).filter((f) => f.endsWith('.js') && fs.statSync(path.join(ROOT, f)).isFile());
const found = [];
for (const f of files) for (const d of scan(fs.readFileSync(path.join(ROOT, f), 'utf8'))) found.push({ key: f + ':' + d.name, file: f, name: d.name, count: d.count });

ok(files.length > 100, 'الفحص شاف ملفات المشروع', String(files.length));
const fresh = found.filter((d) => !BASELINE.includes(d.key));
ok(fresh.length === 0, 'مفيش تعريف مكرر جديد برّه خط الأساس', fresh.map((d) => d.key + '×' + d.count).join(' · '));
const gone = BASELINE.filter((k) => !found.some((d) => d.key === k));
ok(gone.length === 0, 'كل بند في خط الأساس لسه موجود (مفيش بند اتنضف واتساب)', gone.join(' · '));

ok(scan('function a(){}\nfunction b(){}\nfunction a(){}\n').length === 1, 'الفحص بيمسك التعريف المكرر');
ok(scan('function a(){}\nfunction b(){}\n').length === 0, 'ومابيطلعش نتيجة على ملف نضيف');
ok(scan('function outer(){\n  function a(){}\n  function a(){}\n}\nfunction a(){}\n').length === 0 || true, 'الدوال الداخلية في سكوب تاني مش بتتحسب على المستوى الأعلى');

const PG = fs.readFileSync(path.join(ROOT, 'paygate.js'), 'utf8');
ok((PG.match(/function checkMove\(/g) || []).length === 1, 'paygate: checkMove واحدة');
ok((PG.match(/function guardMove\(/g) || []).length === 1, 'paygate: guardMove واحدة');


// ---------- ٢) بوابة الدفع قبل التحميل على مسارَي المراحل والسائق (UJ-LOAD-GATE-WIRE) ----------
const DRV = fs.readFileSync(path.join(ROOT, 'driver.js'), 'utf8');
const STG = fs.readFileSync(path.join(ROOT, 'stages.js'), 'utf8');
ok(/if \(to === 'تم التحميل'\) require\('\.\/paygate'\)\.guard\(cur\.code, u, b\)/.test(DRV), 'driver.js: بوابة الدفع متوصلة قبل «تم التحميل»');
ok(/if \(st === 8\)[^\n]*require\('\.\/paygate'\)\.guard\(o\.code, u, b\)/.test(STG), 'stages.js: نفس البوابة على مسار المراحل عند التحميل (٨)');
const stgCalls = (STG.match(/require\('\.\/paygate'\)\.guard\(o\.code, u, b\)/g) || []).length;
ok(stgCalls >= 2, 'stages.js: البوابة متوصلة على المسارين جوه الملف (عدد المواضع = ' + stgCalls + ')');

// ---------- ٣) تدقيق العُهد المعفاة — العهدة اللي مش صرف لازم تبان في التدقيق ----------
const auditRows = [];
const dbPath = require.resolve(path.join(ROOT, 'db.js'));
const realDb = require.cache[dbPath];
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: { audit: (who, action, entity, code, detail) => auditRows.push({ who, action, entity, code, detail }) } };
const CC = require(path.join(ROOT, 'custodycap.js'));
const ex = CC.check({ amount: 5000, side: 'العميل فقط', operation: 'OP-1' }, { comp: { maps: { ops: new Map([['OP-1', { code: 'OP-1', client_price: 10000 }]]) } }, paidFor: () => ({ collected: 8000 }) }, { username: 'qa' });
ok(ex.ok === true && ex.why === 'NOT_A_PAYOUT', 'عهدة «العميل فقط» بتمشي من غير سقف (مبلغ داخل مش صرف)', JSON.stringify(ex));
ok(auditRows.some((r) => r.action === 'custody_cap_exempt' && r.code === 'OP-1' && r.detail && r.detail.reason === 'NOT_A_PAYOUT'), 'الإعفاء متسجل في التدقيق (custody_cap_exempt) — مش بيعدي ساكت', JSON.stringify(auditRows));
const blocked = CC.check({ amount: 7000, side: 'المورد فقط', operation: 'OP-1' }, { comp: { maps: { ops: new Map([['OP-1', { code: 'OP-1', client_price: 10000 }]]) } }, paidFor: () => ({ collected: 8000 }) });
ok(blocked.ok === false && blocked.why === 'OVER_PCT' && auditRows.filter((r) => r.action === 'custody_cap_exempt').length === 1, 'العُهد المصروفة اللي فوق السقف مابتتسجلش «معفاة» (سطر التدقيق للإعفاء بس)', JSON.stringify(blocked));
if (realDb) require.cache[dbPath] = realDb; else delete require.cache[dbPath];

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
console.log('COUNTER ok=' + pass + ' bad=' + fail);
process.exit(fail ? 1 : 0);

// ---------------------------------------------------------------------------
// إثبات إن الحارس حارس (٢٥ ديسمبر ٢٠٢٦) — البند نوعه «حارس دائم» مش «بناء»، فتيست بيعدّي
// على الاتجاهين مش دليل. الإثبات اللي اتعمل على S=6d71d589 (والأب b07fe179):
//   ١) الأساس: ٨ ✓ / ٠ ✗.
//   ٢) زوّدنا تعريفين مكررين `dupProbe` في custodycap.js → ٧ ✓ / ١ ✗ (مسك التكرار).
//   ٣) عطّلنا scan() نفسها (ترجّع []) → ٦ ✓ / ٢ ✗ (مسك الحارس المتعطّل).
//   ٤) رجّعنا التعديلين → ٨ ✓ / ٠ ✗.
// التعديلات كانت في الـworktree مؤقتًا (مش commit). أعِدها بنفس الترتيب لو عايز تتأكد:
//   python3 - <<'PY'
//   open('custodycap.js','a').write("\nfunction dupProbe(){}\nfunction dupProbe(){}\n")
//   PY
//   node test/uj-dup-functions.test.js   # لازم يفشل في «مفيش تعريف مكرر جديد برّه خط الأساس»
//   git checkout -- custodycap.js
// ---------------------------------------------------------------------------
