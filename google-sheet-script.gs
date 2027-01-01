/**
 * ربط الشيت بنظام العمليات — اتجاه واحد: النظام ← الشيت.
 * الإدخال يتم من النظام فقط. أي شيء يُكتب يدوياً في أعمدة البيانات هنا سيُستبدل في التحديث التالي.
 * الأعمدة المالية والحسابات لا تُسحب من النظام.
 */
var BASE_URL = 'https://ops.diziel.app';
var EVERY_MINUTES = 10;

// جدول النظام → اسم التبويب + أسماء أعمدة الشيت المختلفة عن أسماء النظام
var TABS = {
  employees: { sheet: 'الموظفين', example: true, alias: { 'كود الموظف': 'code' } },
  parties: { sheet: 'الأطراف', example: true, alias: { 'كود موظف السيلز (للعملاء)': 'sales_emp' } },
  trucks: { sheet: 'الشاحنات', example: true, alias: {
    'رقم لوحة الرأس': 'head_plate', 'رقم لوحة المقطورة': 'trailer_plate', 'كود المالك 1': 'owner1', 'كود المالك 2': 'owner2',
    'كود المورد': 'supplier', 'كود موظف الأوبريشن': 'ops_emp', 'موظف الأوبريشن': 'ops_name' } },
  drivers: { sheet: 'السائقين', example: true, alias: { 'كود المورد': 'supplier' } },
  offers: { sheet: 'العروض', example: true, alias: { 'كود العميل': 'client', 'موظف السيلز (تلقائي من العميل)': 'sales_name' } },
  operations: { sheet: 'العمليات المنفذة', example: true, alias: { 'كود الشاحنة': 'truck', 'كود السائق': 'driver', 'كود البروكر (إن وجد)': 'broker' } },
  supplier_change_requests: { sheet: 'سجل تغيير مورد الشاحنات', example: true, alias: {
    'التاريخ': 'created_at', 'كود الشاحنة': 'truck', 'المورد الجديد (كود)': 'new_supplier', 'وافق عليه (الإدارة)': 'decided_by', 'تاريخ الموافقة': 'decided_at' },
    skip: ['created_at'], asDate: ['decided_at'] },
  driver_moves: { sheet: 'سجل نقل السائقين', example: true, alias: { 'كود السائق': 'driver', 'من مورد (كود)': 'from_supplier', 'إلى مورد (كود)': 'to_supplier' }, skip: ['code'] },
  leads: { sheet: 'العملاء المحتملون' },
  interactions: { sheet: 'سجل التواصل' }
};

function onOpen() {
  SpreadsheetApp.getUi().createMenu('نظام العمليات')
    .addItem('تحديث الآن', 'syncNow')
    .addSeparator()
    .addItem('إعداد الربط (مرة واحدة)', 'setupLink')
    .addItem('إيقاف التحديث التلقائي', 'stopAuto')
    .addToUi();
}

function setupLink() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('إعداد الربط', 'الصق مفتاح الربط من النظام (يظهر لمدير النظام في الصفحة ' + BASE_URL + '/api/sheet-key):', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var key = String(r.getResponseText() || '').replace(/["{}\s]/g, '').replace(/^key:/, '');
  if (key.length < 32) { ui.alert('المفتاح غير صحيح. انسخ القيمة الموجودة بين علامتي التنصيص بعد كلمة key.'); return; }
  PropertiesService.getScriptProperties().setProperty('SYNC_KEY', key);
  var res;
  try { res = runSync_(); } catch (e) { ui.alert('فشل الاتصال بالنظام:\n' + e.message); return; }
  installTrigger_();
  ui.alert('تم الربط.\n' + res + '\nالتحديث التلقائي كل ' + EVERY_MINUTES + ' دقائق، وتقدر تحدّث يدوياً من القائمة: نظام العمليات ← تحديث الآن.');
}

function installTrigger_() {
  stopTriggers_();
  ScriptApp.newTrigger('autoSync').timeBased().everyMinutes(EVERY_MINUTES).create();
}
function stopTriggers_() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'autoSync') ScriptApp.deleteTrigger(t); });
}
function stopAuto() { stopTriggers_(); SpreadsheetApp.getUi().alert('تم إيقاف التحديث التلقائي. لإعادته: نظام العمليات ← إعداد الربط.'); }

function autoSync() { runSync_(); }

function syncNow() {
  var ss = SpreadsheetApp.getActive();
  try { ss.toast('جاري التحديث من النظام...', 'نظام العمليات', 30); var res = runSync_(); ss.toast(res, 'تم التحديث', 8); }
  catch (e) { SpreadsheetApp.getUi().alert('فشل التحديث:\n' + e.message); }
}

function fetchData_() {
  var key = PropertiesService.getScriptProperties().getProperty('SYNC_KEY');
  if (!key) throw new Error('لم يتم إعداد الربط بعد. من القائمة: نظام العمليات ← إعداد الربط.');
  var resp = UrlFetchApp.fetch(BASE_URL + '/api/sheet-export', { method: 'get', headers: { 'X-Sync-Key': key }, muteHttpExceptions: true });
  var code = resp.getResponseCode();
  if (code === 401) throw new Error('مفتاح الربط غير صحيح أو تم تغييره. أعد إعداد الربط بالمفتاح الحالي.');
  if (code !== 200) throw new Error('النظام رد بكود ' + code + '. تأكد أن ' + BASE_URL + ' يعمل.');
  var data;
  try { data = JSON.parse(resp.getContentText()); } catch (e) { throw new Error('رد غير متوقع من النظام (ليس بيانات).'); }
  if (!data || !data.tabs) throw new Error('رد غير متوقع من النظام.');
  return data;
}

function runSync_() {
  var lock = LockService.getDocumentLock();
  if (!lock.tryLock(5000)) return 'تحديث آخر يعمل الآن.';
  try {
    var data = fetchData_();
    var ss = SpreadsheetApp.getActive();
    var stamp = Utilities.formatDate(new Date(), ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd HH:mm');
    var total = 0, parts = [];
    Object.keys(TABS).forEach(function (e) {
      var tab = data.tabs[e]; if (!tab) return;
      var n = writeTab_(ss, TABS[e], tab, stamp);
      total += n; if (n) parts.push(TABS[e].sheet + ': ' + n);
    });
    SpreadsheetApp.flush();
    return 'آخر تحديث ' + stamp + ' — ' + total + ' سجل' + (parts.length ? ' (' + parts.join('، ') + ')' : '');
  } finally { lock.releaseLock(); }
}

function norm_(s) { return String(s == null ? '' : s).replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim(); }

/** يحدد لكل عمود في صف العناوين الحقل المقابل له في النظام. يرجع مصفوفة بطول الصف (مفتاح الحقل أو null). */
function mapHeaders_(headerRow, fields, alias) {
  var used = {}, out = [], byLabel = {}, i;
  fields.forEach(function (f) { if (!(f.l in byLabel)) byLabel[f.l] = f.k; });
  var fieldKeys = {}; fields.forEach(function (f) { fieldKeys[f.k] = true; });
  for (i = 0; i < headerRow.length; i++) {
    var h = String(headerRow[i] == null ? '' : headerRow[i]).replace(/\s+/g, ' ').trim(), k = null;
    if (h) {
      if (alias[h] && fieldKeys[alias[h]] && !used[alias[h]]) k = alias[h];
      else if (!alias[h] && byLabel[h] && !used[byLabel[h]]) k = byLabel[h];
    }
    if (k) used[k] = true;
    out.push(k);
  }
  // مطابقة تقريبية (بدون ما بين الأقواس) للأعمدة التي لم تُطابق، بشرط أن تكون المطابقة وحيدة
  for (i = 0; i < headerRow.length; i++) {
    if (out[i]) continue;
    var raw = String(headerRow[i] == null ? '' : headerRow[i]).replace(/\s+/g, ' ').trim();
    if (!raw || alias[raw]) continue;
    var n = norm_(raw); if (!n) continue;
    var cands = fields.filter(function (f) { return !used[f.k] && norm_(f.l) === n; });
    if (cands.length === 1) { out[i] = cands[0].k; used[cands[0].k] = true; }
  }
  return out;
}

function findHeaderRow_(values, fields, alias) {
  var best = -1, bestScore = 0;
  for (var r = 0; r < values.length; r++) {
    var score = mapHeaders_(values[r], fields, alias).filter(function (x) { return x; }).length;
    if (score > bestScore) { bestScore = score; best = r; }
  }
  return bestScore >= 3 ? best : -1;
}

function fmtOf_(t) {
  if (t === 'date') return 'dd/mm/yyyy';
  if (t === 'pct') return '0%';
  if (t === 'int' || t === 'rating') return '0';
  if (t === 'number' || t === 'money') return '#,##0.##';
  return '@';
}
function valOf_(v, t, forceDate) {
  if (v === null || v === undefined || v === '') return '';
  if (t === 'date' || forceDate) return String(v).slice(0, 10);
  if (t === 'pct' || t === 'int' || t === 'rating' || t === 'number' || t === 'money') { var n = Number(v); return isNaN(n) ? String(v) : n; }
  return String(v);
}

function writeTab_(ss, cfg, tab, stamp) {
  var alias = cfg.alias || {}, skip = cfg.skip || [], asDate = cfg.asDate || [];
  var fields = tab.fields, rows = tab.rows;
  var idx = {}; fields.forEach(function (f, i) { idx[f.k] = i; });
  var sh = ss.getSheetByName(cfg.sheet), headerRow, map, created = false;

  if (!sh) {                                   // تبويب جديد (مثل العملاء المحتملون)
    sh = ss.insertSheet(cfg.sheet, ss.getNumSheets()); created = true;
    try { sh.setRightToLeft(true); } catch (e) {}
    var labels = fields.map(function (f) { return f.l; });
    if (sh.getMaxColumns() < labels.length) sh.insertColumnsAfter(sh.getMaxColumns(), labels.length - sh.getMaxColumns());
    sh.getRange(1, 1, 1, labels.length).setValues([labels]).setFontWeight('bold').setBackground('#1F3864').setFontColor('#FFFFFF');
    sh.setFrozenRows(1);
    headerRow = 1; map = fields.map(function (f) { return f.k; });
  } else {
    var scanRows = Math.min(10, sh.getMaxRows()), lastCol = Math.max(1, sh.getLastColumn());
    var top = sh.getRange(1, 1, scanRows, lastCol).getDisplayValues();
    var hr = findHeaderRow_(top, fields, alias);
    if (hr < 0) throw new Error('لم أجد صف العناوين في تبويب (' + cfg.sheet + ').');
    headerRow = hr + 1; map = mapHeaders_(top[hr], fields, alias);
    // أعمدة موجودة في النظام وغير موجودة في الشيت: تُضاف في آخر التبويب
    var have = {}; map.forEach(function (k) { if (k) have[k] = true; });
    var missing = fields.filter(function (f) { return !have[f.k] && skip.indexOf(f.k) < 0; });
    if (missing.length) {
      var lastHdr = 0; for (var c = 0; c < top[hr].length; c++) if (String(top[hr][c]).trim()) lastHdr = c + 1;
      var need = lastHdr + missing.length;
      if (sh.getMaxColumns() < need) sh.insertColumnsAfter(sh.getMaxColumns(), need - sh.getMaxColumns());
      sh.getRange(headerRow, lastHdr + 1, 1, missing.length).setValues([missing.map(function (f) { return f.l; })]);
      if (lastHdr > 0) sh.getRange(headerRow, lastHdr).copyFormatToRange(sh, lastHdr + 1, need, headerRow, headerRow);
      while (map.length < lastHdr) map.push(null);
      map.length = lastHdr; missing.forEach(function (f) { map.push(f.k); });
    }
  }

  // أول صف بيانات
  var start = headerRow + 1;
  if (cfg.example && !created) start++;       // الصف التالي للعناوين في التبويبات الأصلية صف مثال غير محسوب في الملخص
  var n = rows.length, maxRows = sh.getMaxRows();
  if (start + n - 1 > maxRows) { sh.insertRowsAfter(maxRows, start + n - 1 - maxRows); maxRows = sh.getMaxRows(); }

  // كتابة كل مجموعة أعمدة متجاورة مرة واحدة
  var c0 = 0;
  while (c0 < map.length) {
    if (!map[c0]) { c0++; continue; }
    var c1 = c0; while (c1 + 1 < map.length && map[c1 + 1]) c1++;
    var keys = map.slice(c0, c1 + 1), width = keys.length;
    if (n > 0) {
      var vals = [], fmts = [];
      for (var r = 0; r < n; r++) {
        var vr = [], fr = [];
        for (var j = 0; j < width; j++) {
          var f = fields[idx[keys[j]]], fd = asDate.indexOf(f.k) >= 0;
          vr.push(valOf_(rows[r][idx[f.k]], f.t, fd)); fr.push(fd ? 'dd/mm/yyyy' : fmtOf_(f.t));
        }
        vals.push(vr); fmts.push(fr);
      }
      var rng = sh.getRange(start, c0 + 1, n, width);
      rng.setNumberFormats(fmts); rng.setValues(vals);
    }
    var rest = maxRows - (start + n) + 1;
    if (rest > 0) sh.getRange(start + n, c0 + 1, rest, width).clearContent();
    c0 = c1 + 1;
  }

  // سطر التنبيه أعلى التبويب (مكان التعليمات القديمة)
  if (headerRow >= 3) sh.getRange(headerRow - 2, 1).setValue('هذا التبويب يتحدث تلقائياً من نظام العمليات (' + BASE_URL.replace('https://', '') + '). لا تكتب هنا: الإدخال والتعديل من النظام فقط، وأي كتابة يدوية في أعمدة البيانات تُستبدل. آخر تحديث: ' + stamp);
  return n;
}
