'use strict';
// NO-TRUCK-PASSES-DOC-GATE — بوابة توثيق العربيات: ليه ولا عربية من النشطة بتعدّي؟
//   البوابـة ٧٠٪. التأمين ٣٠ + الرخصة ٢٥ = ٥٥ بس. الناقص الإجباري: «إثبات الملكية أو التوكيل» (١٥) و«صور العربية» (١٠).
//   بغير الاتنين دول العربية مستحيل تعدّي، مهما رفعت مستندات اختيارية.
//   node test/NO-TRUCK-PASSES-DOC-GATE.test.js
const fs = require('node:fs'), path = require('node:path');
let fails = 0, passes = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { passes++; console.log('ok ' + l); } };

const DIR = require('./_drill').mk('truckgate-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';

const D = require('../db');
const DS = require('../docscore');
const AK = require('../attachkinds');
DS.ensure && DS.ensure();

const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => { const h = cols(t); const k = Object.keys(o).filter((x) => h.has(x)); return Number(D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])).lastInsertRowid); };
const T = 'TR-GATE1';
ins('trucks', { code: T, plate: 'GATE-123', type: 'تريلا فرش', status: 'نشط', is_test: 0 });
const att = (kind, name) => { const id = ins('attachments', { entity: 'trucks', ref_code: T, kind, name, mime: 'application/pdf', size: 1, stored: 'x', review: 'معتمد', created_at: '2026-12-20' }); D.bump(); return id; };
const sc = () => DS.compute('trucks', T);
const gate = () => DS.gate('trucks', T);

// ١) التأمين + الرخصة بس — ده اللي ٥٥ عربية واقفة عنده
const aIns = att('التأمين', 'ins.pdf'), aLic = att('رخصة عربية', 'lic.pdf');
DS.approve({ entity: 'trucks', code: T, kind: 'insurance', attachment_id: aIns });
DS.approve({ entity: 'trucks', code: T, kind: 'truck_licence', attachment_id: aLic });
const s1 = sc(), g1 = gate();
ok(s1 && s1.score === 55, '١) التأمين + الرخصة = ٥٥٪ بالظبط', s1 && s1.score);
ok(g1 && g1.ok === false && g1.min === 70, '٢) والبوابة ٧٠ ⇒ مرفوض', g1 && { ok: g1.ok, min: g1.min, why: g1.why });
ok(g1 && (g1.missing || []).join('|').includes('إثبات الملكية') && (g1.missing || []).join('|').includes('صور العربية'), '٣) والناقص بالاسم: إثبات الملكية أو التوكيل + صور العربية', g1 && g1.missing);

// ٢) مستند اختياري (جهاز التتبع) مايكفيش — لازم الإجباري
D.db.prepare("UPDATE trucks SET gps_no='GPS-9' WHERE code=?").run(T); D.bump();
const g2 = gate();
ok(g2 && g2.ok === false, '٤) جهاز التتبع (اختياري) مايكفيش — لسه مرفوض', g2 && { score: g2.score, ok: g2.ok, missing: g2.missing });

// ٣) إثبات الملكية/التوكيل = +١٥ ⇒ ٧٠ وبتعدّي
const aOwn = att('إثبات ملكية', 'own.pdf');
DS.approve({ entity: 'trucks', code: T, kind: 'ownership', attachment_id: aOwn });
const s3 = sc(), g3 = gate();
ok(s3 && s3.score === 80 && g3 && g3.ok === true, '٥) + إثبات الملكية (مع جهاز التتبع) ⇒ ٨٠٪ والبوابة عدّت', { score: s3 && s3.score, ok: g3 && g3.ok });

// ٤) صور العربية = +١٠ ⇒ ٨٠ وكله مكتمل
const aPh = att('صورة العربية — أمامي', 'p.jpg');
DS.approve({ entity: 'trucks', code: T, kind: 'photos', attachment_id: aPh });
const s4 = sc();
ok(s4 && s4.score === 90 && (s4.missing || []).length === 0, '٦) + صور العربية ⇒ ٩٠٪ ومفيش ناقص', s4 && { score: s4.score, missing: s4.missing });

// ٥) اللي بيتفع عمليًا: المرفق اللي الستاف بيرفعه بالنوع القديم بيتطبّع للنوع المطلوب
ok(AK.canonKind('صورة العربية') === 'صورة العربية — أمامي', '٧) «صورة العربية» اللي بترفعها الشاشة = النوع المطلوب', AK.canonKind('صورة العربية'));
ok(AK.canonKind('إثبات الملكية') === 'توكيل', '٨) «إثبات الملكية» = «توكيل» المطلوب في البوابة', AK.canonKind('إثبات الملكية'));

// ٦) مستند مرفوع من غير اعتماد بشري مايحسبش
const T2 = 'TR-GATE2';
ins('trucks', { code: T2, plate: 'GATE-456', type: 'تريلا فرش', status: 'نشط', is_test: 0 });
const b1 = Number(D.db.prepare(`INSERT INTO attachments (entity, ref_code, kind, name, mime, size, stored, review, created_at) VALUES ('trucks',?,?,?,?,1,'x','قيد المراجعة','2026-12-20')`).run(T2, 'التأمين', 'i.pdf').lastInsertRowid);
D.bump();
const s5 = DS.compute('trucks', T2);
ok(s5 && s5.score === 0, '٩) مرفق لسه «قيد المراجعة» مايحسبش في النسبة (الاعتماد البشري شرط)', s5 && s5.score);

try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
console.log(fails ? 'FAILED ' + fails : 'PASS ' + passes);
process.exit(fails ? 1 : 0);
