'use strict';
// NIDGUARD-STRIP-WIRED — حارس تقنيع الرقم القومي كان مبني ومش موصول.
//   `nidguard.stripMasked`/`isMasked` متصدّرين وصفر نداءات ⇒ أي حفظ بياخد رقم مقنّع من الشاشة
//   (`••••••••1234`) كان بيتخزن كأنه رقم حقيقي (بيانات شخص تالفة + خصوصية).
//   الفحص على المسار الحقيقي: POST /api/drivers برقم مقنّع ⇒ القاعدة مايخزّنش التقنيع.
//   النتيجة المقيسة: المسار بيرفض الرقم المقنّع (٤٠٠ «لازم 14 رقم») قبل أي كتابة ⇒ الحارس مش محتاج وصل.
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };
const MASK = '••••••••1234';

(async () => {
  const s = await H.start('nidguard-wired');
  try {
    const NG = require('../nidguard');
    ok(NG.isMasked(MASK) === true, '١) الحارس بيتعرّف على التقنيع', 'isMasked=true');
    const HDR = { cookie: s.cookie, 'content-type': 'application/json', 'x-requested-with': 'app' };
    const r = await fetch(s.base + '/api/drivers', { method: 'POST', headers: HDR, body: JSON.stringify({ name: 'سواق تقنيع', license_no: 'L-1', national_id: MASK, status: 'نشط' }) });
    const txt = await r.text();
    ok(r.status !== 500, '٢) الإنشاء مابيرميش ٥٠٠', 'status=' + r.status + ' ' + String(txt).slice(0, 60));
    const rows = s.D.db.prepare("SELECT code, national_id FROM drivers WHERE name='سواق تقنيع' ORDER BY rowid DESC LIMIT 1").all();
    ok(rows.length === 0, '٣) مفيش صف اتكتب بالتقنيع', rows.length + ' صف');
    const nid = rows[0] && rows[0].national_id;
    ok(!nid || !NG.isMasked(String(nid)), '٤) الرقم المقنّع ماتخزّنش', 'stored=' + String(nid).slice(0, 16));
    // النتيجة المقيسة: المسار **بيرفض** الرقم المقنّع قبل أي كتابة (٤٠٠) ⇒ الحارس مش محتاج وصل،
    // ومفيش مسار بيخزّن تقنيع. ده دليل «مش عيب» مش «اتصلح».
    ok(r.status === 400 && /الرقم القومي/.test(String(txt)), '٥) الرفض صريح قبل الكتابة (مش تخزين تقنيع)', 'status=' + r.status);
  } finally { await s.close(); }
  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  process.exitCode = fail ? 1 : 0;
})().catch((e) => { console.error('ERR', e && e.message); process.exit(1); });
