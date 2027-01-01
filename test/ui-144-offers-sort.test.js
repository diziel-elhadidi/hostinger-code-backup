'use strict';
// test/ui-144-offers-sort.test.js — UI-144 (جزء ترتيب العروض): ترتيب العروض الواردة في بوابة العميل.
//   الفحص سلوكي على دالة الترتيب نفسها (مش وجود نص): الترتيب بيتغير فعلًا، والقيم ما بتتغيرش،
//   والقايمة الأصلية ما بتتلمسش، والعرض اللي العميل اختاره بيفضل فوق.
const fs = require('node:fs');
const path = require('node:path');
const N = require('./_named')('UI-144');
const S = require('../public/offers-sort.js');

const L = [
  { id: 1, price: 5000, on_time: 0.9, available_date: '2027-02-01', accepted: false },
  { id: 2, price: 3000, on_time: 0.5, available_date: '2027-01-20', accepted: false },
  { id: 3, price: null, on_time: null, available_date: null, accepted: false },
  { id: 4, price: 9000, on_time: 0.99, available_date: '2027-01-05', accepted: true },
];
const ids = (a) => a.map((o) => o.id);

N.ok(JSON.stringify(ids(S.sortOffers(L, 'price_asc'))) === JSON.stringify([4, 2, 1, 3]), 'الأرخص أولاً (والعرض المختار فوق واللي مالهوش سعر آخر واحد)', ids(S.sortOffers(L, 'price_asc')));
N.ok(JSON.stringify(ids(S.sortOffers(L, 'price_desc'))) === JSON.stringify([4, 1, 2, 3]), 'الأغلى أولاً بنفس القواعد', ids(S.sortOffers(L, 'price_desc')));
N.ok(JSON.stringify(ids(S.sortOffers(L, 'available'))) === JSON.stringify([4, 2, 1, 3]), 'أقرب تاريخ متاح الأول', ids(S.sortOffers(L, 'available')));
N.ok(JSON.stringify(ids(S.sortOffers(L, 'ontime'))) === JSON.stringify([4, 1, 2, 3]), 'أعلى التزام أول', ids(S.sortOffers(L, 'ontime')));
N.ok(JSON.stringify(ids(S.sortOffers(L, 'none'))) === JSON.stringify([1, 2, 3, 4]), 'بدون ترتيب = زي ما السيرفر بعتهم', ids(S.sortOffers(L, 'none')));
N.ok(JSON.stringify(ids(S.sortOffers(L, 'كلام مش معروف'))) === JSON.stringify([1, 2, 3, 4]), 'مفتاح ترتيب مش معروف = مفيش ترتيب (مش بيرمي)', ids(S.sortOffers(L, 'كلام مش معروف')));

// القيم ما بتتغيرش + القايمة الأصلية ما بتتلمسش
const before = JSON.stringify(L);
const sorted = S.sortOffers(L, 'price_asc');
N.ok(JSON.stringify(L) === before, 'القايمة الأصلية ما اتلمستش');
N.ok(sorted !== L, 'الترتيب بيرجّع قايمة جديدة مش نفس المرجع');
N.ok(sorted.map((o) => o.price).sort((a, b) => String(a).localeCompare(String(b))).join() === L.map((o) => o.price).sort((a, b) => String(a).localeCompare(String(b))).join(), 'مفيش سعر اتغير أو اتشال');
N.ok(S.sortOffers([], 'price_asc').length === 0 && S.sortOffers(null, 'price_asc').length === 0, 'قايمة فاضية أو مش قايمة = مفيش كسر');

// المختار فوق مهما كان الترتيب
const chosenLast = [{ id: 1, price: 100, accepted: true }, { id: 2, price: 50, accepted: false }];
N.ok(ids(S.sortOffers(chosenLast, 'price_asc'))[0] === 1, 'العرض المختار بيفضل فوق حتى لو أغلى');

// ---- الربط في بوابة الويب ----
const A = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const HTML = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
N.ok(/function offersSorted\(list\)/.test(A) && /window\.dzSortOffers\(list, OFFERS_SORT\)/.test(A), 'البوابة بترتّب بـdzSortOffers بنفس الترتيب المحفوظ');
N.ok(/offersSorted\(m\.offers\)\.map\(/.test(A), 'قايمة العروض المعروضة بقت من الترتيب مش من رد السيرفر زي ما هو');
N.ok(/function offersSortBar\(\)/.test(A) && /offersSortBar\(\),/.test(A), 'شريط اختيار الترتيب مركّب على شاشة «العروض الواردة»');
N.ok(/localStorage\.setItem\('dz-offers-sort'/.test(A), 'اختيار العميل بيتحفظ على جهازه');
const iMod = HTML.indexOf('/offers-sort.js'), iApp = HTML.indexOf('/app.js');
N.ok(iMod > -1 && iApp > iMod, 'offers-sort.js محمّل قبل app.js', { iMod, iApp });

N.done();
