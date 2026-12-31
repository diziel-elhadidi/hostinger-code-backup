# تحقق بنود UJ — instinct/verify-g2

تيستات باسم كل بند على كوميت `21fcb1c5` (رأس release) من غير أي تعديل سلوك إلا المذكور تحت.

## تشغيل
```
node test/ujv-<code>.test.cjs      # ملف واحد
for f in test/ujv-*.test.cjs; do node "$f"; done
```
كل ملف بيطبع `✓ ok <CODE>: …` أو `✗ x <CODE>: …` وينتهي بـ`COUNTER ok=N bad=M` و exit 1 لو فيه فشل.

## الحَمالة
- `ujv-harness.cjs` — بيئة تيست + قاعدة التطبيق على `schema.sql` (`schemaboot`) + عدّاد بسطر فيه كود البند.
- `ujplan-harness.cjs` — قاعدة في الميموري لموديول خطط النقل (تبعيات محقونة).
- `_evharness.js` — السيرفر الحقيقي في نفس العملية (راوتات، جلسات، قاعدة كاملة). القياس على مستوى HTTP.

## قياس على الأب والفرع
```
git worktree add /tmp/base 21fcb1c51c56034b30a02b5035716eb4d97a6eae
ln -s "$PWD/node_modules" /tmp/base/node_modules
cp test/ujv-*.cjs /tmp/base/test/
```

## تعديلات السلوك في الفرع
- `quotes.js` `clientDecide`: بوابة سعر العميل (`priceapprove.requireApproved`) قبل أي كتابة (UJ-DEP-17).
- `quotes.js` `doAccept`: نفس البوابة عند حد العملية، قبل أي كتابة على العرض أو النقلات.

## مش موجود
- UJ-DEP-30: قاعدة استرداد عند الإلغاء (كامل/نسبة/رصيد) غير موجودة.
- UJ-DEP-17 (مسار الموظف): `offers-accept.js` بيقبل العرض من غير بوابة سعر العميل — التيست بيثبت الفتحة.
