// TERMS-ACCEPT-RECORD-V1 — قبول شروط الدفع مسجل بالإصدار والتاريخ ومين، والبوابة بتتحقق من المسجل
// node test/TERMS-ACCEPT-RECORD-V1.test.js
const H = require('./_evharness').boot('terms-accept-v1');
const D = require('../db');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 180) : '')); } };
const cookieOf = (r) => { const sc = r.headers['set-cookie'] || r.headers['Set-Cookie'] || []; const arr = Array.isArray(sc) ? sc : [sc]; return arr.map(c => String(c).split(';')[0]).join('; '); };
(async () => {
  try {
    const phone = '01001118881', pw = 'Abc12345';
    // ٣١ ديسمبر ٢٠٢٦: الرقم القومي بقى إجباري في التسجيل (سياسة أحدث من التيست) — من غيره التسجيل ٤٠٠ وده سلوك صح
    const su = await H.call('POST', '/api/signup', { body: { kind: 'client', name: 'عميل شروط', phone, password: pw, client_class: 'فرد', national_id: '29001011234567' } });
    ok(su.status === 200 || su.status === 201, '١) تسجيل من غير accept_terms بيعدي (بيسجّل terms_need)', su.status);
    const lg = await H.call('POST', '/api/login', { headers: { 'x-app-area': 'client' }, body: { username: phone, password: pw, remember: 1 } });
    ok(lg.status === 200, '٢) دخل', lg.status);
    const ck = cookieOf(lg);
    const uid = D.withTest(() => D.db.prepare('SELECT id FROM users WHERE username=?').get(phone).id);
    const ord1 = await H.call('POST', '/api/portal/requests', { cookie: ck, headers: { 'content-length': '400' }, body: { truck_type: 'جامبو', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'بضائع عامة', tons: 10 } });
    ok((ord1.status === 400 || ord1.status === 403) && /need_terms_accept/.test(String(ord1.body)), '٣) طلب من غير قبول ⇒ need_terms_accept', ord1.status + ' ' + String(ord1.body).slice(0, 120));
    ok(/terms_version/.test(String(ord1.body)), '٤) الرد بيقول إصدار الشروط المطلوب', String(ord1.body).slice(0, 160));
    const acc = await H.call('POST', '/api/terms/accept', { cookie: ck, body: { accept: true, source: 'order' } });
    ok(acc.status === 200 && !!acc.json && acc.json.ok, '٥) القبول اتسجل', acc.status + ' ' + String(acc.body).slice(0, 90));
    const row = D.withTest(() => D.db.prepare('SELECT * FROM terms_accept WHERE user_id=? ORDER BY id DESC').get(uid));
    ok(!!row, '٦) صف في terms_accept اتكتب', JSON.stringify(row || null).slice(0, 140));
    ok(row && !!row.version, '٧) الإصدار متسجل', row && row.version);
    ok(row && !!row.accepted_at, '٨) التاريخ/الوقت متسجل', row && row.accepted_at);
    ok(row && String(row.source || '').length > 0, '٩) المصدر متسجل', row && row.source);
    const ord2 = await H.call('POST', '/api/portal/requests', { cookie: ck, headers: { 'content-length': '400' }, body: { truck_type: 'جامبو', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'بضائع عامة', tons: 10 } });
    ok(!/need_terms_accept/.test(String(ord2.body)), '١٠) بعد القبول البوابة مابتعرضش terms تاني', ord2.status + ' ' + String(ord2.body).slice(0, 120));
  } catch (e) { fail++; console.log('FAIL استثناء: ' + (e && e.message)); }
  console.log('\nTERMS-ACCEPT-RECORD-V1: ' + pass + ' ok / ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})();
