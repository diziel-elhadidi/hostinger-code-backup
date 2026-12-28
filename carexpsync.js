'use strict';
// ============================================================================
// carexpsync.js — ٢٨ ديسمبر ٢٠٢٦
// قرار محمد (282245115): «السولار بند على المالك أو العربية بعيد عن العميل».
// السولار اللي **ديزل دفعته** بيتسجل مصروف على العربية، ولازم يتخصم من مستحقات المالك
// في حساب العربية (car_entries) — قبل كده كان بيتسجل كمصروف بس، وحساب العربية مدخل يدوي،
// فالمالك كان بياخد أكتر من حقه.
//
// القواعد (من main):
//   ١) الربط للسولار اللي ديزل دفعته بس: مصروف «وقود» له تعبئة في fuel_fills (expense_code).
//      السولار اللي المالك بيشتريه من جيبه مايتخصمش — هو دفعه خلاص.
//   ٢) سطر واحد لكل مصروف: مفتاح فريد على car_entries.expense_id — التشغيل مرتين مايكررش سطر.
//   ٣) الاتجاهين: المصروف يتلغي/يتعدّل ⇒ السطر يتلغي/يتعدّل. مفيش سطر يتيم.
//   ٤) السطر بيظهر باسم واضح: «وقود — نقلة OP-…» أو «وقود — بدون نقلة».
//   ٥) الصفوف القديمة اللي اتدخلت بإيد: كشف تكرار بس (dupes)، مفيش حذف.
// ============================================================================
const D = require('./db');

const FUEL_CATEGORY = 'وقود';
const CANCELED = /ملغ|مرفوض|محذوف/;

let _ready = false;
function ensure() {
  if (_ready) return;
  const cols = (t) => new Set(D.db.prepare('PRAGMA table_info("' + t + '")').all().map((r) => r.name));
  const cc = cols('car_entries');
  if (cc.size && !cc.has('expense_id')) { try { D.db.exec('ALTER TABLE "car_entries" ADD COLUMN "expense_id" TEXT'); } catch (e) { } }
  try { D.db.exec('CREATE UNIQUE INDEX IF NOT EXISTS ux_car_entries_expense ON car_entries(expense_id) WHERE expense_id IS NOT NULL'); } catch (e) { }
  _ready = true;
}

const isFuel = (e) => String((e && e.category) || '').trim() === FUEL_CATEGORY;
const isCanceled = (e) => !e || !!e.void || CANCELED.test(String(e.status || ''));

// التعبئة اللي ديزل دفعتها = المصروف مربوط بتعبئة في fuel_fills
function fillOf(expCode) {
  try { return D.db.prepare('SELECT code, operation, liters, price, total FROM fuel_fills WHERE expense_code=? LIMIT 1').get(String(expCode)) || null; } catch (e) { return null; }
}

function labelFor(e, fill) {
  const op = fill && fill.operation ? String(fill.operation) : '';
  return FUEL_CATEGORY + ' — ' + (op ? 'نقلة ' + op : 'بدون نقلة');
}

// سطر حساب العربية المرتبط بالمصروف (لو موجود)
function rowOf(expCode) {
  try { return D.db.prepare('SELECT * FROM car_entries WHERE expense_id=? LIMIT 1').get(String(expCode)) || null; } catch (e) { return null; }
}

// ربط/تحديث/إلغاء سطر واحد — العملية الوحيدة اللي بتكتب
function sync(expCode) {
  ensure();
  const code = String(expCode || '');
  if (!code) return { action: 'none' };
  const e = D.db.prepare('SELECT * FROM expenses WHERE code=?').get(code);
  const existing = rowOf(code);
  const should = !!e && isFuel(e) && !isCanceled(e) && !!e.truck && !!fillOf(code);
  if (!should) {
    // مالوش حق يبقى له سطر: نلغي الموجود (مصروف اتلغي / بقى مش على العربية / مش ديزل دفعته)
    if (existing && !existing.void) {
      D.db.prepare('UPDATE car_entries SET void=1 WHERE id=?').run(existing.id);
      D.bump();
      return { action: 'voided', id: existing.id };
    }
    return { action: 'none' };
  }
  const fill = fillOf(code);
  const note = labelFor(e, fill);
  const amount = +e.amount || 0;
  const date = String(e.date || '').slice(0, 10) || null;
  if (existing) {
    const changed = existing.void || +existing.amount !== amount || String(existing.date || '') !== String(date || '') || String(existing.note || '') !== note || String(existing.truck || '') !== String(e.truck || '');
    if (!changed) return { action: 'same', id: existing.id };
    D.db.prepare('UPDATE car_entries SET void=0, amount=?, date=?, note=?, truck=?, category=? WHERE id=?').run(amount, date, note, e.truck, FUEL_CATEGORY, existing.id);
    D.bump();
    return { action: 'updated', id: existing.id };
  }
  const id = Number(D.db.prepare('INSERT INTO car_entries(truck,kind,category,amount,date,note,by_kind,by_code,created_at,void,expense_id) VALUES(?,?,?,?,?,?,?,?,?,0,?)')
    .run(e.truck, 'expense', FUEL_CATEGORY, amount, date, note, 'system', 'carexpsync', D.now(), code).lastInsertRowid);
  D.bump();
  return { action: 'created', id };
}

// كل مصروفات الوقود — للمزامنة الكاملة وللتقارير
function syncAll() {
  ensure();
  const rows = D.db.prepare("SELECT code FROM expenses WHERE category=?").all(FUEL_CATEGORY);
  const out = { created: 0, updated: 0, voided: 0, same: 0, none: 0 };
  for (const r of rows) { const x = sync(r.code); out[x.action] = (out[x.action] || 0) + 1; }
  return out;
}

// كشف التكرار في الصفوف القديمة اللي اتدخلت بإيد — قراءة بس، مفيش حذف
function dupes() {
  ensure();
  const rows = D.db.prepare("SELECT id, truck, date, amount, note, void FROM car_entries WHERE expense_id IS NULL AND kind='expense' AND category=?").all(FUEL_CATEGORY);
  const linked = D.db.prepare('SELECT truck, date, amount FROM car_entries WHERE expense_id IS NOT NULL AND void=0').all();
  const key = (r) => [String(r.truck || ''), String(r.date || ''), Math.round((+r.amount || 0) * 100)].join('|');
  const have = new Set(linked.map(key));
  const hits = rows.filter((r) => !r.void && have.has(key(r)));
  return { scanned: rows.length, duplicates: hits.length, rows: hits.slice(0, 100) };
}

module.exports = { ensure, sync, syncAll, dupes, labelFor, fillOf, FUEL_CATEGORY };
