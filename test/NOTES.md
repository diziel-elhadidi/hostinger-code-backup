# ملاحظات على تيستات الريبو

## فخ في `test/_ujops.js` — `seed()` بيولّد عربية من غير `supplier`

`_ujops.seed()` بيعمل عربية بـ`{ head_plate, type, status }` **من غير `supplier`**.
ونتيجة كده `opsaccept.isThirdParty()` بترجّع `false`، و`stateOf()` بترجّع `accepted`
على طول — يعني **مسار قبول السواق وموافقة المالك ما بيتجربوش خالص**، والتيست بيعدّي
وهو مش بيقيس الحاجة اللي بيدّعي إنه بيقيسها.

**القاعدة:** أي تيست على مسار قبول السواق أو موافقة المالك لازم يعمل الأول:

```js
D.db.prepare('UPDATE trucks SET supplier=? WHERE code=?').run(s.supplier, s.truck);
D.db.prepare("UPDATE operations SET driver_ok=NULL, owner_ok='نعم', price_mode='سعر مسند' WHERE code=?").run(s.op);
D.bump();
```

وبعدها يتأكد صريح إن النقلة على الحالة المطلوبة قبل ما يقيس أي حاجة:

```js
const OA = require('../opsaccept');
ok(OA.stateOf(D.db.prepare('SELECT * FROM operations WHERE code=?').get(s.op)) === 'pending_driver', '…');
```

الفحص ده مش تزيين: لو الحالة طلعت `accepted` التيست لازم يفشل، مش يعدّي وهو فاضي.
مثال شغال: `test/uj-truck-10-driver-accept.test.js` (الفحص الأول فيه).
