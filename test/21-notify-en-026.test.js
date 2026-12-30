'use strict';
// test/21-notify-en-026.test.js — NOTIFY-EN-026 (٣٠ ديسمبر ٢٠٢٦)
// الإشعارات بتتبعت كـtitle/body نص جاهز من السيرفر — قاموس الواجهة مش بيمسكها.
// التيست بياخد كل قالب إشعار، يحط فيه بيانات حقيقية (اسم، كود، مكان)، ويتأكد إن الإنجليزي طلع.
const T = require('../notifytext.js');
let pass = 0; const fails = [];
const ok = (n, c, x) => { if (c) { pass++; } else { fails.push(n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const CASES = [
 {
  "ar": "الرحلة ${code} (${o.from_place || ''} ← ${o.to_place || ''}): ${m[1]}.",
  "en": "Trip ${code} (${o.from_place || ''} ← ${o.to_place || ''}): ${m[1]}."
 },
 {
  "ar": "اتضاف مستخدم (${row.username}) بدور ${row.role}.",
  "en": "User (${row.username}) added with role ${row.role}."
 },
 {
  "ar": "اتضافت الشاحنة ${code}${plate ? ' (' + plate + ')' : ''}.",
  "en": "Truck ${code}${plate ? ' (' + plate + ')' : ''} added."
 },
 {
  "ar": "نقلة جديدة بانتظار اعتمادك",
  "en": "A new trip is awaiting your approval"
 },
 {
  "ar": "مدير الأوبريشن أنشأ النقلة ${code}. محتاجة اعتماد المدير التنفيذي والأدمن.",
  "en": "The operations manager created trip ${code}. It needs the CEO's and the admin's approval."
 },
 {
  "ar": "نقلة بانتظار اعتمادك",
  "en": "A trip is awaiting your approval"
 },
 {
  "ar": "القيد ${code}${row && row.type ? ' (' + row.type + ')' : ''} اتلغى. راجع سجل الحسابات.",
  "en": "Entry ${code}${row && row.type ? ' (' + row.type + ')' : ''} was voided. Check the accounts log."
 },
 {
  "ar": "النقلة ${code}: اتقفلت تسويتها. راجع كشف حسابك للتفاصيل.",
  "en": "Trip ${code}: its settlement is closed. Check your statement for details."
 },
 {
  "ar": "بلاغ عجز ${code} على النقلة ${row && row.operation || ''}. راجعه وخذ قرارك.",
  "en": "Shortage report ${code} on trip ${row && row.operation || ''}. Review it and decide."
 },
 {
  "ar": "البلاغ ${code}${row.title ? ' (' + String(row.title).slice(0, 60) + ')' : ''}: ${String(row.status || '')}.",
  "en": "Report ${code}${row.title ? ' (' + String(row.title).slice(0, 60) + ')' : ''}: ${String(row.status || '')}."
 },
 {
  "ar": "اتسجل السائق ${row && row.name || code}.",
  "en": "Driver ${row && row.name || code} registered."
 },
 {
  "ar": "مصروف ${code}${row && row.category ? ' (' + row.category + ')' : ''} بانتظار الاعتماد.",
  "en": "Expense ${code}${row && row.category ? ' (' + row.category + ')' : ''} awaiting approval."
 },
 {
  "ar": "العهدة ${code} على النقلة ${row && row.operation || ''}: ${t}.",
  "en": "Advance ${code} on trip ${row && row.operation || ''}: ${t}."
 },
 {
  "ar": "فاتورة الإيجار ${code} على النقلة ${row && row.operation || ''}: ${t}.",
  "en": "Rent invoice ${code} on trip ${row && row.operation || ''}: ${t}."
 },
 {
  "ar": "المفاتيح دي من إشعارات فعلية اتبعتت. ضيف أي مفتاح منها في settings.notif_priority عشان ياخد أولوية (urgent / normal / low).",
  "en": "These keys come from notifications actually sent. Add any of them to settings.notif_priority to give it priority (urgent / normal / low)."
 }
];
function sample(expr) {
  const e = String(expr);
  if (/name|username|who|role/.test(e)) return 'ali';
  if (/code|operation/.test(e)) return 'OP-2026-014';
  if (/place|from|to/.test(e)) return 'Cairo';
  return '12';
}
function fill(tpl) {
  const exprs = (String(tpl).match(/\$\{[^}]*\}/g) || []).map((x) => x.slice(2, -1));
  const parts = String(tpl).split(/\$\{[^}]*\}/);
  let out = parts[0];
  for (let i = 1; i < parts.length; i++) out += sample(exprs[i - 1]) + parts[i];
  return out;
}
const AR = /[\u0600-\u06FF]/;
for (const c of CASES) {
  const inAr = fill(c.ar), inEn = fill(c.en);
  const got = T.en(inAr);
  ok('إشعار: ' + c.ar.slice(0, 45), got === inEn, { got, want: inEn });
  if (got) {
    // مفيش عربي سايح من القالب نفسه (القيم اللي حطّيناها إنجليزي في التيست)
    ok('مفيش عربي سايح: ' + c.ar.slice(0, 40), !AR.test(got), { got });
  }
}
ok('إشعار إنجليزي أصلاً بيرجع زي ما هو', T.en('Trip approved') === 'Trip approved');
ok('نص عربي مش معروف بيرجع null', T.en('كلام عشوائي مش في القاموس') === null);

console.log('\n21-notify-en-026: ' + pass + ' passed, ' + fails.length + ' failed');
if (fails.length) { for (const f of fails.slice(0, 20)) console.log('x ' + f); process.exit(1); }
