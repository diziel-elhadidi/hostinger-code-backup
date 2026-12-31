'use strict';
// UJ-ORDER-02 — المدقات: نقاط تحميل/تسليم متعددة على الطلب (من وإلى + نقاط إضافية).
// الوحدة public/order-stops.js (أقصى ١٢ نقطة، كل نقطة نوع ومكان) + نفس التحقق على السيرفر.
const path = require('node:path');
const OS = require(path.join(__dirname, '..', 'public', 'order-stops.js'));
const DIR = require('./_drill').mk('ujorder02-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('ujorder02');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + m); };

(async () => {
  try {
    // ===== ١) الوحدة (اللي الشاشة بتستخدمها) =====
    ok(OS.MAX === 12, '١) الحد الأقصى ١٢ نقطة', OS.MAX);
    ok(OS.validate([]).ok === true, '٢) قايمة فاضية سليمة');
    ok(OS.validate([{ type: 'load', place: 'القاهرة' }, { type: 'unload', place: 'أسيوط' }]).ok === true, '٣) نقطتين بمكانهم سليمين');
    const noPlace = OS.validate([{ type: 'load', place: '' }]);
    ok(noPlace.ok === false && /من غير مكان/.test(noPlace.errors.join(' ')), '٤) نقطة من غير مكان ⇒ خطأ', noPlace.errors.join(' | '));
    const tooMany = OS.validate(Array.from({ length: 13 }, (_, i) => ({ type: 'load', place: 'مكان ' + i })));
    ok(tooMany.ok === false && /أقصى عدد/.test(tooMany.errors.join(' ')), '٥) ١٣ نقطة ⇒ خطأ', tooMany.errors.join(' | '));
    ok(OS.normalizeStop({ place: '  القاهرة  ', type: 'UNLOAD' }).type === 'unload', '٦) النوع بيتطبع (unload) والمسافات بتتشال');
    ok(OS.toPayload([{ place: 'القاهرة', type: 'load' }, { place: '', type: 'load' }]) === JSON.stringify([{ type: 'load', place: 'القاهرة' }]), '٧) toPayload بيشيل النقط الفاضية');

    // ===== ٢) السيرفر: نفس الحدود =====
    const u = H.user('owner-uj02', 'admin'); const ck = H.sess(u);
    H.ins('parties', { code: 'CL-U2', name: 'عميل نقاط', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة' });
    H.ins('offers', { code: 'OF-U2', date: '2026-12-29', client: 'CL-U2', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', tons: 20, calc: 'بالوزن (طن)', unit: 'طن', qty_plan: 20, sales_emp: 'sales1' });

    const many = await H.call('PUT', '/api/offers/OF-U2', { cookie: ck, body: { stops: Array.from({ length: 13 }, () => ({ type: 'load', place: 'القاهرة' })) } });
    ok(many.status === 400 && /أقصى عدد نقاط/.test(String((many.json && many.json.error) || '')), '٨) ١٣ نقطة على السيرفر ⇒ ٤٠٠', many.status + ' ' + (many.json && many.json.error));
    const empty = await H.call('PUT', '/api/offers/OF-U2', { cookie: ck, body: { stops: [{ type: 'load', place: '' }] } });
    ok(empty.status === 400 && /من غير مكان/.test(String((empty.json && empty.json.error) || '')), '٩) نقطة من غير مكان ⇒ ٤٠٠', empty.status + ' ' + (empty.json && empty.json.error));
    const ghost = await H.call('PUT', '/api/offers/OF-U2', { cookie: ck, body: { stops: [{ type: 'load', place: 'مكان-وهمي-٩٩٩' }] } });
    ok(ghost.status === 400 && /قائمة الأماكن/.test(String((ghost.json && ghost.json.error) || '')), '١٠) نقطة على مكان مش معتمد ⇒ ٤٠٠', ghost.status + ' ' + (ghost.json && ghost.json.error));
    const good = await H.call('PUT', '/api/offers/OF-U2', { cookie: ck, body: { stops: [{ type: 'load', place: 'القاهرة' }, { type: 'unload', place: 'الجيزة' }] } });
    ok(good.status === 200, '١١) نقطتين معتمدتين ⇒ ٢٠٠', good.status + ' ' + JSON.stringify(good.json).slice(0, 100));
    const row = H.D.db.prepare('SELECT stops FROM offers WHERE code=?').get('OF-U2');
    let saved = null; try { saved = JSON.parse(row.stops || 'null'); } catch (e) { saved = null; }
    ok(Array.isArray(saved) && saved.length === 2, '١٢) النقطتين اتخزنوا على العرض', row && String(row.stops).slice(0, 120));
  } catch (e) { bad++; console.log('✗ استثناء: ' + (e && e.message)); }
  try { H.done(null, { pass: n - bad, fail: bad }); } catch (x) { }
  if (bad) process.exitCode = 1;
})();
