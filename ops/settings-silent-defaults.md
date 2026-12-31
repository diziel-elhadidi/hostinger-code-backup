# إعدادات بترجع للافتراضي بصمت — سجل المراجعة

**القاعدة (قرار main، ٢٣ ديسمبر ٢٠٢٦):** إعداد بيتحول لافتراضي بلا أثر = عيب، حتى لو الافتراضي صح.
اللي بيقرا لازم يعرف إن البوابة قاعدة على افتراضي مش على قرار مكتوب. الأداة: `setaudit.noteFallback(key, value)`،
والعدّاد بيظهر في `/api/health` كـ`settings_invalid{count, keys}`.

## مسجّل — لسه ما اتوصلش بـsetaudit
| الملف:السطر | الإعدادات | الحالة |
|---|---|---|
| `custodyflow.js:35-40` | `custody_client_ack_mode` · `custody_client_ack_signer` · `custody_client_ack_gate` · `custody_client_ack_decided` | مفتوح — ملف وكيل لوحة الموظفين، مش بتاعي |

## متوصل
| الملف | الإعدادات | الأداة |
|---|---|---|
| `health.js` | — (بيقرا العدّاد) | `setaudit.keys()` |

> أي بند جديد يتضاف هنا الأول، وبعدين يتوصل. الفحص في `test/settings-invalid-health-1223.test.js`
> بيتأكد إن الملفات المسجّلة لسه موجودة وإن اللي اتوصل فعلًا بينادي `noteFallback`.
