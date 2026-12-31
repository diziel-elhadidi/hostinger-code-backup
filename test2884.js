'use strict';
// تيست 2884 + 2887 — سعر خدمة الرخصة معلن قبل الطلب، والطلب بيتجمّد بسعره.
const D = require('./db');
const L = require('./licservice');

function fresh(){
  for (const k of Object.keys(D.getSettings())) delete D.getSettings()[k];
  D.db.exec('DROP TABLE IF EXISTS lic_service_requests');
  try { D.db.exec('DROP TABLE IF EXISTS trucks'); } catch(e){}
  try { D.db.exec('DROP TABLE IF EXISTS truck_owner_links'); } catch(e){}
  D.db.exec('CREATE TABLE trucks (code TEXT PRIMARY KEY, owner1 TEXT, owner2 TEXT)');
  D.db.exec('CREATE TABLE truck_owner_links (truck TEXT, owner_party TEXT, status TEXT)');
  D.db.exec("INSERT INTO trucks VALUES('TR-1','P-1',NULL)");
  D.db.exec("INSERT INTO trucks VALUES('TR-2','P-9',NULL)");
  require('./licservice'); // ensure() مرة واحدة
  D.db.exec('DROP TABLE IF EXISTS lic_service_requests');
  delete require.cache[require.resolve('./licservice')];
}
const out = {};
fresh();
const L2 = require('./licservice');

// ١) خدمة مش مسعّرة
out['1_quote_unpriced'] = L2.quote('renew');
try { L2.request('TR-1','renew',{actor:'owner1',party:'P-1'}); out['2_request_unpriced'] = 'CREATED (خطأ)'; }
catch(e){ out['2_request_unpriced'] = e.status + ' · ' + e.message; }

// ٢) تسعير من الإعدادات
D.setSetting('lic_fee_renew_gov', 1500);
D.setSetting('lic_fee_renew_dizel', 500);
out['3_quote_priced'] = L2.quote('renew');

// ٣) الملكية
out['4_canRequest_own_truck'] = L2.canRequest({role:'portal', party:'P-1'}, 'TR-1');
out['5_canRequest_other_truck'] = L2.canRequest({role:'portal', party:'P-1'}, 'TR-2');

// ٤) الطلب + تجميد السعر
const r1 = L2.request('TR-1','renew',{actor:'owner1',party:'P-1',note:'تجديد ٢٠٢٧'});
out['6_request_created'] = { id: r1.request.id, total: r1.request.total, status: r1.request.status_label };
D.setSetting('lic_fee_renew_gov', 2500);   // السعر اتغير بعد الطلب
const stored = L2.list({party:'P-1'})[0];
out['7_frozen_price_after_settings_change'] = { total: stored.total, gov_fee: stored.gov_fee };

// ٥) تكرار الطلب
const r2 = L2.request('TR-1','renew',{actor:'owner1',party:'P-1'});
out['8_duplicate_pending'] = { existing: r2.existing, same_id: r2.request.id === r1.request.id };

// ٦) الرفض بلا سبب
try { L2.decide(r1.request.id,'reject','', 'ops1'); out['9_reject_no_reason'] = 'قبل (خطأ)'; }
catch(e){ out['9_reject_no_reason'] = e.status + ' · ' + e.message; }
out['10_reject_with_reason'] = L2.decide(r1.request.id,'reject','مستند ناقص', 'ops1').request.status_label;
out['11_decide_after_reject'] = (()=>{ try { L2.decide(r1.request.id,'approve','','ops1'); return 'قبل (خطأ)'; } catch(e){ return e.status + ' · ' + e.message; } })();
console.log(JSON.stringify(out,null,1));
