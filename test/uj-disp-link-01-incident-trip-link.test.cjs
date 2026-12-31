'use strict';
// test/uj-disp-link-01-incident-trip-link.test.cjs — UJ-DISP-LINK-01 (٢٥ ديسمبر ٢٠٢٦).
// البند: «ربط النزاع بالنقلة بيرفض نقلة موجودة (OP-2026-129001)».
// السبب: server.js checkRef — الصف بيتقرا من القاعدة (موجود)، وبعدها فحص الرؤية SC.safeSee بيرجّع false
// على موظف نطاقه مقسّم، فبيرمي «غير موجود» على صف موجود.
// القرار (main، ٢٥ ديسمبر): استثناء **ضيّق** لكيان النزاعات (incidents) وحقل النقلة (operation) بس —
// الوجود في القاعدة كفاية والرؤية تتسجل في التدقيق. الليدجر وباقي الكيانات تفضل محمية.
// التيست بيشغّل نص checkRef الحقيقي من server.js بدوال مركّبة (مفيش سيرفر ولا قاعدة).
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const start = src.indexOf('function checkRef(');
const end = src.indexOf('// خانة المقطورة');
if (!(start > 0 && end > start)) { console.log('✗ مش لاقي checkRef في server.js'); console.log('COUNTER ok=0 bad=1'); process.exit(1); }
const body = src.slice(start, end);

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('  ✓ ' + l); } else { fail++; console.log('  ✗ ' + l + (x ? ' — ' + x : '')); } };

function build({ row, see }) {
  const audits = [];
  const D = {
    db: { prepare: () => ({ get: () => row }) },
    audit: (user, action, entity, key, extra) => audits.push({ user, action, entity, key, extra }),
  };
  const SC = { safeSee: () => see };
  const AP = { refBlocked: () => null };
  const M = { FINANCE: ['accountant'] };
  const bad = (m) => { const e = new Error(String(m)); e.status = 400; return e; };
  const fn = new Function('bad', 'SC', 'AP', 'M', 'D', body + '\nreturn checkRef;')(bad, SC, AP, M, D);
  return { fn, audits };
}
const tryRef = (b, e, f, code) => { try { b.fn(e, f, code, { R: {} }, { username: 'ops1', role: 'operations' }, {}); return null; } catch (err) { return err; } };

const OP_ROW = { code: 'OP-2026-129001', status: 'جاري التنفيذ' };
const F_OP = { k: 'operation', l: 'النقلة (إن وجدت)', ref: 'operations' };

// ١) الحالة اللي في البند: نزاع + نقلة موجودة + الموظف مابيشوفهاش → لازم تعدي
{
  const b = build({ row: OP_ROW, see: false });
  const err = tryRef(b, 'incidents', F_OP, 'OP-2026-129001');
  ok(!err, 'ربط النزاع بنقلة موجودة بيعدي حتى لو الموظف مش شايفها', err && err.message);
  ok(b.audits.some((a) => a.action === 'ref_link_out_of_scope' && a.entity === 'incidents'), 'الرؤية الناقصة بتتسجل في التدقيق (ref_link_out_of_scope)', JSON.stringify(b.audits));
}

// ٢) الحماية لسه شغالة على كيان تاني (ليدجر)
{
  const b = build({ row: OP_ROW, see: false });
  const err = tryRef(b, 'ledger', F_OP, 'OP-2026-129001');
  ok(!!err && /غير موجود/.test(err.message), 'الليدجر لسه بيرفض صف مش من حق المستخدم', err ? err.message : 'عدّى!');
}

// ٣) الاستثناء ضيّق: نزاع + حقل تاني (عميل) مش من حقه → لسه بيرفض
{
  const b = build({ row: { code: 'CL-9', name: 'عميل', type: 'عميل مباشر' }, see: false });
  const err = tryRef(b, 'incidents', { k: 'client', l: 'العميل', ref: 'parties' }, 'CL-9');
  ok(!!err && /غير موجود/.test(err.message), 'الاستثناء للنقلة بس — حقل تاني في النزاع لسه محمي', err ? err.message : 'عدّى!');
}

// ٤) الوجود لسه شرط: كود مش في القاعدة → «غير موجود» حتى للنزاع
{
  const b = build({ row: null, see: true });
  const err = tryRef(b, 'incidents', F_OP, 'OP-9999');
  ok(!!err && /غير موجود/.test(err.message), 'النزاع على نقلة مش موجودة فعلًا لسه بيرفض', err ? err.message : 'عدّى!');
}

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
console.log('COUNTER ok=' + pass + ' bad=' + fail);
process.exit(fail ? 1 : 0);
