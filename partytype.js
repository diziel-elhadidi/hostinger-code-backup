'use strict';
// 2026-12-19 (أمر محمد): نوع الطرف إجباري على مستوى القاعدة — صف واحد نوعه فاضي كان بيوقّع الحساب كله.
// الحساب بقى بيكمل ويكتب الصف في اللوج، لكن البوابة بتمنع إن صف جديد يتكتب من غير نوع.
const MSG = 'نوع الطرف مطلوب: اختار نوع الطرف (عميل / مورد / مالك فرد) قبل الحفظ';
// ٢٥ ديسمبر ٢٠٢٦ (مراجعة كلود على 44d2f024 · بند-١): تريجر التعديل كان بيرفض أي تعديل
// على طرف نوعه فاضي — حتى لو التعديل مش لامس النوع خالص (docverify · keyaccounts بيكتبوا
// الصف كله). المطلوب: يمنع **بس** لما نوع كان مكتوب وبيتفرّغ.
const CLEAR = "NEW.type IS NULL OR TRIM(NEW.type) = ''";
const LOST = "(OLD.type IS NOT NULL AND TRIM(OLD.type) <> '') AND (" + CLEAR + ")";
const CONDS = [
  ['parties_type_required_ins', 'BEFORE INSERT ON parties', CLEAR],
  ['parties_type_required_upd', 'BEFORE UPDATE OF type ON parties', LOST]
];
function install(db) {
  let n = 0;
  for (const [name, when, cond] of CONDS) {
    db.exec('DROP TRIGGER IF EXISTS ' + name);
    db.exec("CREATE TRIGGER " + name + " " + when + " WHEN " + cond + " BEGIN SELECT RAISE(ABORT, '" + MSG + "'); END");
    n++;
  }
  return n;
}
function installed(db) {
  try { return db.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE type='trigger' AND name LIKE 'parties_type_required_%'").get().c; } catch (e) { return 0; }
}
module.exports = { install, installed, MSG };
