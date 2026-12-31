'use strict';
// DINSERT-SILENT-DROP — أي عمود مش معرّف على الكيان بيرفض الكتابة **بصوت** (اسم العمود في الرسالة)،
// ومابيتسقطش بهدوء فيدخل الصف ناقص. الحادثة الأصلية: offers.parent_offer اتسقط بصمت.
// الدليل سلوكي: نداء الـAPI الحقيقي + نداء db.insert الحقيقي.
const DIR = require('./_drill').mk('dinsert-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('dinsert');
const D = H.D;
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + m); };
const throws = (fn) => { try { fn(); return null; } catch (e) { return e; } };

(async () => {
  try {
    // ١) على مستوى db.insert: عمود مش معرّف ⇒ رمي بكود واضح واسم العمود
    const e1 = throws(() => D.insert('operations', { status: 'جاري التنفيذ', start_date: '2026-12-30', kolon_mesh_mawgoud: 'x' }, 'test'));
    ok(!!e1, '١) db.insert بيرمي على عمود مش معرّف (مش بيكتب بصمت)');
    ok(e1 && e1.code === 'DINSERT_UNKNOWN_COLUMN', '٢) الكود DINSERT_UNKNOWN_COLUMN', e1 && e1.code);
    ok(e1 && /kolon_mesh_mawgoud/.test(String(e1.message)), '٣) الرسالة بتسمّي العمود الغلط', e1 && e1.message);
    ok(e1 && /operations/.test(String(e1.message)), '٤) والرسالة بتقول الكيان', e1 && e1.message);

    // ٢) الصف ما اتكتبش خالص (مفيش كتابة ناقصة)
    const cnt = (code) => { try { return D.db.prepare('SELECT count(*) c FROM operations WHERE code=?').get(code).c; } catch (x) { return -1; } };
    const before = D.db.prepare('SELECT count(*) c FROM operations').get().c;
    throws(() => D.insert('operations', { status: 'جاري التنفيذ', another_bad_col: 1 }, 'test'));
    const after = D.db.prepare('SELECT count(*) c FROM operations').get().c;
    ok(after === before, '٥) الصف ما اتكتبش بعد الرفض (العدّاد زي ما هو)', before + '→' + after);

    // ٣) الحقول المساعدة اللي بتبدأ بـ _ مش بتتحسب أعمدة (مش بتترفض)
    const e2 = throws(() => D.insert('operations', { status: 'جاري التنفيذ', start_date: '2026-12-30', _helper: 1, __tmp: 2 }, 'test'));
    ok(!e2, '٦) الحقول اللي بتبدأ بـ _ مسموحة (مساعدات داخلية)', e2 && e2.message);

    // ٤) نفس الحارس على كيان تاني (مش خاص بـ operations)
    const e3 = throws(() => D.insert('parties', { name: 'طرف تجربة', no_such_col: 1 }, 'test'));
    ok(!!e3 && e3.code === 'DINSERT_UNKNOWN_COLUMN' && /no_such_col/.test(String(e3.message)), '٧) الحارس على parties كمان وباسم العمود', e3 && e3.message);

    // ٥) الحارس بيشتغل قبل أي كتابة (ترتيب الكود في db.insert: الفحص قبل بناء الأعمدة)
    const dbsrc = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'db.js'), 'utf8');
    const iChk = dbsrc.indexOf('DINSERT-UNKNOWN-COLUMN');
    const iIns = dbsrc.indexOf("const cols = ['code', ...fs_.map", iChk);
    ok(iChk > -1 && iIns > iChk, '٨) الفحص مكتوب قبل سطر الكتابة في db.insert', iChk + '/' + iIns);

    // ٦) الكتابة السليمة لسه شغالة (الحارس مش بيمنع الصفوف الصح)
    let good = null, gErr = null;
    try { good = D.insert('parties', { name: 'طرف سليم', type: 'مورد', tax_class: 'عام' }, 'test'); } catch (e) { gErr = e; good = null; }
    // ملاحظة مسجّلة: D.insert('parties') بيرجّع كود (SP-001) لكن الصف مش بيبان في جدول parties —
    //   يبدو إن parties مكتوبة على جدول تاني/عرض. مش موضوع البند ده، فمش ببني عليه فحص.
    const gcode = String((good && (good.code || good)) || '').trim();
    ok(!gErr && !!gcode, '٩) صف بأعمدة معروفة بيعدّي الحارس من غير خطأ', gErr ? gErr.message : gcode);
    ok(!(gErr && gErr.code === 'DINSERT_UNKNOWN_COLUMN'), '١٠) الحارس مش بيوقف الكتابة السليمة (مفيش DINSERT على أعمدة معروفة)', gErr && gErr.code);
  } catch (e) { bad++; console.log('✗ استثناء: ' + (e && e.message)); }
  try { H.done(null, { pass: n - bad, fail: bad }); } catch (x) { }
  if (bad) process.exitCode = 1;
})();
