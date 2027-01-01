'use strict';
// scripts/party-types-map.js — خريطة ترحيل أنواع الأطراف (قرار محمد ٣١/١٢/٢٠٢٦) — قراءة فقط.
//   node scripts/party-types-map.js            (تقرير: كام صف لكل نوع قديم وهيتحول لإيه)
//   node scripts/party-types-map.js --json     (نفس التقرير JSON)
// مفيش أي كتابة هنا. التحويل نفسه بيتم بسكريبت منفصل بعد موافقة محمد على الأرقام.
const path = require('node:path');
const D = require(path.join(__dirname, '..', 'db'));

// القاعدة اللي محمد وافق عليها (٣١/١٢): client_class=شركة → عميل شركة · فرد → عميل فرد ·
// «مورد» و«بروكر» → وكيل · «مالك فرد» زي ما هو.
const MAP = {
  'عميل مباشر': (r) => (String(r.client_class || '').trim() === 'فرد' ? 'عميل فرد' : 'عميل شركة'),
  'عميل باطن': (r) => (String(r.client_class || '').trim() === 'فرد' ? 'عميل فرد' : 'عميل شركة'),
  'مورد': () => 'وكيل',
  'بروكر': () => 'وكيل',
  'مالك فرد': () => 'مالك فرد',
};

function report() {
  let rows = [];
  try { rows = D.db.prepare("SELECT type, COALESCE(client_class,'') AS client_class, COUNT(*) AS n FROM parties GROUP BY type, client_class").all(); }
  catch (e) { return { error: String(e && e.message || e) }; }
  const per = {}; let total = 0;
  for (const r of rows) {
    const type = String(r.type || '');
    const f = MAP[type];
    const target = f ? f(r) : '⚠ بلا قاعدة';
    const k = type + '|' + (r.client_class || '') + '|' + target;
    per[k] = (per[k] || 0) + Number(r.n || 0);
    total += Number(r.n || 0);
  }
  const lines = Object.keys(per).sort().map((k) => {
    const [type, cc, target] = k.split('|');
    return { from: type, client_class: cc || '(فاضي)', to: target, rows: per[k] };
  });
  return { total, lines };
}

const r = report();
if (process.argv.includes('--json')) { console.log(JSON.stringify(r, null, 1)); process.exit(0); }
if (r.error) { console.error('تعذر قراءة القاعدة: ' + r.error); process.exit(2); }
console.log('إجمالي صفوف parties: ' + r.total);
console.log('النوع القديم\tclient_class\tهيتحول لـ\tعدد الصفوف');
for (const l of r.lines) console.log(l.from + '\t' + l.client_class + '\t' + l.to + '\t' + l.rows);
