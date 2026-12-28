# أسطر تركيب `stagevalues.js` — النسخة الصحيحة (بعد مراجعة وكيل الواجهة)

**تصحيح للنسخة اللي قبلي:** كانت بتحيل على `serve`/`serveStaff` مش موجودين في `b8b8f190`،
وعلى هيلبر `allow` مش موجود في الشجرة. اتصلح الاتنين:

1. `serve` و`serveStaff` بقوا **موجودين فعلًا** جوه `stagevalues.js` (الكوميت اللي بعد `01e4d30e`).
2. مفيش `allow` خالص. الموديول بياخد `party` (كود طرف المستخدم) أو `isStaff` (بوليان)
   من الراوتر، والعلاقة بالنقلة بتتقرا من القاعدة نفسها.

## توقيع الدالتين بالحرف

```js
// مسار العميل/الوكيل — p = ['api','trip', code, act]
serve(p, method, { party, b, res, send, forbid })
//   GET  /api/trip/:code/stages      → strip(code)
//   POST /api/trip/:code/stage-value → setStage(code, b.stage, b, party)

// مسار الستاف — p = ['trips', code, act]
serveStaff(p, method, { u, isStaff, b, res, send })
//   GET  /api/trips/:code/stages      → strip(code)
//   POST /api/trips/:code/values      → declare(code, b, u.username)
//   POST /api/trips/:code/stage-value → setStage(code, b.stage, b, u.username)
```

**اللي بيرجّعه:** `true` لو الراوت بتاعه (بعد ما يبعت الرد)، و`false` لو مش بتاعه (يكمّل لغيره).
بيرمي `403` لو الطرف مش بتاع النقلة، و`404` لو النقلة مش موجودة.

## الصلاحية — من فين بالظبط

- **`party`** (مسار العميل): من `context(u).p.code` — نفس اللي `portal.js:1017` بيرجّعه
  (`context` موجودة في `portal.js` وبترجّع `{ c, p, kind, role, perms }`).
- **`isStaff`** (مسار الستاف): من **`isStaffReq(req)`** — موجودة في `server.js:4980`.
- الموديول بيقبل الطرف لو كوده = `offers.client` بتاع النقلة أو `trucks.agent` بتاع عربيتها
  (join واحد جوه `relationOf`). مفيش قايمة أدوار جوه الموديول.

## ١) `portal.js` — سطرين

**أ) في أول الملف** جنب `contractplans.ensure()` (سطر ١٩):

```js
if (require('fs').existsSync(require('path').join(__dirname, 'stagevalues.js'))) { try { require('./stagevalues').create({ db: require('./db').db, now: require('./db').now, audit: require('./db').audit }).ensure(); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:stagevalues' }); } }
```

**ب) في الموجّه** جنب سطر `contractplans` (سطر ١٥٤٥):

```js
if (require('fs').existsSync(require('path').join(__dirname, 'stagevalues.js')) && require('./stagevalues').create({ db: require('./db').db, now: require('./db').now, audit: require('./db').audit }).serve(p, method, { party: (context(u) || {}).p.code, b: _pb, res, send, forbid })) return true;
```

## ٢) `server.js` — سطر واحد

جنب سطر `serveStaff` (سطر ٢٠٠٢):

```js
if (p[0] === 'trips' && require('fs').existsSync(require('path').join(__dirname, 'stagevalues.js')) && require('./stagevalues').create({ db: require('./db').db, now: require('./db').now, audit: require('./db').audit }).serveStaff(p, method, { u: getUser(req), isStaff: isStaffReq(req), b: await readBody(req).catch(() => ({})), res, send })) return;
```

## اللي كل سطر بيستدعيه — كله موجود في الشجرة

| السطر بيستدعي | موجود فين |
|---|---|
| `stagevalues.create` | `stagevalues.js` (module.exports) |
| `getUser(req)` | `server.js` |
| `isStaffReq(req)` | `server.js:4980` |
| `context(u)` | `portal.js:1017` — بترجّع `{ c, p, kind, role, perms }` |
| `_pb` · `send` · `forbid` · `readBody` | نفس الموجّهين |

## التيست

`test/trip-stages-with-values.test.cjs` — **٦٢ ✓ / ٠ ✗**، منهم ١٣ على الراوتات:
قراءة العميل · وكيل العربية · طرف بره النقلة ٤٠٣ · تسجيل قيمة من العميل · مسار الستاف
لغير الستاف ٤٠٣ · تصريح القيم من الستاف · تسجيل مرحلة · راوت مش معروف `false`.
