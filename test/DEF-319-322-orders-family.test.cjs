'use strict';
// ============================================================================
// test/DEF-319-322-orders-family.test.cjs — عيلة «الطلبات وإدارة الطلبات» (٣١ ديسمبر ٢٠٢٦)
//   البنود اللي ملهاش تيستات في الشجرة، عنصر بعنصر:
//   DEF-321 STAFF-APP-IGNORES-NEXT-AFTER-LOGIN · DEF-322 ORDER-DRAFT-CANCEL-INFO-STALE
//   DEF-319 DOCS-GATE-MSG-LISTS-2-OF-4
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const H = require('./_evharness').boot('def319-322-orders');
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const DOCS = ['السجل التجاري', 'البطاقة الضريبية', 'بطاقة الرقم القومي', 'عقد التأسيس'];

(async () => {
  // ---------- DEF-321: ?next بعد الدخول ----------
  const m = APP.match(/function dzLoginNext\(\)\s*\{[\s\S]*?\n\}/);
  H.ok(!!m, 'DEF-321: دالة dzLoginNext موجودة في app.js (معالجة ?next)', !!m);
  H.ok(/await boot\(\); dzLoginNext\(\);/.test(APP), 'DEF-321: بتتنادى بعد نجاح الدخول مباشرة', 'call-site');
  // السلوك: /app/ بس، وممنوع //، وممنوع أي تحويل خارجي
  const src = m ? m[0] : '';
  const ctx = { location: { search: '', href: 'x' }, URLSearchParams };
  vm.createContext(ctx); vm.runInContext(src + '\nthis.go = dzLoginNext;', ctx);
  const run = (search) => { ctx.location.search = search; ctx.location.href = 'x'; ctx.go(); return ctx.location.href; };
  H.ok(run('?next=/app/staff/') === '/app/staff/', 'DEF-321: next داخلي على /app/ بيتبعه بعد الدخول', run('?next=/app/staff/'));
  H.ok(run('?next=https://evil.test/app/') === 'x', 'DEF-321: next خارجي بيترفض (مفيش تحويل برّه)', run('?next=https://evil.test/app/'));
  H.ok(run('?next=//evil.test/app/') === 'x', 'DEF-321: //evil بيترفض', run('?next=//evil.test/app/'));

  // ---------- DEF-322: إلغاء المسودة ----------
  H.ins('parties', { code: 'CD-322', name: 'عميل DEF-322', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 1000000, client_class: 'شركة' });
  for (const kind of DOCS) H.ins('attachments', { entity: 'parties', ref_code: 'CD-322', kind, name: 'a.jpg', mime: 'image/jpeg', size: 10, stored: 'x', created_at: H.D.now(), created_by: 'test', status: 'معتمد' });
  H.ins('offers', { code: 'OF-322D', client: 'CD-322', status: 'مسودة', from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, created_at: H.D.now(), source: 'تطبيق' });
  H.ins('offers', { code: 'OF-322O', client: 'CD-322', status: 'جديد', from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, created_at: new Date(Date.now() - 3600000).toISOString(), source: 'تطبيق' });
  H.D.bump && H.D.bump();
  const ck = H.sess(H.user('c322', 'portal', { party: 'CD-322', perms: JSON.stringify({ owner: true }) }));
  const d = await H.call('GET', '/api/portal/requests/OF-322D', { cookie: ck });
  const j = d.json || {};
  const cinfo = { can_cancel: j.can_cancel, cancel_left: j.cancel_left };
  H.ok(d.status === 200, 'DEF-322: مسودة الطلب بتتقرا ٢٠٠', d.status + ' ' + String(d.body).slice(0, 140));
  H.ok(cinfo.can_cancel === true, 'DEF-322: المسودة قابلة للإلغاء في أي وقت (مفيش نافذة ١٠ دقايق)', JSON.stringify(cinfo));
  const o = await H.call('GET', '/api/portal/requests/OF-322O', { cookie: ck });
  const cinfo2 = { can_cancel: (o.json || {}).can_cancel, cancel_left: (o.json || {}).cancel_left };
  H.ok(cinfo2.can_cancel !== true, 'DEF-322: طلب قديم (ساعة) برّه نافذة الـ١٠ دقايق مش قابل للإلغاء', JSON.stringify(cinfo2));

  // ---------- DEF-319: رسالة بوابة الأوراق ----------
  H.ins('parties', { code: 'CD-319', name: 'عميل ناقص ورق', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 1000000, client_class: 'شركة' });
  for (const kind of DOCS.slice(0, 2)) H.ins('attachments', { entity: 'parties', ref_code: 'CD-319', kind, name: 'a.jpg', mime: 'image/jpeg', size: 10, stored: 'x', created_at: H.D.now(), created_by: 'test', status: 'معتمد' });
  H.D.bump && H.D.bump();
  const ck2 = H.sess(H.user('c319', 'portal', { party: 'CD-319', perms: JSON.stringify({ owner: true }) }));
  const acc = await H.call('GET', '/api/portal/home', { cookie: ck2 });
  const a = acc.json || {};
  const miss = a.account_docs_missing_ar || a.account_docs_missing || [];
  H.ok(acc.status === 200, 'DEF-319: شاشة حساب العميل بترد ٢٠٠', acc.status + ' ' + String(acc.body).slice(0, 140));
  // DEF-319: العيب إن الرسالة بتقول «ناقص ٢ من ٤» والقايمة فيها ٤. الثابت اللي لازم يتحقق:
  // طول قايمة الناقص = الإجمالي − المكتمل، والنسبة = المكتمل/الإجمالي. لو الرقمين مش متسقين الرسالة بتكذب.
  const total = Number(a.account_docs_total), done = Number(a.account_docs_done), pct = Number(a.account_docs_pct);
  H.ok(Array.isArray(miss) && miss.length === (total - done), 'DEF-319: طول قايمة الناقص = الإجمالي − المكتمل (مفيش رقم في الرسالة بيخالف القايمة)', JSON.stringify({ miss: miss.length, total, done }));
  H.ok(pct === Math.round((done / total) * 100), 'DEF-319: النسبة محسوبة من نفس الرقمين (مش رقم تالت)', JSON.stringify({ pct, total, done }));
  H.ok(total > 0 && done >= 0, 'DEF-319: الرد بيرجّع إجمالي ومكتمل صريحين للعميل', JSON.stringify({ total, done }));

  H.done();
})().catch((e) => { console.error('FAIL', (e && e.stack) || e); process.exit(1); });
