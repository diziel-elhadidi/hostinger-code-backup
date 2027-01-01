'use strict';
// ============================================================================
// test/BOL-COPIES-SIX-PROOF.test.js — البند: BOL-COPIES-SIX-PROOF
//   الست نسخ من نفس البوليصة: عميل · ناقل · وكيل · ستاف · ديزل الداخلية · مستلم —
//   كل واحدة بكودها الصح ولونها، وسطر «إداري ٣٪» في الداخلية بس.
//   node test/BOL-COPIES-SIX-PROOF.test.js
// ============================================================================
const N = require('./_named')('BOL-COPIES-SIX-PROOF');
const D = N.boot();
const B = N.req('bol');
// ١ يناير ٢٠٢٧: سطر الإداري بيتحسب من القاعدة على نقلة حقيقية (bol.js:437) — الفيكستشر بيزرع نقلة
//   بدل ما يعتمد على snapshot صناعي (اللي كان بيخلي السطر مايطلعش على الداخلية).
D.db.prepare("INSERT OR REPLACE INTO operations(code,offer,cargo,tons,c_rate,s_rate,status,start_date,is_test) VALUES(?,?,?,?,?,?,?,?,1)").run('OP-SIX-1','OF-SIX','حديد',20,52000,47000,'جاري التنفيذ','2026-12-30');

const WANT = [
  ['client', 'BOL-C-v1', 'نسخة العميل', '#1f2a44'],
  ['carrier', 'BOL-S-v1', 'المشغّلة', '#F5B301'],
  ['agent', 'BOL-A-v1', 'الوكيل', '#8E44AD'],
  // ١ يناير ٢٠٢٧: المصطلح المعتمد «نسخة الموظف» (bol.js:754) بعد توحيد المصطلحات
  ['staff', 'BOL-T-v1', 'الموظف', '#16A085'],
  ['internal', 'BOL-I-v1', 'داخلية', '#95A5A6'],
  ['receiver', 'BOL-R-v1', 'المستلم', '#F2A4C0'],
];

const bol = B.issue({ opCode: 'OP-SIX-1', snapshot: {
  route: { from_place: 'القاهرة', to_place: 'الإسكندرية' },
  cargo: { desc: 'حديد', tons: 20 },
  truck: { plate: 'ABC-123', driver: { name: 'سيد' } },
  parties: { receiver: { name: 'مخازن النور', phone: '0111' } },
  money: { client_total: 52000, supplier_total: 47000, admin3: 1400, offer_code: 'OF-SIX' },
}, isTest: true }, 'mohamed');
const full = B.get(bol.id);

for (const [key, doc, label, color] of WANT) {
  let html = '';
  try { html = B.printHtml(full, key, { gate: false }) || ''; } catch (e) { html = ''; }
  N.ok(html.length > 5000, key + ': النسخة بتتطبع', 'طول: ' + html.length);
  N.ok(html.includes(doc), key + ': كودها الصح ' + doc);
  N.ok(html.includes(label), key + ': اسمها على الشريط (' + label + ')');
  N.ok(html.toLowerCase().includes(color.toLowerCase()), key + ': لونها ' + color + ' على الشريط');
  N.ok(html.includes(bol.bol_no), key + ': رقم البوليصة على النسخة');
  const pages = (html.match(/<div class="page/g) || []).length;
  N.ok(pages === 2, key + ': ورقتين', 'صفحات: ' + pages);
  // ١ يناير ٢٠٢٧: النسبة بتتطبع لاتينية داخل <span dir="ltr"> ('3%') — الفحص على وجود السطر مش على شكل الرقم
  const hasAdmin = html.includes('إداري');
  N.ok(key === 'internal' ? hasAdmin : !hasAdmin, key + (key === 'internal' ? ': سطر «إداري ٣٪» موجود' : ': مفيش سطر «إداري ٣٪»'));
}

// الستة موجودين في COPIES ومختلفين في الكود واللون
const C = B.BOL_COPIES;
const keys = WANT.map((w) => w[0]);
N.ok(keys.every((k) => !!C[k]), 'كل الست نسخ معرّفة في COPIES');
N.ok(new Set(keys.map((k) => C[k].doc)).size === 6, 'ست أكواد مستندات مختلفة', keys.map((k) => C[k].doc).join(' · '));
N.ok(new Set(keys.map((k) => C[k].color)).size === 6, 'ست ألوان مختلفة');
N.done();
