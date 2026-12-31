'use strict';
// OFFER-PLACES-FREE-TEXT — مكان التحميل/التفريغ في العرض لازم يكون من كتالوج الأماكن المعتمد.
// كان PUT /api/offers/<code> بيقبل نص حر («مكان-وهمي-٩٩٩-غير-موجود») ⇒ ٢٠٠ والقيمة تتخزن.
const DIR = require('./_drill').mk('offplaces-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('offplaces');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + m); };

(async () => {
  try {
    const u = H.user('owner-places', 'admin'); const ck = H.sess(u);
    H.ins('parties', { code: 'CL-P1', name: 'عميل أماكن', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة' });
    // بوابات التسعير (وثائق العميل) لازم تعدّي عشان نوصل لفحص المكان نفسه
    for (const k of ['السجل التجاري', 'البطاقة الضريبية', 'البطاقة الضريبية ', 'سجل تجاري']) {
      try { H.ins('attachments', { entity: 'parties', ref_code: 'CL-P1', kind: k, name: k + '.pdf', review: 'معتمد' }); } catch (e) { }
    }
    H.ins('offers', { code: 'OF-P1', date: '2026-12-29', client: 'CL-P1', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', tons: 20, calc: 'بالوزن (طن)', unit: 'طن', qty_plan: 20, sales_emp: 'sales1' });

    // ١) مكان وهمي ⇒ ٤٠٠ ومش بيتخزن
    const r1 = await H.call('PUT', '/api/offers/OF-P1', { cookie: ck, body: { from_place: 'مكان-وهمي-٩٩٩-غير-موجود' } });
    ok(r1.status === 400, '١) مكان تحميل وهمي ⇒ ٤٠٠', r1.status + ' ' + JSON.stringify(r1.json).slice(0, 120));
    ok(/مش في قائمة الأماكن|الأماكن المعتمدة/.test(String((r1.json && r1.json.error) || '')), '٢) ورسالة بتقول إنه مش في قايمة الأماكن', r1.json && r1.json.error);
    const row1 = H.D.db.prepare('SELECT from_place FROM offers WHERE code=?').get('OF-P1');
    ok(row1 && row1.from_place === 'القاهرة', '٣) القيمة القديمة ما اتغيّرتش', row1 && row1.from_place);

    // ٢) مكان تفريغ وهمي ⇒ ٤٠٠
    const r2 = await H.call('PUT', '/api/offers/OF-P1', { cookie: ck, body: { to_place: 'وهمي-٤٥٦' } });
    ok(r2.status === 400, '٤) مكان تفريغ وهمي ⇒ ٤٠٠', r2.status);

    // ٣) مكان معتمد ⇒ ٢٠٠ وبيتخزن
    const r3 = await H.call('PUT', '/api/offers/OF-P1', { cookie: ck, body: { from_place: 'الجيزة' } });
    ok(r3.status === 200, '٥) مكان من الكتالوج ⇒ ٢٠٠', r3.status + ' ' + JSON.stringify(r3.json).slice(0, 100));
    const row3 = H.D.db.prepare('SELECT from_place FROM offers WHERE code=?').get('OF-P1');
    ok(row3 && row3.from_place === 'الجيزة', '٦) والقيمة اتخزنت فعلًا', row3 && row3.from_place);

    // ٤) الكتابة الجديدة (POST) بنفس القاعدة
    const r4 = await H.call('POST', '/api/offers', { cookie: ck, body: { client: 'CL-P1', date: '2026-12-30', from_place: 'مكان-وهمي-٩٩٩', to_place: 'أسيوط', tons: 10, status: 'جديد' } });
    ok(r4.status === 400, '٧) إنشاء عرض بمكان وهمي ⇒ ٤٠٠', r4.status);
    const cnt = H.D.db.prepare("SELECT count(*) c FROM offers WHERE from_place LIKE 'مكان-وهمي%'").get().c;
    ok(cnt === 0, '٨) مفيش أي عرض اتخزن بمكان وهمي', cnt);

    // ٥) الفحص في مكان واحد: reqPlaces في server.js
    const srv = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'server.js'), 'utf8');
    ok(/OFFER-PLACES-FREE-TEXT/.test(srv) && /geocatalog/.test(srv.slice(srv.indexOf('function reqPlaces'), srv.indexOf('function reqPlaces') + 1200)), '٩) الفحص مكتوب جوّه reqPlaces (مكان واحد)');
  } catch (e) { bad++; console.log('✗ استثناء: ' + (e && e.message)); }
  try { H.done(null, { pass: n - bad, fail: bad }); } catch (x) { }
  if (bad) process.exitCode = 1;
})();
