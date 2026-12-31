'use strict';
// ============================================================================
// test/barrier-ORDER-SUBMIT-ERROR-AFTER-CLOSE.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   العيب: خطأ في مسار الطلب بعد ما المودال اتقفل = ضغطة من غير أي نتيجة (سكوت).
//   الفحص بينادي الدالة الحقيقية اللي المتصفح بيستخدمها (public/ordererr.js) — نفس الملف:
//     (١) العنصر مش معروض (المودال مقفول) ⇒ رسالة توست بره المودال.
//     (٢) العنصر معروض ⇒ الرسالة جواه ومفيش توست مكرر.
//     (٣) إلغاء المستخدم (cancelled) ⇒ مفيش رسالة.
//     (٤) الملف نفسه مخدوم للمتصفح من السيرفر (راوت حقيقي).
//   node test/barrier-ORDER-SUBMIT-ERROR-AFTER-CLOSE.test.js
// ============================================================================
const H = require('./_barrier');
const B = H.boot('ordererr');
const T = H.harness('ORDER-SUBMIT-ERROR-AFTER-CLOSE');
const OE = require('../public/ordererr');

const mkEl = (opts) => ({
  textContent: '',
  isConnected: opts.connected !== false,
  offsetParent: opts.visible === false ? null : {},
  getClientRects: () => (opts.visible === false ? [] : [{ width: 10, height: 10 }]),
});
const rec = () => { const calls = []; return { calls, toast: (m, err) => calls.push([m, err]) }; };

// (١) المودال مقفول: العنصر مش في الصفحة
{
  const el = mkEl({ connected: false, visible: false });
  const t = rec();
  const r = OE.show(el, new Error('تعذر إرسال الطلب: الخادم مش متاح'), { tr: (s) => s, toast: t.toast });
  T.ok(t.calls.length === 1, 'المودال مقفول ⇒ رسالة ظهرت بره المودال (توست)', t.calls);
  T.ok(t.calls[0] && /تعذر إرسال الطلب/.test(t.calls[0][0]), 'والتوست فيه نص الخطأ الحقيقي', t.calls[0]);
  T.ok(r.shownOutside === true, 'الدالة بتقول إنها عرضتها بره', r);
}

// (٢) المودال مفتوح: الرسالة جوه العنصر، مفيش توست
{
  const el = mkEl({});
  const t = rec();
  const r = OE.show(el, new Error('اكتب مكان التحميل'), { tr: (s) => s, toast: t.toast });
  T.ok(el.textContent === 'اكتب مكان التحميل', 'المودال مفتوح ⇒ الرسالة جوه المودال', el.textContent);
  T.ok(t.calls.length === 0, 'ومفيش توست مكرر', t.calls);
  T.ok(r.shownOutside === false, 'والدالة بتقول إنها ما عرضتش بره', r);
}

// (٣) إلغاء المستخدم مش خطأ
{
  const el = mkEl({ connected: false, visible: false });
  const t = rec();
  const e = new Error('اتلغى'); e.cancelled = true;
  OE.show(el, e, { tr: (s) => s, toast: t.toast });
  T.ok(t.calls.length === 0, 'إلغاء المستخدم مابيطلعش رسالة', t.calls);
  T.ok(el.textContent === '', 'ولا بيكتب حاجة في العنصر', el.textContent);
}

// (٤) الملف موجود ومحمّل قبل app.js في الصفحة الرئيسية
{
  const fs = require('node:fs');
  const path = require('node:path');
  const fp = path.join(__dirname, '..', 'public', 'ordererr.js');
  T.ok(fs.existsSync(fp), 'public/ordererr.js موجود في الشجرة', fp);
  const idx = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  const iOe = idx.indexOf('/ordererr.js'), iApp = idx.indexOf('/app.js?');
  T.ok(iOe > -1, 'الصفحة الرئيسية بتحمّل ordererr.js', iOe);
  T.ok(iOe > -1 && iApp > iOe, 'والمحمّل قبل app.js (الدالة موجودة وقت النداء)', { iOe, iApp });
  T.done();
}
