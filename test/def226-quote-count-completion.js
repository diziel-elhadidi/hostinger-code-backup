'use strict';
// DEF-226 (UJ-PRICE-19) — «اكتمال العدد» في عروض الموردين.
// البند كان مسجّل «مفيش كود للبند — محتاج بناء · quotes.js». الكود موجود فعلًا على برود:
//   need(f) = عدد العربيات المطلوب · taken(rows) = مجموع عربيات العروض المقبولة الملزمة ·
//   covered = taken + take >= need، وعند القبول لو covered: العروض المقبولة التانية بتتراجع والباقي بيتقفل.
// التيست ده بيقفل الحسبة نفسها (بتنفيذ الكود الحقيقي المستخرج من الملف) والتوصيل في مساري القبول.
const fs = require('fs'); const path = require('path');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'quotes.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ok   ' + n); } else { fail++; console.log('  FAIL ' + n + (x === undefined ? '' : ' — got ' + JSON.stringify(x))); } };

console.log('DEF-226 — اكتمال العدد في العروض');

// نستخرج الحسبة الحقيقية من quotes.js ونشغّلها (مش نسخة منها)
const grab = (re, name) => { const m = SRC.match(re); if (!m) throw new Error('مش لاقي ' + name + ' في quotes.js'); return m[0]; };
const code = [
  grab(/const ST = \{[^}]*\};/, 'ST'),
  grab(/const need = \(f\) =>[^\n]*;/, 'need'),
  grab(/const isConfirmed = \(q\) =>[^\n]*;/, 'isConfirmed'),
  grab(/const taken = \(rows\) =>[^\n]*;/, 'taken'),
].join('\n');
const sandbox = { module: {} };
const run = new Function(code + '\nreturn { need, taken, isConfirmed, ST };');
const Q = run();

// ١) المطلوب: رقم الطلب، ولو صفر أو فاضي ⇒ ١
ok('need = عدد العربيات المطلوب', Q.need({ trucks_needed: 3 }) === 3, Q.need({ trucks_needed: 3 }));
ok('need بدون رقم ⇒ ١', Q.need({}) === 1 && Q.need({ trucks_needed: 0 }) === 1, [Q.need({}), Q.need({ trucks_needed: 0 })]);

// ٢) المقبول الملزم بس هو اللي بيتحسب
const acc = (take) => ({ status: Q.ST.accepted, confirm_at: '2026-12-31T10:00:00Z', take });
const accLate = (take) => ({ status: Q.ST.accepted, accepted_at: '2026-12-31T10:00:00Z', cancel_until: '2026-12-31T10:15:00Z', take });
const waiting = { status: 'منتظر' };
ok('المقبول المؤكد بيتحسب', Q.taken([acc(2)]) === 2, Q.taken([acc(2)]));
ok('المقبول اللي لسه في مهلة الإلغاء ما بيتحسبش', Q.taken([accLate(2)]) === 0, Q.taken([accLate(2)]));
ok('المرفوض/المنتظر ما بيتحسبش', Q.taken([waiting, { status: 'مرفوض', take: 5 }]) === 0);
ok('بدون take بياخد trucks', Q.taken([{ status: Q.ST.accepted, confirm_at: 'x', trucks: 4 }]) === 4);
ok('بدون أي رقم = عربية واحدة', Q.taken([{ status: Q.ST.accepted, confirm_at: 'x' }]) === 1);

// ٣) الاكتمال: المجموع + الجديد >= المطلوب
const covered = (f, rows, take) => Q.taken(rows) + take >= Q.need(f);
ok('مطلوب ٣ · مقبول ١ · قبول ٢ ⇒ اكتمل', covered({ trucks_needed: 3 }, [acc(1)], 2) === true);
ok('مطلوب ٣ · مقبول ١ · قبول ١ ⇒ لسه', covered({ trucks_needed: 3 }, [acc(1)], 1) === false);
ok('مطلوب ٣ · مقبول ٢ · قبول ٢ ⇒ اكتمل (زيادة مسموحة)', covered({ trucks_needed: 3 }, [acc(2)], 2) === true);
ok('مطلوب ١ · ولا مقبول · قبول ١ ⇒ اكتمل', covered({}, [], 1) === true);

// ٤) التوصيل: مساري القبول (العميل والشركة) بيتراجعوا الباقي ويقفلوا عند الاكتمال
ok('مسار العميل بيستخدم covered', /doAccept\(q, f, rows, name, 'العميل', null\); if \(r\.covered\) \{ revokeOtherAccepted\(f\.code, q\.code, name\); closeRest\(f\.code, name\); \}/.test(SRC));
ok('مسار الشركة بيستخدم covered', /doAccept\(q, f, byOffer\(f\.code\), who\(u\), 'الشركة', note\); if \(r\.covered\) \{ revokeOtherAccepted\(f\.code, q\.code, who\(u\)\); closeRest\(f\.code, who\(u\)\); \}/.test(SRC));
ok('الرد بيرجّع covered و left', /return \{ ok: true, price: r\.client_price, trucks: r\.take, covered: r\.covered, left: Math\.max\(0, need\(f\) - taken\(rows\)\)/.test(SRC));
ok('الانسحاب بيفتح العروض اللي اتقفلت بسبب اكتمال العدد', /reopenRest\(q\.offer\)/.test(SRC) && /العروض التي أُقفلت بسبب اكتمال العدد/.test(SRC));

// ٥) closeRest مايقفلش المقبول/المنسحب
const closeBody = (SRC.match(/function closeRest\(offer, by\) \{[\s\S]*?\n\}/) || [''])[0];
ok('closeRest موجود', closeBody.length > 40);
// closeRest بيقفل اللي رد وما اتختارش بس (ST.replied) — المقبول والمنسحب والمنتظر ما بيتلمسوش
ok('closeRest بيقفل اللي رد وما اتختارش بس', /if \(x\.status === ST\.replied\)/.test(closeBody), closeBody.slice(0, 200));

console.log('\n' + pass + ' ok / ' + fail + ' fail');
process.exit(fail ? 1 : 0);
