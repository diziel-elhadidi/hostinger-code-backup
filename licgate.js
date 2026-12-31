'use strict';
// بوابة الترخيص — قرار محمد 2026-12-10 (عبر Main)، نسخة ٢:
//   • القفل على الاتنين: رخصة السواق + ترخيص الشاحنة والتأمين.
//   • الترخيص الفارغ = غير مرخص (لا «لا بيانات»).
//   • لا تجاوز لأي دور — حتى مدير النظام.
//   • قائمة سماح تلقائية: أي سائق عنده نقلة في آخر ٣٠ يوم يعدي من غير رخصة (تُحسب كل يوم من operations).
//   • مهلة ١٤ يوم لأي سواق جديد من تاريخ تسجيله، وبعدها يتقفل لوحده.
//   • الباقي خارج الاثنين: لا رخصة = لا نقلة.
//   • إشعارات: ٣٠/١٥/٧/١ قبل انتهاء الرخصة + ٣/١/انتهاء لمهلة السواق الجديد، مرة واحدة في اليوم لكل كيان.
//   • تقرير شفافية: مين في القايمة وليه، ومين عنده مهلة وامتى تخلص.
const D = require('./db');

const TZ = 'Africa/Cairo';
const ALERT_DAYS = [30, 15, 7, 1];      // إشعارات انتهاء الرخصة نفسها
const AUTO_TRIP_DAYS = 30;              // نقلة في آخر ٣٠ يوم = في القايمة تلقائيًا
const GRACE_DAYS = 14;                  // مهلة السواق الجديد من تاريخ التسجيل
const GRACE_ALERT_DAYS = [3, 1];        // تنبيه قبل نهاية المهلة (و ٠ = آخر يوم)
const STAFF = ['admin', 'ops_mgr', 'executive'];

function cairoToday(d) {   // تاريخ القاهرة (لا UTC)
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(d || new Date()).reduce((o, x) => (o[x.type] = x.value, o), {});
  return `${f.year}-${f.month}-${f.day}`;
}
const isoDate = (v) => String(v == null ? '' : v).trim().slice(0, 10);
const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s);
function addDays(day, n) { return new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10); }
function daysLeft(exp, today) {   // null = غير مسجل أو صيغة خطأ
  const s = isoDate(exp);
  if (!isDay(s)) return null;
  const a = Date.parse(s + 'T00:00:00Z'), b = Date.parse(String(today || cairoToday()) + 'T00:00:00Z');
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.round((a - b) / 86400000);
}

const driverOf = (code) => { try { return D.db.prepare('SELECT code,name,license_no,license_exp,status,created_at,user_id FROM drivers WHERE 1=1' + D.noTest('drivers') + ' AND code=?').get(String(code)) || null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'licgate.js:36' }); return null; } };
const truckOf = (code) => { try { return D.db.prepare('SELECT code,head_plate,head_exp,insurance_exp,status FROM trucks WHERE 1=1' + D.noTest('trucks') + ' AND code=?').get(String(code)) || null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'licgate.js:37' }); return null; } };
const driverName = (d) => String((d && d.name) || '').trim();

// فحص ناقل واحد: يرجع مشكلة أو null
function driverIssue(code, today) {
  const d = driverOf(code);
  if (!d) return { kind: 'driver', code: String(code), field: 'license_exp', days: null, msg: `الناقل ${code} غير موجود في سجل السائقين` };
  const dl = daysLeft(d.license_exp, today), name = driverName(d);
  if (dl === null) return { kind: 'driver', code: d.code, field: 'license_exp', days: null, msg: `رخصة ${name || 'السواق'} غير مسجّلة — الترخيص الفارغ = غير مرخص` };
  if (dl < 0) return { kind: 'driver', code: d.code, field: 'license_exp', days: dl, msg: `رخصة ${name || 'السواق'} منتهية من ${-dl} يوم (${isoDate(d.license_exp)})` };
  return null;
}
// فحص عربية واحدة: ترخيص + تأمين
function truckIssues(code, today) {
  const t = truckOf(code);
  if (!t) return [{ kind: 'truck', code: String(code), field: 'head_exp', days: null, msg: `المركبة ${code} غير موجودة في سجل الشاحنات` }];
  const out = [];
  for (const [field, label] of [['head_exp', 'ترخيص العربية'], ['insurance_exp', 'تأمين العربية']]) {
    const dl = daysLeft(t[field], today), plate = String(t.head_plate || '').trim();
    if (dl === null) out.push({ kind: 'truck', code: t.code, field, days: null, msg: `${label} ${plate || t.code} غير مسجّل — الترخيص الفارغ = غير مرخص` });
    else if (dl < 0) out.push({ kind: 'truck', code: t.code, field, days: dl, msg: `${label} ${plate || t.code} منتهٍ من ${-dl} يوم (${isoDate(t[field])})` });
  }
  return out;
}

// قايمة السماح اليدوية (الإعدادات) — تُضاف فوق التلقائي، لا بدلًا منه
function allowSet() {
  let v = [];
  try { v = D.getSettings().licgate_allow; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'licgate.js:65' }); v = []; }
  if (typeof v === 'string') v = v.split(/[\s,]+/);
  return new Set((Array.isArray(v) ? v : []).map((x) => String(x == null ? '' : x).trim()).filter(Boolean));
}

const IMPORT_SOURCES = new Set(['كشوف الاسيوطي']);   // 2026-12-14: الإعفاء مخصوص بدفعة الاستيراد التاريخية الخاصة بـ٢٠٢٦-١٢-١٤ (٢٤٩ نقلة، استيراد واحد). أي استيراد جديد بنفس الاسم يجب أن يظهر في التدقيق لا أن يعدي ساكتًا — لذلك noteImportedSkip يسجل أول تخطٍّ مرة واحدة في كل تشغيل.
const isImported = (src) => IMPORT_SOURCES.has(String(src == null ? '' : src).trim());
let _impLoggedOnce = false;
function noteImportedSkip(user, code, src) {   // سطر تدقيق واحد أول مرة فقط، حتى يظهر أي استيراد مستقبلي بنفس المصدر
  if (_impLoggedOnce) return false;
  _impLoggedOnce = true;
  try { D.audit(user || 'النظام', 'op_license_exempt_imported', 'operations', String(code || ''), { source: String(src || ''), note: 'أول تخطٍّ لبوابة التراخيص بسبب دفعة الاستيراد التاريخية 2026-12-14' }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'licgate.js:76' });}
  return true;
}

// آخر نقلة لكل سواق — من operations (تاريخ التسليم، وإلا بدء النقلة، وإلا تاريخ الإنشاء)
// بند 499 (2026-12-17): النقلة الملغاة مش نقلة — مش بتدخل في قايمة السماح التلقائية (كانت بتدّي السواق إعفاء ٣٠ يوم وهو ما ساقش)
function tripLastMap() {
  const m = new Map();
  let rows = [];
  try { rows = D.db.prepare("SELECT driver,start_date,delivery_date,created_at FROM operations WHERE COALESCE(driver,'')<>'' AND COALESCE(status,'')<>'ملغاة'" + D.noTest('operations')).all(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'licgate.js:85' }); return m; }
  for (const r of rows) {
    const d = isoDate(r.delivery_date) || isoDate(r.start_date) || isoDate(r.created_at);
    if (!isDay(d)) continue;
    const k = String(r.driver).trim(), prev = m.get(k);
    if (!prev || d > prev) m.set(k, d);
  }
  return m;
}
// القايمة التلقائية: سواقين عندهم نقلة في آخر ٣٠ يوم → code => تاريخ آخر نقلة
function autoSet(today, lastMap) {
  const day = today || cairoToday(), from = addDays(day, -AUTO_TRIP_DAYS);
  const m = lastMap || tripLastMap(), out = new Map();
  for (const [code, last] of m) if (last >= from && last <= day) out.set(code, last);
  return out;
}
// مهلة السواق الجديد: من تاريخ التسجيل لحد ١٤ يوم
function graceOf(code, today) {
  const d = driverOf(code);
  if (!d) return null;
  const start = isoDate(d.created_at);
  if (!isDay(start)) return null;
  const end = addDays(start, GRACE_DAYS), left = daysLeft(end, today || cairoToday());
  return { start, end, days_left: left, active: left >= 0 };
}

// ===== الفحص الذي يُنادى منه إنشاء/تعديل النقلة =====
function check(o) {
  const today = cairoToday(), issues = [], waived = [];
  const manual = allowSet(), lastMap = tripLastMap(), auto = autoSet(today, lastMap);
  const dcode = String((o && o.driver) || '').trim(), tcode = String((o && o.truck) || '').trim(), ccode = String((o && o.client) || '').trim();
  if (dcode) {
    const i = driverIssue(dcode, today);
    if (!i) { /* رخصة سارية */ }
    else if (manual.has(dcode)) waived.push({ kind: 'driver', code: dcode, why: 'manual', reason: 'في قايمة السماح اليدوية' });
    else if (auto.has(dcode)) waived.push({ kind: 'driver', code: dcode, why: 'recent_trip', last_trip: auto.get(dcode), reason: `عنده نقلة في آخر ${AUTO_TRIP_DAYS} يوم (آخر نقلة ${auto.get(dcode)})` });
    else {
      const g = graceOf(dcode, today);
      if (g && g.active) waived.push({ kind: 'driver', code: dcode, why: 'grace', grace_end: g.end, days_left: g.days_left, reason: `مهلة سواق جديد لحد ${g.end} (باقي ${g.days_left} يوم)` });
      else {
        if (g && g.end) i.msg += ` — ومهلة السواق الجديد خلصت يوم ${g.end}`;
        issues.push(i);
      }
    }
  }
  if (tcode) { if (manual.has(tcode)) waived.push({ kind: 'truck', code: tcode, why: 'manual', reason: 'في قايمة السماح اليدوية' }); else for (const i of truckIssues(tcode, today)) issues.push(i); }
  if (tcode) {   // 2026-12-10 (بند ٢): رخصة النقل البري للناقل — شرط واحد هنا لا في server.js
    try { const _tr = D.db.prepare('SELECT supplier FROM trucks WHERE 1=1' + D.noTest('trucks') + ' AND code=?').get(tcode); const _sp = _tr && _tr.supplier ? D.db.prepare('SELECT * FROM parties WHERE code=?').get(_tr.supplier) : null; const _cg = carrier(_sp); if (!_cg.ok) issues.push({ kind: 'carrier', code: (_sp && _sp.code) || '', msg: _cg.why }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'licgate.js:132' });}
  }
  for (const i of docsIssues(tcode, dcode, ccode)) issues.push(i);   // بوابة المستندات التلاتة (رخصة · تأمين · وش السواق)
  return { ok: issues.length === 0, issues, today, driver: dcode || null, truck: tcode || null, client: ccode || null, waived, allow_count: auto.size + manual.size };
}

// ===== 2026-12-17 (قرار محمد عبر main): العربية ما تشتغلش قبل رخصة العربية والتأمين وصورة وش السواق =====
// البوابة بتشتغل لما docs_gate_enforce = true. الرسالة بتقول الناقص بالاسم مش «مرفوع» ولا «مرفوض»،
// وكل منع بيتسجل في سجل التدقيق عشان نعرف لو حد اتحبس.
// ===== 2026-12-22 (أمر main): مصدر الحقيقة للمستند هو المرفق نفسه وحالة اعتماده — مش عمود متزامن على الجدول.
//   العمود بيتأخر عن المرفق (٩٩ مرفق «صورة وجه» معتمد على برود مقابل ١٠ أعمدة face_ref_doc مسجّلة)،
//   والمرفق اللي مش معتمد مش مستند: مرفوع وحالته فاضية أو «مرفوض» = مش موجود.
//   اعتماد مستندات العربية بيتسجّل في truck_doc_status / truck_licences من شاشة ملف العربية — البوابة بتقراه كمان.
const TRUCK_LIC_KINDS = ['رخصة عربية', 'رخصة عربية — وش', 'رخصة عربية — ضهر'];
const TRUCK_INS_KINDS = ['التأمين'];
const DRV_FACE_KINDS = ['صورة وجه', 'صورة', 'وش'];
const DRV_REG_KINDS = ['بطاقة / سجل تجاري'];
const DRV_INS_KINDS = ['تأمين'];

// مرفق معتمد من نوع معيّن: review='معتمد' هو الاعتماد في مستودع المستندات (نفس قاعدة drvgate وassigngate).
// مطابقة النوع على الشكل المطبَّع — نفس اللي اتعمل في assigngate (2026-12-21): «التأمين» و«تأمين»
// و«بطاقة/سجل تجاري» و«بطاقة / سجل تجاري» نوع واحد، مش نوعين. الاسم الأصلي بيتحفظ زي ما هو.
const normKind = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().replace(/^ال/, '');

// ===== ٢٦ ديسمبر ٢٠٢٦ (قرار محمد عبر main): بوابة المستندات بترجع ٤٠٣، وبتحمي العميل، وبتحفظ آخر اعتماد =====
//   • ٤٠٣ مش ٤٠٠: المستند الناقص = ممنوع (جاهزية/صلاحية) مش طلب غلط، والرد بيتسجل في التدقيق بكوده.
//   • العميل الفرد: بطاقة الرقم القومي معتمدة. العميل الشركة: السجل التجاري + البطاقة (الضريبية أو القومية —
//     الاتنين مسجّلين في النظام باسم «بطاقة»، فالقبول بأي واحدة بيقفل المطلوب من غير ما يحبس شركة على شكل ورقة).
//     التصنيف من parties.client_class بنفس قاعدة reqquote.clientClass. النوع غير المسجّل مايتقفلش هنا
//     (عشان النقلات القديمة ما تتقفلش على تصنيف ناقص)، لكنه بيتحسب في تقرير العدد.
//   • لو مخزن المستندات وقع (قراءة attachments بترمي): المعتمد قبل كده يعدّي مع تنبيه مسجّل،
//     واللي مش معروف يتقفل. الاعتماد بيتحفظ في docs_gate_approved أول ما بيتقرا معتمد.
const ID_KINDS = ['بطاقة الرقم القومي', 'بطاقة / سجل تجاري', 'بطاقة رقم قومي'];
const REG_KINDS = ['السجل التجاري', 'سجل تجاري'];
const TAX_KINDS = ['البطاقة الضريبية', 'بطاقة ضريبية'];

function cacheEnsure() { try { D.db.exec('CREATE TABLE IF NOT EXISTS docs_gate_approved (entity TEXT NOT NULL, code TEXT NOT NULL, kind TEXT NOT NULL, at TEXT, PRIMARY KEY (entity, code, kind))'); return true; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'licgate.js:168' }); return false; } }
function cacheRemember(entity, code, kind) { try { cacheEnsure(); D.db.prepare('INSERT OR REPLACE INTO docs_gate_approved(entity,code,kind,at) VALUES(?,?,?,?)').run(String(entity), String(code), String(kind), new Date().toISOString()); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'licgate.js:169' });} }
function cacheKnows(entity, code, kinds) { const want = (Array.isArray(kinds) ? kinds : [kinds]).map(normKind); try { return D.db.prepare('SELECT kind FROM docs_gate_approved WHERE entity=? AND code=?').all(String(entity), String(code)).some((r) => want.indexOf(normKind(r.kind)) >= 0); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'licgate.js:170' }); return false; } }

// مرفق معتمد: { ok, down }. down = المخزن مش مقروء، ووقتها الحكم على ذاكرة الاعتماد مش على الصمت.
function approvedDocState(entity, code, kinds) {
  const want = (Array.isArray(kinds) ? kinds : [kinds]).map(normKind);
  if (!String(code || '').trim()) return { ok: false, down: false };
  let rows;
  try { rows = D.db.prepare("SELECT kind FROM attachments WHERE entity=? AND ref_code=? AND COALESCE(review,'')='معتمد'").all(String(entity), String(code).trim()); }
  catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'licgate.js:178' }); rows = null; }
  if (!Array.isArray(rows)) return { ok: cacheKnows(entity, code, kinds), down: true };
  const hit = rows.filter((r) => want.indexOf(normKind(r.kind)) >= 0);
  if (hit.length) { cacheRemember(entity, code, hit[0].kind); return { ok: true, down: false }; }
  return { ok: false, down: false };
}
const approvedDoc = (entity, code, kinds) => approvedDocState(entity, code, kinds).ok;

const _storeDown = new Set();
function alertStoreDown(entity, code, field) {
  const k = String(entity) + '|' + String(code) + '|' + String(field || '');
  if (_storeDown.has(k)) return;
  _storeDown.add(k);
  try { D.audit('النظام', 'docs_gate_store_down_pass', String(entity), String(code || ''), { field: field || null, note: 'مخزن المستندات مش مقروء — الاعتماد القديم عدّى مع تنبيه' }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'licgate.js:191' });}
  try { const NT = require('./notify'); NT.notify(NT.staffExact(STAFF), { title: 'مخزن المستندات مش مقروء — بوابة المستندات بتعدّي المعتمدين', body: String(entity) + ' ' + String(code) + ': عدّى على اعتماد قديم (' + String(field || '') + ') والمخزن مش مقروء. راجع مستودع المستندات.', url: '/licgate.html', tag: 'docsstore-' + String(entity) + '-' + String(code), kind: 'license' }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'licgate.js:192' });}
}

// تصنيف العميل — نفس قاعدة reqquote.clientClass (الحكم من client_class على الطرف)
function clientKind(cls) {
  const c = String(cls || '').trim();
  if (!c) return null;
  if (/شرك|مؤسس|مصنع|مقاول|مكتب|JSC/i.test(c)) return 'company';
  if (/فرد|شخص/i.test(c)) return 'person';
  return null;
}

// مستندات العميل على النقلة — نفس شكل باقي الفحوص (field بيبدأ doc_)
function clientDocIssues(clientCode) {
  const code = String(clientCode || '').trim();
  if (!code) return [];
  let p = null;
  try { p = D.db.prepare('SELECT code,name,client_class FROM parties WHERE code=?').get(code); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'licgate.js:209' }); p = null; }
  if (!p) return [];                        // طرف مش موجود = مش شغل البوابة دي
  const kind = clientKind(p.client_class);
  if (!kind) return [];                     // نوع غير مسجّل: مايتقفلش هنا — بيتحسب في تقرير العدد
  const who = 'العميل ' + code + (p.name ? ' (' + p.name + ')' : '');
  const out = [];
  const add = (field, label, st) => {
    if (st.ok) { if (st.down) alertStoreDown('parties', code, field); return; }
    out.push({ kind: 'client', code: code, field: field, msg: who + ': ' + label + (st.down ? ' — ومخزن المستندات مش مقروء ومفيش اعتماد قديم مسجّل' : ' مش مرفوعة ومعتمدة'), store_down: !!st.down });
  };
  if (kind === 'person') add('doc_client_id', 'بطاقة الرقم القومي', approvedDocState('parties', code, ID_KINDS));
  else { add('doc_client_reg', 'السجل التجاري', approvedDocState('parties', code, REG_KINDS)); add('doc_client_card', 'البطاقة الضريبية', approvedDocState('parties', code, TAX_KINDS)); }
  return out;
}

// اعتماد مستند عربية من شاشة ملف العربية — لازم يكون مربوط بمرفق موجود فعلاً على نفس العربية
function truckDocStateApproved(code, kinds) {
  const want = (Array.isArray(kinds) ? kinds : [kinds]).map(normKind);
  if (!String(code || '').trim()) return false;
  try {
    const rows = D.db.prepare("SELECT s.kind FROM truck_doc_status s JOIN attachments a ON a.id=s.doc_id WHERE UPPER(s.truck)=UPPER(?) AND s.state='approved' AND a.entity='trucks'").all(String(code).trim());
    return rows.some((r) => want.indexOf(normKind(r.kind)) >= 0);
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'licgate.js:231' }); return false; }
}
function licenceScreenApproved(code) {
  try { const r = D.db.prepare('SELECT status FROM truck_licences WHERE UPPER(truck)=UPPER(?) ORDER BY version DESC, id DESC LIMIT 1').get(String(code || '').trim()); return !!(r && String(r.status) === 'approved'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'licgate.js:234' }); return false; }
}
function insuranceLinkedApproved(code) {
  try { const r = D.db.prepare('SELECT insurance_doc_id FROM trucks WHERE code=?').get(String(code || '').trim()); const id = Number((r && r.insurance_doc_id) || 0); if (!(id > 0)) return false; const a = D.db.prepare("SELECT review FROM attachments WHERE id=? AND entity='trucks'").get(id); return !!(a && require('./gates').isApprovedDoc(a)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'licgate.js:237' }); return false; }   // GATES-KEYED-ON-FREE-TEXT: اعتماد المستند بمفتاح حالة
}
// رخصة العربية: مرفق معتمد، أو رخصة معتمدة من شاشة الرخصة (truck_licences)، أو مستند معتمد في ملف العربية
function truckLicenceState(code) {
  const st = approvedDocState('trucks', code, TRUCK_LIC_KINDS);
  if (st.ok || st.down) return st;
  if (licenceScreenApproved(code) || truckDocStateApproved(code, TRUCK_LIC_KINDS)) { cacheRemember('trucks', code, TRUCK_LIC_KINDS[0]); return { ok: true, down: false }; }
  return st;
}
// تأمين العربية: مرفق معتمد، أو الوثيقة المربوطة على العربية (insurance_doc_id) بشرط إنها هي نفسها معتمدة
function truckInsuranceState(code) {
  const st = approvedDocState('trucks', code, TRUCK_INS_KINDS);
  if (st.ok || st.down) return st;
  if (insuranceLinkedApproved(code) || truckDocStateApproved(code, TRUCK_INS_KINDS)) { cacheRemember('trucks', code, TRUCK_INS_KINDS[0]); return { ok: true, down: false }; }
  return st;
}
// صورة وش السواق: مرفق معتمد، أو رقم مستند في مستودع المستندات (documents) بيتحل لصف حقيقي + اعتماد مسجّل
function driverFaceState(code) {
  const st = approvedDocState('drivers', code, DRV_FACE_KINDS);
  if (st.ok || st.down) return st;
  try {
    const d = D.db.prepare('SELECT face_ref_doc, face_ref_approved FROM drivers WHERE code=?').get(String(code || '').trim());
    const ref = String((d && d.face_ref_doc) || '').trim(), appr = String((d && d.face_ref_approved) || '').trim();
    if (ref && appr && D.db.prepare('SELECT 1 FROM documents WHERE code=? LIMIT 1').get(ref)) { cacheRemember('drivers', code, DRV_FACE_KINDS[0]); return { ok: true, down: false }; }
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'licgate.js:261' });}
  return st;
}
const truckLicenceApproved = (code) => truckLicenceState(code).ok;
const truckInsuranceApproved = (code) => truckInsuranceState(code).ok;
const driverFaceApproved = (code) => driverFaceState(code).ok;

function docsIssues(truckCode, driverCode, clientCode) {
  const out = [];
  try { if (!require('./docsgate').enforce()) return out; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'licgate.js:270' }); return out; }
  const t = String(truckCode || '').trim(), d = String(driverCode || '').trim();
  const push = (kind, code, field, label, st) => {
    if (st.ok) { if (st.down) alertStoreDown(kind === 'truck' ? 'trucks' : 'drivers', code, field); return; }
    out.push({ kind: kind, code: code, field: field, msg: label + (st.down ? ' — ومخزن المستندات مش مقروء ومفيش اعتماد قديم مسجّل' : ' مش مرفوع ومعتمد'), store_down: !!st.down });
  };
  if (t) {
    push('truck', t, 'doc_license', 'العربية ' + t + ': مستند رخصة الشاحنة', truckLicenceState(t));
    push('truck', t, 'doc_insurance', 'العربية ' + t + ': مستند التأمين', truckInsuranceState(t));
  }
  if (d) {
    push('driver', d, 'doc_face', 'السواق ' + d + ': صورة وجه السواق', driverFaceState(d));
    // بند 384: سجل سواق الناقل — سجل تجاري + تأمين معتمدين (نفس البوابة)
    push('driver', d, 'doc_registry', 'السواق ' + d + ': مستند السجل التجاري/البطاقة', approvedDocState('drivers', d, DRV_REG_KINDS));
    push('driver', d, 'doc_insurance', 'السواق ' + d + ': مستند التأمين', approvedDocState('drivers', d, DRV_INS_KINDS));
  }
  for (const i of clientDocIssues(clientCode)) out.push(i);
  return out;
}

function assert(o) {
  const r = check(o);
  if (!r.ok) {
    const _docs = (r.issues || []).filter((x) => /^doc_/.test(String(x.field || '')));
    // ٢٦ ديسمبر ٢٠٢٦ (قرار محمد عبر main): بوابة المستندات بترفض بـ٤٠٣ مش ٤٠٠ — المستند الناقص منع جاهزية،
    // مش طلب غلط. والرد بيتسجل بكوده DOCS_GATE_BLOCKED عشان يبان في التدقيق.
    if (_docs.length) {
      try { D.audit('النظام', 'op_docs_blocked', 'operations', String(o && (o.truck || o.driver || o.client) || ''), { truck: (o && o.truck) || null, driver: (o && o.driver) || null, client: (o && o.client) || null, missing: _docs.map((x) => x.msg), code: 'DOCS_GATE_BLOCKED' }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'licgate.js:297' });}
      const e = new Error('النقلة لن تُفتح — المستندات الناقصة: ' + _docs.map((x) => x.msg).join(' · ') + ' — ارفع المستند واعتمده الأول، أو اختار ناقل/عربية/عميل تاني.');
      e.status = 403; e.code = 'DOCS_GATE_BLOCKED'; e.docs = _docs; e.license = r;
      throw e;
    }
    const e = new Error('النقلة لن تُفتح: ' + r.issues.map((x) => x.msg).join(' · ') + ' — جدّد الترخيص الأول أو اختار ناقل/عربية تانية.');
    e.status = 400; e.license = r; throw e;
  }
  return r;
}

// ===== تقرير الشفافية: مين في القايمة وليه، ومين عنده مهلة =====
function report(today) {
  const day = today || cairoToday(), manual = allowSet(), lastMap = tripLastMap(), auto = autoSet(day, lastMap);
  const allow = [], grace = [], blocked = [];
  let rows = [];
  try { rows = D.db.prepare('SELECT code,name,license_exp,created_at FROM drivers WHERE 1=1' + D.noTest('drivers') + ' AND COALESCE(is_archived,0)=0 ORDER BY code').all(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'licgate.js:313' }); rows = []; }
  for (const d of rows) {
    const lic = driverIssue(d.code, day), g = graceOf(d.code, day);
    const base = { code: d.code, name: driverName(d), license_exp: isoDate(d.license_exp) || null, last_trip: lastMap.get(d.code) || null, grace_end: g ? g.end : null };
    if (!lic) { allow.push(Object.assign(base, { why: 'licensed', reason: `رخصة سارية${base.license_exp ? ' لحد ' + base.license_exp : ''}` })); continue; }
    if (manual.has(d.code)) { allow.push(Object.assign(base, { why: 'manual', reason: 'في قايمة السماح اليدوية' })); continue; }
    if (auto.has(d.code)) { allow.push(Object.assign(base, { why: 'recent_trip', reason: `عنده نقلة في آخر ${AUTO_TRIP_DAYS} يوم (آخر نقلة ${auto.get(d.code)})` })); continue; }
    if (g && g.active) { grace.push(Object.assign(base, { days_left: g.days_left, grace_start: g.start, reason: `مهلة سواق جديد — باقي ${g.days_left} يوم` })); continue; }
    blocked.push(Object.assign(base, { reason: lic.msg }));
  }
  return {
    day, auto_days: AUTO_TRIP_DAYS, grace_days: GRACE_DAYS,
    counts: { allow: allow.length, grace: grace.length, blocked: blocked.length },
    allow, grace, blocked,
  };
}

// ===== الإشعارات =====
function ensureTable() {
  D.db.exec(`CREATE TABLE IF NOT EXISTS license_alert_log (
    day TEXT NOT NULL, kind TEXT NOT NULL, code TEXT NOT NULL, field TEXT, days INTEGER, exp TEXT, level TEXT, at TEXT NOT NULL,
    PRIMARY KEY (day, kind, code, field))`);
}
function scan(today) {   // كل الكيانات التي تحتاج إشعار اليوم
  const day = today || cairoToday(), out = [];
  const push = (kind, code, field, label, exp) => {
    const dl = daysLeft(exp, day);
    if (dl === null) return;
    if (dl < 0) out.push({ kind, code, field, days: dl, exp: isoDate(exp), level: 'bad', msg: `${label} منتهٍ من ${-dl} يوم (${isoDate(exp)}) — النقلات مقفولة` });
    else if (ALERT_DAYS.includes(dl)) out.push({ kind, code, field, days: dl, exp: isoDate(exp), level: 'warn', msg: `${label} باقي ${dl} يوم (${isoDate(exp)})` });
  };
  try { for (const d of D.db.prepare('SELECT code,name,license_exp FROM drivers WHERE 1=1' + D.noTest('drivers') + ' AND COALESCE(is_archived,0)=0').all()) push('driver', d.code, 'license_exp', `رخصة الناقل ${d.code}${d.name ? ' (' + d.name + ')' : ''}`, d.license_exp); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'licgate.js:344' });}
  try { for (const t of D.db.prepare('SELECT code,head_plate,head_exp,insurance_exp FROM trucks WHERE 1=1' + D.noTest('trucks') + ' AND COALESCE(is_archived,0)=0').all()) {
    const p = t.head_plate ? ` (${t.head_plate})` : '';
    push('truck', t.code, 'head_exp', `ترخيص العربية ${t.code}${p}`, t.head_exp);
    push('truck', t.code, 'insurance_exp', `تأمين العربية ${t.code}${p}`, t.insurance_exp);
  } } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'licgate.js:349' });}
  return { day, items: out };
}
// تنبيهات مهلة السواق الجديد: ٣ أيام، يوم، وآخر يوم/الانتهاء — لمحمد وللسواق
function graceScan(today) {
  const day = today || cairoToday(), out = [];
  let rows = [];
  try { rows = D.db.prepare('SELECT code,name,license_exp,created_at,user_id FROM drivers WHERE 1=1' + D.noTest('drivers') + ' AND COALESCE(is_archived,0)=0').all(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'licgate.js:356' }); return out; }
  for (const d of rows) {
    if (daysLeft(d.license_exp, day) !== null) continue;              // عنده رخصة مسجلة — المهلة غير شغالة عليه
    const g = graceOf(d.code, day); if (!g) continue;
    const who = `السواق ${d.code}${d.name ? ' (' + d.name + ')' : ''}`;
    if (g.days_left === 0) out.push({ kind: 'grace', code: d.code, field: 'grace_end', days: 0, exp: g.end, level: 'bad', user_id: d.user_id, msg: `${who}: مهلة السائق الجديد انتهت اليوم (${g.end}) — من الغد النقلات مقفولة إن لم تكن هناك رخصة مسجلة` });
    else if (g.days_left === -1) out.push({ kind: 'grace', code: d.code, field: 'grace_end', days: -1, exp: g.end, level: 'bad', user_id: d.user_id, msg: `${who}: انتهت المهلة أمس (${g.end}) — النقلات مقفولة الآن` });
    else if (GRACE_ALERT_DAYS.includes(g.days_left)) out.push({ kind: 'grace', code: d.code, field: 'grace_end', days: g.days_left, exp: g.end, level: 'warn', user_id: d.user_id, msg: `${who}: باقي ${g.days_left} يوم في مهلة السواق الجديد (لحد ${g.end})` });
  }
  return out;
}
function run(today) {   // مرة في اليوم
  const day = today || cairoToday();
  ensureTable();
  const { items } = scan(day), gitems = graceScan(day);
  let seen = new Set();
  try { seen = new Set(D.db.prepare('SELECT kind,code,field FROM license_alert_log WHERE day=?').all(day).map((r) => r.kind + '|' + r.code + '|' + (r.field || ''))); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'licgate.js:372' });}
  const fresh = items.filter((x) => !seen.has(x.kind + '|' + x.code + '|' + x.field));
  const gfresh = gitems.filter((x) => !seen.has(x.kind + '|' + x.code + '|' + (x.field || '')));
  if (!fresh.length && !gfresh.length) { try { D.audit('النظام', 'license_scan_ok', 'settings', day, { due: items.length, sent: 0, grace: gitems.length }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'licgate.js:375' });} return { ok: true, day, due: items.length, sent: 0, grace: 0 }; }
  const ins = D.db.prepare('INSERT OR REPLACE INTO license_alert_log(day,kind,code,field,days,exp,level,at) VALUES(?,?,?,?,?,?,?,?)');
  const at = new Date().toISOString();
  for (const x of fresh.concat(gfresh)) { try { ins.run(day, x.kind, x.code, x.field, x.days, x.exp, x.level, at); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'licgate.js:378' });} }
  const NT = require('./notify');
  // ١) الستاف: الرخصة + مهل السواقين
  const all = [...fresh, ...gfresh], bad = all.filter((x) => x.level === 'bad'), warn = all.filter((x) => x.level === 'warn');
  const body = [...bad, ...warn].slice(0, 12).map((x) => '• ' + x.msg).join('\n') + (all.length > 12 ? `\n… و${all.length - 12} كمان` : '');
  const title = bad.length ? `تراخيص/مهل منتهية: ${bad.length} — النقلات عليها مقفولة` : `تراخيص ومهل قربت تنتهي: ${warn.length}`;
  try { NT.notify(NT.staffExact(STAFF), { title, body, url: '/licgate.html', tag: 'lic-' + day, kind: 'license' }); } catch (e) { try { D.audit('النظام', 'license_alert_notify_fail', 'settings', day, { err: String(e && e.message || e).slice(0, 160) }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'licgate.js:384' });} }
  //   ٢) كل سائق في مهلة: إشعاره هو أيضًا
  for (const g of gfresh) {
    try {
      const ids = [];
      if (g.user_id) ids.push(Number(g.user_id));
      const d = driverOf(g.code);
      if (!ids.length && d && d.user_id) ids.push(Number(d.user_id));
      if (!ids.length) { try { ids.push(...NT.party(g.code)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'licgate.js:392' });} }
      if (ids.length) NT.notify(ids, { title: 'مهلة الرخصة', body: g.msg, url: '/staff/#/drivers/' + encodeURIComponent(g.code), tag: 'grace-' + g.code + '-' + day, kind: 'license' });
      else try { D.audit('النظام', 'license_driver_no_account', 'drivers', g.code, { day }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'licgate.js:394' });}
    } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'licgate.js:395' });}
  }
  try { D.audit('النظام', 'license_alert_sent', 'settings', day, { bad: bad.length, warn: warn.length, grace: gfresh.length, codes: all.map((x) => x.kind + ':' + x.code) }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'licgate.js:397' });}
  return { ok: true, day, due: items.length + gitems.length, sent: fresh.length + gfresh.length, bad: bad.length, warn: warn.length, grace: gfresh.length };
}

let lastDay = null;
function tick() {
  try { const day = cairoToday(); if (lastDay === day) return; lastDay = day; run(day); }
  catch (e) { try { D.audit('النظام', 'license_alert_error', 'settings', 'licgate', { err: String(e && e.message || e).slice(0, 160) }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'licgate.js:404' });} }
}
function start() { setTimeout(tick, 25000).unref(); setInterval(tick, 60 * 1000).unref(); }

// 2026-12-20 (أمر main): بوابة إسناد العربية — مفيش إسناد لعربية رخصتها منتهية أو مش مسجلة.
// نفس العربية اللي على نقلة شغالة = مفيش إسناد جديد، فمفيش فحص (النقلة الجارية ما تتوقفش في نص الطريق).
function truckAssignIssues(code, existingTruck, today) {
  const c = String(code == null ? '' : code).trim().toUpperCase();
  if (!c) return [];
  const prev = String(existingTruck == null ? '' : existingTruck).trim().toUpperCase();
  if (prev && prev === c) return [];
  return truckIssues(c, today);
}

module.exports = { assignMsg, truckAssignIssues, docsIssues, clientDocIssues, clientKind, approvedDocState, ID_KINDS, REG_KINDS, TAX_KINDS, approvedDoc, driverFaceApproved, truckLicenceApproved, truckInsuranceApproved, truckDocStateApproved, TRUCK_LIC_KINDS, TRUCK_INS_KINDS, DRV_FACE_KINDS, DRV_REG_KINDS, DRV_INS_KINDS, check, assert, isImported, noteImportedSkip, allowSet, autoSet, tripLastMap, graceOf, report, scan, graceScan, run, start, daysLeft, cairoToday, ALERT_DAYS, AUTO_TRIP_DAYS, GRACE_DAYS, driverIssue, truckIssues };

// ===== بوابة الناقل المورد (بند ٢ — وكيل آخر، نفس اسم الملف): الطرف المورد الذي تصنيفه «عام» يجب أن يكون له رخصة نقل بري سارية =====
// نفس منطق النسخة الثانية بالحرف: تاريخ فارغ = غير مقفول (يظهر في تقرير النواقص)، تاريخ مضى = مقفول.
// موجودة هنا حتى يعمل الملف الواحد في المكانين (برود ينادي assert، وتيست ينادي carrier).
const MS = ALERT_DAYS;   // توافق مع النسخة التانية (٣٠/١٥/٧/١)
function cfg() {
  let S = {};
  try { S = D.getSettings() || {}; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'licgate.js:426' }); S = {}; }
  const v = S.licgate_enabled;
  return { on: v === true || v === 1 || v === '1' || v === 'true' };
}
function carrier(p) {
  if (!p) return { ok: true, state: 'بدون طرف', days: null };
  if (!require('./statuskeys').isGeneral(p.supplier_class)) return { ok: true, state: 'ليست شركة نقل', days: null };
  const dl = daysLeft(p.transport_license_exp);
  if (dl === null) return { ok: true, state: 'غير مسجل', days: null, missing: true };
  if (dl < 0) return { ok: false, state: 'منتهي', days: dl, why: `رخصة النقل البري للناقل ${p.code} (${p.name || ''}) منتهية من ${-dl} يوم (${p.transport_license_exp})` };
  return { ok: true, state: dl <= 30 ? 'ينتهي قريباً' : 'ساري', days: dl };
}
function gate(truck, comp) {
  const c = comp || require('./compute').computeAll();
  const t = truck ? (c.maps.trk.get(String(truck.code || truck)) || null) : null;
  const sp = t ? (c.maps.par.get(String(t.supplier || '')) || null) : null;
  const why = [];
  if (t && require('./statuskeys').isExpired(t.license_status)) why.push(`ترخيص الشاحنة ${t.code} منتهي`);
  const cg = carrier(sp);
  if (!cg.ok) why.push(cg.why);
  return { ok: why.length === 0, why, truck: t || null, carrier: sp || null, carrier_state: cg };
}
module.exports.carrier = carrier; module.exports.gate = gate; module.exports.cfg = cfg; module.exports.MS = MS;

// DOCSCORE-ENFORCE: صياغة موحّدة لرفض إسناد العربية — المستند الناقص بالاسم، بنفس شكل بوابة التوثيق.
// مكانها هنا لأن truckAssignIssues هي مصدر الحالات، والصياغة لازم تفضل معاها مش في server.js.
function assignMsg(tl) { return 'لن تُسند العربية قبل الرخصة — الناقص: ' + (tl || []).map((i) => (i && i.msg) ? i.msg : String(i)).join(' · '); }
