// تيست سلوكي على القاعدة اللايف 6d69eb64b3 بعد الباتش.
// بياخد مسار الملف كأول أرجومنت (الافتراضي /tmp/patched/public/app.js).
const fs=require('fs');
const path=process.argv[2] || '/tmp/patched/public/app.js';
const src=fs.readFileSync(path,'utf8');
const g=(a,b,inc)=>{const i=src.indexOf(a); if(i<0) throw new Error('missing '+a); const j=src.indexOf(b,i); if(j<0) throw new Error('missing end '+b); return src.slice(i,j+(inc?b.length:0));};
let routePerm='', helper='';
try { routePerm=g('const ROUTE_PERM = {','};',true); helper=g('const STAFF_ROLES_EXCLUDED =','function permCard(k, main) {').replace('function permCard(k, main) {',''); }
catch (e) { console.log('FAIL — القاعدة دي مفيهاش الحارس (قبل الباتش): ' + e.message); process.exit(1); }
const f=new Function(routePerm+helper+'\nreturn {ROUTE_PERM, isStaffRole};');
const {ROUTE_PERM, isStaffRole}=f();
let fails=0;
const check=(name,cond)=>{ if(!cond){ fails++; console.log('FAIL:', name); } };
// ١) المفاتيح التلاتة بقت في الخريطة
for (const k of ['bol','fuel','fueladmin']) check('مفتاح '+k+' في ROUTE_PERM', k in ROUTE_PERM);
// ٢) الحارس زي السيرفر بالحرف
const staff=['admin','executive','accountant','operations','sales','data','reviewer','fin_mgr','ops_mgr','sales_mgr','acc_mgr','fleet_mgr','partner_owner','followup','reports','office','infosec','privacy_officer'];
const ext=['portal','driver','agent','applicant'];
for (const r of staff) check('ستاف '+r+' يفتح', isStaffRole(r)===true);
for (const r of ext) check('خارجي '+r+' يتقفل', isStaffRole(r)===false);
check('دور فاضي يتقفل', isStaffRole('')===false);
check('undefined يتقفل', isStaffRole(undefined)===false);
// ٣) الفحص قبل الرسم في الراوتر — نص الفرعين
const bolLine = src.split('\n').find(l=>l.includes("k === 'bol' && !parts[1]")) || '';
const fuelLine = src.split('\n').find(l=>l.includes("k === 'fuel' || k === 'fueladmin'")) || '';
check('فرع البوالص بيفحص قبل ما يرسم', bolLine.indexOf('if (!isStaffRole(')>=0 && bolLine.indexOf('if (!isStaffRole(') < bolLine.indexOf('pageBolPicker'));
check('فرع الوقود بيفحص قبل ما يرسم', fuelLine.indexOf('if (!isStaffRole(')>=0 && fuelLine.indexOf('if (!isStaffRole(') < fuelLine.indexOf('pageFuelAdmin'));
check('الفرعين بيرسموا كارت الصلاحية', bolLine.includes('permCard(k, main)') && fuelLine.includes('permCard(k, main)'));
// ٤) مفيش شاشة تانية اتلمست: عدد فروع الراوتر زي القاعدة
const base=fs.readFileSync('/tmp/base/public/app.js','utf8');
const cnt=(s)=>((s.match(/else if \(k ===/g)||[]).length);
check('عدد فروع الراوتر ما اتغيرش ('+cnt(base)+' → '+cnt(src)+')', cnt(base)===cnt(src));
console.log(`ROUTE_PERM keys: ${Object.keys(ROUTE_PERM).length} · ستاف: ${staff.length} · خارجي: ${ext.length}`);
console.log(fails===0 ? `PASS — ${3+staff.length+ext.length+2+4+1} تأكيد، كلهم مطابقين` : 'FAILS='+fails);
process.exit(fails===0?0:1);
