// AR-TRUCKS-404 — الشجرة العربية /ar/ كانت بتشتغل للمجلدات اللي فيها index.html بس،
//   وأي صفحة عربية مسطّحة كانت ٤٠٤: /ar/trucks/ · /ar/cargo/ · /ar/download.
// الفحص حي على السيرفر: الصفحات بترد ٢٠٠ بمحتوى عربي، والصفحات اللي ليها ملف خاص بيها ما اتغيّرتش.
const H = require('./_evharness').boot('ar404');
const assert = require('assert');

(async () => {
  const ok = [];
  for (const u of ['/ar/trucks/', '/ar/cargo/', '/ar/download', '/ar/trucks', '/ar/cargo']) {
    const r = await H.call('GET', u, {});
    assert.strictEqual(r.status, 200, u + ' ⇒ ٢٠٠ — الفعلي ' + r.status);
    assert.ok(/dir="rtl"|lang="ar"/i.test(r.body), u + ' بيرجّع صفحة عربية');
    ok.push(u);
  }
  // مفيش كسر للصفحات اللي ليها مجلدها الخاص
  for (const u of ['/ar/about/', '/ar/faq/', '/ar/']) {
    const r = await H.call('GET', u, {});
    assert.strictEqual(r.status, 200, u + ' (صفحة عربية خاصة) ⇒ ٢٠٠ — الفعلي ' + r.status);
  }
  // والنسخة الأصلية لسه شغالة
  for (const u of ['/trucks', '/cargo', '/download']) {
    const r = await H.call('GET', u, {});
    assert.strictEqual(r.status, 200, u + ' ⇒ ٢٠٠ — الفعلي ' + r.status);
  }
  console.log('AR-TRUCKS-404 PASS ' + JSON.stringify({ fixed: ok, own_pages: 3, originals: 3 }));
  H.done();
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
