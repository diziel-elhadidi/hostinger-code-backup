'use strict';
// ٢٩ ديسمبر ٢٠٢٦ — عطل إنتاج بعد ٦٠٣: ويزارد العميل مبقى يفتح (المودال بيقفل ومفيش حاجة).
//   السبب: دمج معالج الطلب خد سطر كائن settings في server.js من الفرع، والفرع كان أنقص،
//   فخمسة حقول اختفوا من /api/meta وتطبيق العميل بيموت وهو بيقراهم.
// الحارس: كل مفتاح كان في استجابة /api/meta على 692582b3 (قبل ٦٠٣) لازم يكون موجود دلوقتي.
//   القايمة اتولّدت من 692582b3:server.js نفسه (٦٩ مفتاح).
const N = require('./_named')('SETTINGS-PAYLOAD-KEYS');
const src = N.read('server.js');
// ٣١ ديسمبر ٢٠٢٦: المرساة بقت على **السطر** مش على أول مفتاح فيه — إضافة truck_pct في أول السطر
// (c81c63b6) كانت بتخلي الحارس يقول «السطر مش موجود» وهو موجود. الفحص نفسه زي ما هو: كل مفاتيح
// 692582b3 موجودة في استجابة الإعدادات.
const line = String(src).split('\n').find((l) => /^\s{4}settings: \{/.test(l) && /insurance_approval/.test(l)) || '';
N.ok(!!line, '١) سطر كائن settings موجود في server.js');

const BASELINE_692582b3 = ["admin_fee_pct","agent_commission_pct","agreement_terms","ai_staff_block","alert_days","base_currency","brand_name","client_markup_pct","commission_base","commission_bases","commission_pct","company_address","company_cr","company_hours","company_name","company_tax_id","component_bearer_opts","credit_warn","det_block_hours","det_free_hours_load","det_free_hours_unload","det_rate_amount","det_rate_bearer","det_rate_unit","det_round","diesel_commission_pct","driver_pct","drvgate_drivers","drvgate_enabled","dzl_comm_pct","emergency_whatsapp","eta_factor","gl_approve_limit","google_client_id","gps_required_on_pod","idle_days","install_ledger_mode","install_ledger_modes","insurance_approval","insurance_base","insurance_fixed_amount","insurance_mode","insurance_pct","insurance_reserve_pct","ok","otp_breakglass_until","otp_channel","paper_bol_fee","partner","password_policy","price_component_bearers","pricing_factor","quote_cancel_minutes","quote_commission_pct","quote_valid_days","require_2fa","settings","sos_phone","staff","terms_version","terms_version_date","truck_type_factor","truck_type_min_tons","unit_weight_ton","vat_rate","vehicle_required_docs","waybill_terms","wht_client_rate","wht_supplier_rate"];
const missing = BASELINE_692582b3.filter((k) => !new RegExp('(^|[,{\\s])' + k + '\\s*:').test(line));
N.ok(missing.length === 0, '٢) كل مفاتيح 692582b3 (' + BASELINE_692582b3.length + ') لسه في استجابة الإعدادات', missing);
N.ok(line.includes('installments_per_entity:'), '٣) مفتاح installments_per_entity (الجديد) موجود');
N.ok((line.match(/client_markup_pct/g) || []).length === 1, '٤) client_markup_pct مرة واحدة');
N.ok(/\}\s*,?\s*(\/\/.*)?$/.test(line.trim()), '٥) السطر مقفول صح');
N.done();
