'use strict';
// 2026-12-22 (أمر محمد 222124503 عبر main): الرقم القومي آخر ٤ لغير الأدمن/الـHR، كامل للأدمن بس.
// التلاتة: نقطة عرض الصفوف (visibleRow = المسار اللي الطباعة والواجهة بيقروا منه) · التصدير · nidguard.
const path = require('node:path');
const DIR = require('./_drill').mk('nidmask-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('nidmask');
const NG = require('../nidguard');
const EX = require('../exportkit');
const SRV = require('../server');
const NID = '29501011234567';
const FD = (typeof NG.forDisplay === 'function') ? NG.forDisplay : ((v) => v);   // قبل الإصلاح: مفيش تقنيع
const SH = (r, u) => NG.shown(r, u);
const MASKED = '••••••••••4567';
const admin = { username: 'adm', role: 'admin' };
const hr = { username: 'hr', role: 'hr_officer' };
const sales = { username: 'sls', role: 'sales' };
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + x : '')); } else console.log('✓ ' + m); };

// ١) nidguard
ok(typeof NG.mask === 'function' && NG.mask(NID) === MASKED, '١) mask = آخر ٤');
ok(FD(NID, admin) === NID && FD(NID, hr) === NID, '٢) الأدمن والـHR بيشوفوا الكامل');
ok(FD(NID, sales) === MASKED, '٣) غيرهم مقنّع');
ok(FD(NID, undefined) === MASKED, '٤) من غير مستخدم = مقنّع (fail-closed)');
ok(NG.shown({ national_id: NID }, sales) === MASKED, '٥) shown لغير الأدمن مقنّع');
ok(NG.shown({ national_id: NID, id_is_placeholder: 1 }, admin) === 'مؤقت — قيد الاستكمال', '٦) المؤقت زي ما هو');

// ٢) نقطة عرض الصفوف — نفس اللي راوت /api/<entity> بيبني بيها ردّه (الطباعة والواجهة)
const row = { code: 'P-NID', name: 'طرف اختبار', national_id: NID, type: 'عميل', status: 'نشط' };
const VR = (typeof SRV.visibleRow === 'function') ? SRV.visibleRow : () => ({});
const vS = VR('parties', row, sales);
const vA = VR('parties', row, admin);
ok(vS && vS.national_id === MASKED, '٧) صف القايمة لغير الأدمن مقنّع', vS && vS.national_id);
ok(vA && vA.national_id === NID, '٨) صف القايمة للأدمن كامل', vA && vA.national_id);

// ٣) التصدير — على drivers (١٥٦ صف على برود)
let _ins = 'not-run';
try { H.ins('drivers', { code: 'DRV-NID-T', name: 'سائق اختبار', national_id: NID, status: 'نشط' }); _ins = 'inserted'; } catch (e) { _ins = 'ERR ' + e.message; }
const bS = EX.build('drivers', sales, { limit: 5000 });
const bA = EX.build('drivers', admin, { limit: 5000 });
const flat = (b) => (b.body || []).map((r) => r.join('|')).join('\n');
const hasNidCol = (bS.head || []).some((h) => /قومي|سجل/.test(String(h)));
ok(hasNidCol && !flat(bS).includes(NID), '٩) CSV لغير الأدمن مفيهوش الرقم كامل', 'col=' + hasNidCol + ' rows=' + (bS.body || []).length + ' ' + _ins);
ok(hasNidCol && flat(bA).includes(NID), '١٠) CSV للأدمن فيه الرقم كامل', 'rowsA=' + (bA.body || []).length);

// ٤) المستند الرسمي: صاحب الرقم كامل · شخص تاني في نفس المستند مقنّع (قرار محمد 222124503)
const docRow = { code: 'DRV-NID-T', national_id: NID };
ok(NG.official(docRow, { username: 'drv-own', party: 'DRV-NID-T', role: 'driver' }) === NID, '١١) صاحب المستند بيشوف رقمه كامل');
ok(NG.official(docRow, { username: 'cli-other', party: 'CL-OTHER', role: 'client' }) === MASKED, '١٢) شخص تاني في نفس المستند مقنّع');

console.log((bad ? 'FAIL' : 'OK') + ' nidmask — ' + (n - bad) + '/' + n);
process.exit(bad ? 1 : 0);
