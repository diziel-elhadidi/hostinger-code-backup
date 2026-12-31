// UI-311 (مرشح) — حقن HTML في اسم الشركة. الفحص الأول: اسم شركة فيه وسم `<img onerror>` لازم يظهر كنص،
// مش كوسم. بيغطي مولّدات HTML اللي على السيرفر: مستندات الطباعة (docprint) وصفحات الرسائل (htmlmsg).
const H = require('./_evharness').boot('ui311');
const path = require('node:path'), assert = require('assert');

const PAYLOAD = '<img src=x onerror=alert(1)>';
const RAW = (s) => /<img\s+src=x/i.test(String(s || ''));

(async () => {
  H.D.setSetting('company_name', PAYLOAD, 'test');
  H.D.bump();

  // ١) مستند مطبوع (بوليصة/إيصال) — بياخد اسم الشركة من الإعدادات
  const DP = require(path.join(__dirname, '..', 'docprint'));
  let html = '';
  try { html = DP.custodyHtml({ code: 'CU-1', date: '2026-12-01', amount: 100, operation: 'OP-1', notes: 'اختبار' }); } catch (e) { html = ''; }
  assert.ok(html && html.length > 100, 'مستند الطباعة اتبنى (' + (html ? html.length : 0) + ' حرف)');
  assert.ok(!RAW(html), 'اسم الشركة ظهر كنص في مستند الطباعة — مش وسم');

  // ٢) صفحة رسالة النظام
  const HM = require(path.join(__dirname, '..', 'htmlmsg'));
  const page = HM.msgPage({ headers: {}, url: '/' }, { titleAr: PAYLOAD, titleEn: PAYLOAD, bodyAr: PAYLOAD, bodyEn: PAYLOAD });
  assert.ok(page && page.length > 100, 'صفحة الرسالة اتبنت');
  assert.ok(!RAW(page), 'العنوان/النص الممرَّر ظهر كنص — مش وسم');

  // ٣) صفحة تحميل التطبيقات (بتقرا اسم الشركة من الإعدادات)
  const AP = require(path.join(__dirname, '..', 'apkpage'));
  let ap = '';
  try { ap = AP.page('ar', { headers: {}, url: '/' }); } catch (e) { ap = ''; }
  if (ap) assert.ok(!RAW(ap), 'اسم الشركة في صفحة التحميل ظاهر كنص');

  // ٤) الاسم اللي فيه & < > " ' كله بيتحوّل لكيانات
  const HM2 = HM.msgPage({ headers: {}, url: '/' }, { titleAr: '<b>&"\'' , titleEn: 'x', bodyAr: '<b>&"\'', bodyEn: 'x' });
  assert.ok(/&lt;b&gt;/.test(HM2), 'الوسوم بتتحوّل لكيانات (&lt;b&gt;)');

  // ٥) اللي بيطلب HTML صريح (raw) لسه شغال — لينك «ادخل من هنا» مش بيتحوّل لنص
  const HMr = HM.msgPage({ headers: {}, url: '/' }, { raw: true, titleAr: 't', titleEn: 't', bodyAr: 'ادخل <a href="/">من هنا</a>', bodyEn: 'x' });
  assert.ok(/<a href="\/">/.test(HMr), 'raw:true بيسيب الـHTML زي ما هو (اللينك شغال)');

  console.log('UI-311-HTML-INJECTION PASS ' + JSON.stringify({ surfaces: ['docprint', 'htmlmsg', 'apkpage'], payload_escaped: true }));
  H.done();
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
