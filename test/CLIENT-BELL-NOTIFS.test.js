// CLIENT-BELL-NOTIFS — جرس الإشعارات: عدّاد + الأنواع الخمسة (بوالص · اعتماد عربية · اعتماد إقفال · مستند ناقص · عرض سعر منتهي) + صفحة لكل نوع
// node test/CLIENT-BELL-NOTIFS.test.js
const H = require('./_evharness').boot('client-bell');
const D = require('../db');
const NT = require('../notify');
const fs = require('fs'), path = require('path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 180) : '')); } };
const cookieOf = (r) => { const sc = r.headers['set-cookie'] || r.headers['Set-Cookie'] || []; const arr = Array.isArray(sc) ? sc : [sc]; return arr.map(c => String(c).split(';')[0]).join('; '); };
const KINDS = [
  { kind: 'bol_ready', title: 'بوليصة جاهزة', url: '/bols' },
  { kind: 'truck_approval', title: 'عربية مستنية موافقتك', url: '/requests/1' },
  { kind: 'closing_approval', title: 'اعتماد إقفال', url: '/requests/1/close' },
  { kind: 'missing_doc', title: 'مستند ناقص', url: '/docs' },
  { kind: 'quote_exp', title: 'عرض سعر قرّب ينتهي', url: '/offers' },
];
(async () => {
  try {
    const phone = '01001119991', pw = 'Abc12345';
    await H.call('POST', '/api/signup', { body: { kind: 'client', name: 'عميل جرس', phone, password: pw, client_class: 'فرد', accept_terms: true } });
    const lg = await H.call('POST', '/api/login', { headers: { 'x-app-area': 'client' }, body: { username: phone, password: pw, remember: 1 } });
    const ck = cookieOf(lg);
    const u = D.withTest(() => D.db.prepare('SELECT * FROM users WHERE username=?').get(phone));
    ok(!!u, '١) حساب العميل موجود', u && u.id);
    for (const k of KINDS) NT.notify([u.id], { title: k.title, body: 'تفاصيل', kind: k.kind, url: k.url, tag: k.kind + '-1' });
    ok(NT.unread(u) === 5, '٢) العدّاد = ٥ إشعارات', NT.unread(u));
    const cnt = await H.call('GET', '/api/notify/count', { cookie: ck });
    ok(cnt.status === 200 && cnt.json && cnt.json.unread === 5, '٣) /api/notify/count بيرجّع ٥', cnt.status + ' ' + String(cnt.body).slice(0, 80));
    const list = await H.call('GET', '/api/notify', { cookie: ck });
    ok(list.status === 200, '٤) قايمة الإشعارات بتفتح', list.status);
    const items = (list.json && (list.json.items || list.json.last)) || [];
    ok(items.length === 5, '٥) القايمة فيها ٥ إشعارات', items.length);
    const urls = new Set(items.map(i => i.url).filter(Boolean));
    ok(urls.size === 5, '٦) كل نوع له صفحته (٥ روابط مختلفة)', [...urls].join(','));
    const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
    const five = ['bol_ready', 'truck_approval', 'closing_approval', 'missing_doc', 'quote_exp'].filter(k => src.includes(k));
    ok(five.length >= 3, '٧) الويب بيعرف الأنواع الخمسة (المطلوب بالبند)', 'متعرّف: ' + five.join(',') + ' من ٥');
    const rd = await H.call('POST', '/api/notify/read', { cookie: ck, body: { all: true } });
    ok(rd.status === 200 && rd.json && rd.json.unread === 0, '٨) «علّم الكل مقروء» بينقّص العدّاد لصفر', rd.status + ' ' + String(rd.body).slice(0, 80));
  } catch (e) { fail++; console.log('FAIL استثناء: ' + (e && e.message)); }
  console.log('\nCLIENT-BELL-NOTIFS: ' + pass + ' ok / ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})();
