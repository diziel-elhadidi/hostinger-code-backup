# PAYPLAN-INIT-ALWAYS-FAILS (851) — أوديت بدل سكوت

المرجع: `279f8c6c11` · الملف: `payplan.js` · الدالة: `ensure()` (الأسطر ٥٤–٦٢)

## اللي اتصلح بالفعل
إدخال شرط السداد القياسي ١٠/٥٠/٤٠ كان **دائمًا بيفشل** لأن `party_code` في سكيما الإنتاج
`NOT NULL` والقيمة كانت `NULL`. اتصلح في `payplan.js:59-60` بكتابة `''` بدل `NULL`.

## اللي لسه ناقص
الفشل لسه بيتبلع في `stderr` بس (سطر ٦١) — من غير صف تدقيق ومن غير أي إنذار.
يعني لو التهيئة فشلت تاني (عمود جديد، سكيما اتغيّرت، قاعدة مقفولة) مفيش أي أثر يتشاف.

## التعديل المطلوب

قبل (`payplan.js:61`):

```js
} catch (e) { process.stderr.write('payplan init: ' + (e && e.message) + '\n'); }   // 2026-12-21: فشل التهيئة كان بيختفي في صمت
```

بعد:

```js
} catch (e) {
    process.stderr.write('payplan init: ' + (e && e.message) + '\n');
    const _d = { error: String((e && e.message) || e).slice(0, 300), code: (e && e.code) || null };
    let _audited = false;
    try { D.audit('system', 'payplan_init_failed', 'settings', 'contract_pay_terms', _d); _audited = true; } catch (x) { _audited = false; }
    if (!_audited) { try { require('./auditfail').write({ action: 'payplan_init_failed', entity: 'settings', entity_id: 'contract_pay_terms', username: 'system', detail: _d }, e); } catch (y) { } }
  }
```

نفس النمط المستخدم في `collect.js:283-284` (أوديت أساسي + `auditfail.write` كخطة بديلة لو الأوديت نفسه فشل).

## التيست المطلوب (سلوكي، لسه مش موجود)
1. `DATA_DIR` معزول، اعمل جدول `contract_pay_terms` **بدون** عمود `party_code` (أو بقيد يمنع `''`).
2. نادي `require('./payplan').ensure()` مرة.
3. اتأكد إن `audit` فيه صف `payplan_init_failed`، وإن `ensure()` نفسها **ما بترميش** (البوت بيكمل).
4. اتأكد إن النداء التاني ما بيكررش الصف (أو بيكرره بنفس المفتاح — قرار التنفيذ).
