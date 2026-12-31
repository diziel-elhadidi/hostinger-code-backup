'use strict';
// test/2884-lic-gov-receipt.named.test.cjs — خدمة الرخصة: صفر افتراضي · تفاوض · إيصال حكومي باعتماد
//   قرار محمد ٣١ ديسمبر: أجر ديزل = ٠ ويتفاوض عليه · الرسوم الحكومية = ٠ لحد إيصال معتمد ·
//   النسبة على المصروف الحكومي من الإعدادات (افتراضي ٠) · الاعتماد بيتسجل في التدقيق.
const S = require('./_stubdb').install();
const D = require('../db');
const L = require('../licservice');
const R = require('./_stubdb').runner();

D.db.exec("CREATE TABLE IF NOT EXISTS trucks (code TEXT PRIMARY KEY, owner1 TEXT, owner2 TEXT, plate TEXT)");
D.db.exec("INSERT OR REPLACE INTO trucks(code,owner1,owner2,plate) VALUES('TR-1','OW-1',NULL,'أ ب ج ١٢٣')");
// سجل التدقيق محتاج reqCtx في الستَب — من غيره actionlog بيسقط بصمت
try { if (!D.reqCtx) D.reqCtx = { getStore: () => ({}) }; } catch (e) {}
D.db.exec("CREATE TABLE IF NOT EXISTS action_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, user_id INTEGER, username TEXT, role TEXT, ip TEXT, surface TEXT, action TEXT, entity TEXT, entity_id TEXT, item_code TEXT, output_ref TEXT, before_json TEXT, after_json TEXT, detail TEXT, request_id TEXT, ok INTEGER, err TEXT)");
L.ensure();

// ١) قبل الطلب: مفيش رقم ثابت — «حسب التفاوض»
const q = L.quote('renew');
R.ok(q.priced === false && q.pricing === 'negotiation' && /التفاوض/.test(String(q.note)), '2884 · الشاشة بتقول «حسب التفاوض» مش رقم ثابت', { priced: q.priced, pricing: q.pricing });
R.ok(q.gov_fee === 0 && q.dizel_fee === 0, '2884 · أجر ديزل والرسوم الحكومية = ٠ افتراضي', q);

// ٢) الطلب بيتفتح من غير رفض «مش مسعّرة» — والسعر بيبدأ صفر
const r1 = L.request('TR-1', 'renew', { party: 'OW-1', actor: 'owner1' });
R.ok(r1.ok && r1.request && Number(r1.request.total) === 0, '2884 · الطلب بيتفتح بسعر ٠ (مفيش رفض 409)', r1.request && { total: r1.request.total, status: r1.request.status });
const id = Number(r1.request.id);

// ٣) التفاوض: الإدارة تحدد أجر ديزل لكل طلب — قبل/بعد
const p1 = L.setPrice(id, { dizel_fee: 450, actor: 'ops1' });
R.ok(p1.after.dizel_fee === 450 && p1.before.dizel_fee === 0 && p1.after.total === 450, '2884 · تفاوض الأجر: ٠ ⇒ ٤٥٠ على الطلب نفسه', p1.after);

// ٤) المصروف الحكومي مايتحسبش من غير إيصال
let noReceipt = null;
try { L.approveReceipt(id, { amount: 800, actor: 'ops1' }); } catch (e) { noReceipt = e; }
R.ok(noReceipt && noReceipt.status === 409, '2884 · اعتماد حكومي من غير إيصال ⇒ ٤٠٩', noReceipt && noReceipt.message);
R.ok(Number(L.list({}).find(x => Number(x.id) === id).gov_fee) === 0, '2884 · الرسوم الحكومية لسه ٠ (مااتحسبتش)', L.list({}).find(x => Number(x.id) === id).gov_fee);

// ٥) المندوب يرفع الإيصال
const rc = L.attachReceipt(id, { file: 'receipts/TR-1-renew.jpg', amount: 800, actor: 'agent1' });
R.ok(rc.request && rc.request.gov_status === 'uploaded', '2884 · الإيصال اتسجل كصورة على الطلب', rc.request && rc.request.gov_status);
R.ok(Number(L.list({}).find(x => Number(x.id) === id).gov_fee) === 0, '2884 · رفع الإيصال لوحده مابيدخلش حساب العميل');

// ٦) الإدارة تعتمد بالمبلغ اللي في الإيصال + نسبة ٥٪ من الإعدادات
D.setSetting('lic_gov_markup_pct', 5);
const ap = L.approveReceipt(id, { amount: 800, actor: 'ops_mgr1' });
R.ok(ap.markup_pct === 5 && ap.after.gov_fee === 840, '2884 · اعتماد ٨٠٠ + ٥٪ ⇒ ٨٤٠ رسوم حكومية', ap.after);
R.ok(ap.after.total === 1290, '2884 · الإجمالي = ٨٤٠ حكومي + ٤٥٠ أجر = ١٢٩٠', ap.after);

// ٧) الاعتماد مسجّل في التدقيق بمين وبكام والصورة
const logs = D.db.prepare("SELECT * FROM action_log WHERE action='lic_gov_approve' ORDER BY id DESC LIMIT 1").get();
const det = (() => { try { return JSON.parse(logs.detail || '{}'); } catch (e) { return {}; } })();
R.ok(logs && Number(det.receipt_amount) === 800 && det.receipt && logs.username === 'ops_mgr1' && Number(det.markup_pct) === 5 && /1290/.test(String(logs.after_json || '')), '2884 · التدقيق فيه مين اعتمد وبكام والصورة والنسبة والنتيجة', logs ? { username: logs.username, det: det, after: logs.after_json } : null);

// ٨) نسبة ٠ افتراضي (إعداد مش موجود)
delete (D.getSettings() || {}).lic_gov_markup_pct;
R.ok(L.markupPct() === 0, '2884 · النسبة ٠ افتراضي لما الإعداد مش موجود');

R.done('2884-lic-gov-receipt');
