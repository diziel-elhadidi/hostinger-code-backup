# أسطر تركيب `stagevalues.js` — patch لوكيل الواجهة

الملف ده **مش كود بيتنفذ**، ده الأسطر المطلوبة بالحرف في الملفين اللي مش بتوعي.
`contractplans.js` **مركّب خلاص** (شوف آخر الملف) — الناقص `stagevalues.js` بس.

## ١) `portal.js` — مسار العميل

**أ) في أول الملف** جنب باقي الـ`ensure` (سطر ١٩ عنده `contractplans.ensure()`):

```js
if (require('fs').existsSync(require('path').join(__dirname, 'stagevalues.js'))) { try { require('./stagevalues').create({ db: require('./db').db, now: require('./db').now, audit: require('./db').audit }).ensure(); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:stagevalues' }); } }
```

**ب) في الموجّه** جنب سطر `contractplans` (سطر ١٥٤٥):

```js
if (require('fs').existsSync(require('path').join(__dirname, 'stagevalues.js')) && require('./stagevalues').serve(p, method, { u, b: _pb, res, send, bad, nf, forbid })) return true;
```

## ٢) `server.js` — مسار الستاف

جنب سطر `serveStaff` (سطر ٢٠٠٢):

```js
if (p[0] === 'trips' && require('fs').existsSync(require('path').join(__dirname, 'stagevalues.js')) && require('./stagevalues').serveStaff(p, method, { u: getUser(req), b: await readBody(req).catch(() => ({})), res, send, bad, nf })) return;
```

## شكل المسارات اللي الموديول بيعرفها

| الطريقة | المسار | مين |
|---|---|---|
| `GET` | `/api/trip/:code/stages` | العميل صاحب النقلة · وكيلها · سواقها · الستاف |
| `POST` | `/api/trip/:code/values` | الستاف (قيمة البضاعة وتقدير النولون) |
| `POST` | `/api/trip/:code/stage-value` | سواق (العهدة) · وكيل (البضاعة) · عميل (التسليم) · الستاف |

**قاعدة الصلاحية:** الموديول مش عارف أدوار النظام — بيتقبل `allow(u, op, action)` من الراوتر.
لو مش متمرر، بيرفض أي حد غير الستاف (آمن افتراضيًا). وكيل الواجهة يمرّر الدالة اللي عنده،
والموديول بيتحقق كمان إن النقلة بتاعة نفس الطرف (العميل/الوكيل) قبل أي قراءة أو كتابة.

## حالة `contractplans.js` (تصحيح لما قلته قبل كده)

المراجعة بعد دمج `release` (٩٠ كوميت) وضّحت إن **التركيب موجود خلاص**:
- `portal.js:19` — `require('./contractplans').ensure()`.
- `portal.js:1545` — `require('./contractplans').serve(...)` لمسار العميل (وفيه الإيقاف/الاستئناف الجداد).
- `server.js:2002` — `require('./contractplans').serveStaff(...)` لمسار الستاف (وفيه `approve-fields`).

يعني راوتات الخطة **متاحة من التطبيق** — اللي ناقص هو شاشاتها بس، و`stagevalues` كله.
