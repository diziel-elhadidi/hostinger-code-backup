'use strict';
// test/offline-maps-1229.test.js — UJ-NEW-23: منطق حزمة الخرائط الأوفلاين (٣٠ ديسمبر ٢٠٢٦)
const O = require('../offlinemaps');

let pass = 0; const fails = [];
const ok = (name, cond, extra) => { if (cond) { pass++; } else { fails.push(name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); } };

// ---------- مربع التغطية ----------
const bb = O.bboxOf([{ lat: 30.0, lng: 31.0 }, { lat: 30.05, lng: 31.02 }], 1000);
ok('bbox موجود', !!bb, bb);
ok('الحد الأدنى للعرض أقل من أقل نقطة', bb.min_lat < 30.0, bb.min_lat);
ok('الحد الأعلى للعرض أكبر من أعلى نقطة', bb.max_lat > 30.05, bb.max_lat);
ok('الطول كمان', bb.min_lng < 31.0 && bb.max_lng > 31.02, [bb.min_lng, bb.max_lng]);
ok('الهامش متسجل', bb.pad_m === 1000, bb.pad_m);
const bbNoPad = O.bboxOf([{ lat: 30.0, lng: 31.0 }], 0);
ok('من غير هامش = النقطة نفسها', bbNoPad.min_lat === 30.0 && bbNoPad.max_lat === 30.0, bbNoPad);
ok('نقط من غير إحداثيات بتتشال', O.bboxOf([{ lat: null, lng: 31 }, { lat: 30, lng: 31 }], 0).points === 1, null);
ok('مفيش نقاط = null', O.bboxOf([], 1000) === null, null);

// ---------- البلاطات ----------
ok('z0 = بلاطة واحدة (0,0)', O.tileX(0, 0) === 0 && O.tileY(0, 0) === 0, [O.tileX(0, 0), O.tileY(0, 0)]);
ok('خط غرينتش شرق = النص', O.tileX(179.9, 1) === 1, O.tileX(179.9, 1));
ok('أقصى الجنوب = آخر صف', O.tileY(-85, 1) === 1, O.tileY(-85, 1));
ok('القاهرة z10 في النطاق الصح', O.tileX(31, 10) > 590 && O.tileX(31, 10) < 610 && O.tileY(30, 10) > 410 && O.tileY(30, 10) < 430, [O.tileX(31, 10), O.tileY(30, 10)]);
const t1 = O.tilesForBbox(bbNoPad, 1);
ok('بلاطة واحدة لنقطة واحدة', t1.length === 1, t1);
ok('البلاطة فيها z/x/y', t1[0].z === 1 && typeof t1[0].x === 'number', t1[0]);

// ---------- خطة البلاطات ----------
const plan = O.tilePlan(bb, { min_zoom: 10, max_zoom: 13, cap: 3000 });
ok('الخطة فيها بلاطات', plan.count > 0, plan.count);
ok('من أقل تكبير لأعلى تكبير', plan.min_zoom === 10 && plan.max_zoom === 13, [plan.min_zoom, plan.max_zoom]);
ok('مش متقصوصة', plan.capped === false, plan.capped);
ok('عدد كل مستوى متسجل', Object.keys(plan.per_zoom).length === 4, plan.per_zoom);
const capped = O.tilePlan(bb, { min_zoom: 8, max_zoom: 16, cap: 20 });
ok('السقف بيقصّ أعلى تكبير', capped.capped === true && capped.max_zoom < 16, { capped: capped.capped, hi: capped.max_zoom });
ok('العدد تحت السقف', capped.count <= 20, capped.count);

// ---------- مزود الخرائط: الإعداد ثم الافتراضي بتاع النظام ----------
const dflt = O.tileConfig({});
ok('من غير إعداد: الافتراضي بتاع النظام (OSM) من meta.js', dflt.ok === true && /openstreetmap/.test(dflt.url) && dflt.source === 'system_default', dflt);
ok('التكبير الافتراضي جاي من النظام مش رقم هنا', dflt.max_zoom === 19 && dflt.max_zoom_source === 'system_default', dflt);
const js = O.tileConfig({ tile_url: 'javascript:alert(1)' });
ok('javascript: مرفوض', js.ok === false && js.code === 'BAD_TILE_URL', js);
ok('data: مرفوض', O.tileConfig({ tile_url: 'data:image/png;base64,xx' }).code === 'BAD_TILE_URL', null);
ok('file: مرفوض', O.tileConfig({ tile_url: 'file:///etc/passwd/{z}/{x}/{y}' }).code === 'BAD_TILE_URL', null);
ok('قالب من غير {z}/{x}/{y} مرفوض', O.tileConfig({ tile_url: 'https://tiles.example.com/all.png' }).code === 'BAD_TILE_URL', null);
const custom = O.tileConfig({ tile_url: 'https://tiles.example.com/{z}/{x}/{y}.png', tile_attribution: '© Example', tile_max_zoom: '17' });
ok('الإعداد بيغلب الافتراضي', custom.ok === true && custom.url === 'https://tiles.example.com/{z}/{x}/{y}.png' && custom.max_zoom === 17 && custom.source === 'settings', custom);
ok('النسبة متسجلة', custom.attribution === '© Example', custom.attribution);
ok('http مسموح', O.tileConfig({ tile_url: 'http://t.example.com/{z}/{x}/{y}.png' }).ok === true, null);
ok('الرسالة بتسمّي المفتاح {key}', /\{key\}/.test(O.LABELS.errors.MISSING_TILE_URL.ar), O.LABELS.errors.MISSING_TILE_URL.ar);

// ---------- بصمة الإصدار ----------
const wps = [{ kind: 'FROM', code: 'A', lat: 30, lng: 31 }, { kind: 'TO', code: 'B', lat: 30.1, lng: 31.1 }];
const v1 = O.packVersion(wps, custom, plan);
ok('البصمة ١٦ حرف', typeof v1 === 'string' && v1.length === 16, v1);
ok('نفس الحزمة = نفس البصمة', O.packVersion(wps, custom, plan) === v1, null);
ok('المسار اتغير = البصمة اتغيرت', O.packVersion([{ kind: 'FROM', code: 'A', lat: 30, lng: 31 }, { kind: 'TO', code: 'B', lat: 30.2, lng: 31.1 }], custom, plan) !== v1, null);
ok('إعدادات الخريطة اتغيرت = البصمة اتغيرت', O.packVersion(wps, O.tileConfig({ tile_url: 'https://y.example.com/{z}/{x}/{y}.png' }), plan) !== v1, null);

// ---------- الوقفات ----------
ok('وقفات JSON بأكواد', O.parseStops('["P2"]')[0].code === 'P2', O.parseStops('["P2"]'));
ok('وقفات مش JSON = فاضي', O.parseStops('P2,P3').length === 0, null);
const places = { A: { code: 'A', name: 'مخزن', lat: 30, lng: 31 }, B: { code: 'B', name: 'ميناء', name_en: 'Port', lat: 30.1, lng: 31.1 }, X: { code: 'X', name: 'من غير إحداثيات' } };
const w = O.waypointsOf({ from_place_id: 'a', to_place_id: 'B', stops: '["X"]' }, places);
ok('٣ وقفات: تحميل · وقفة · تنزيل', w.length === 3 && w.map((x) => x.kind).join(',') === 'FROM,STOP,TO', w.map((x) => x.kind));
ok('الكود اتكبر والاسم من places', w[0].code === 'A' && w[0].name === 'مخزن' && w[2].name_en === 'Port', { from: w[0], to: w[2] });
ok('الوقفة من غير إحداثيات متعلّمة', w[1].has_coords === false, w[1]);

if (fails.length) console.error('✗ ' + fails.length + ' فشل\n' + fails.map((f) => '  ✗ ' + f).join('\n'));
console.log('UJ-NEW-23 — ' + pass + ' ناجح، ' + fails.length + ' فاشل');
process.exit(fails.length ? 1 : 0);
