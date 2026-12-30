'use strict';
// ============================================================================
// test/UJ-BOL-2P.test.js — البند: UJ-BOL-2P (الطباعة A4 بتطلع صفحتين وبتقص التوقيعات وإقرار التضامن)
//   المطلوب: البوليصة ورقتين بالظبط، والتوقيعات وإقرار التضامن والشروط كلهم على الورقة التانية
//   كاملين — مش مقصوصين ولا طالعين ورقة تالتة.
//   node test/UJ-BOL-2P.test.js
// ============================================================================
const N = require('./_named')('UJ-BOL-2P');
const D = N.boot();
const B = N.req('bol');
const db = D.db;

const longTerms = Array.from({ length: 12 }, (_, i) => `${i + 1}. بند شروط طويل للتجربة: مسؤولية الطرفين، التسليم، التحميل والتفريغ، الغرامات، التصفية، التأمين، والالتزامات القانونية عند النزاع أو التأخير أو التلف.`).join('\n');
try { db.prepare("INSERT INTO settings(k,v) VALUES('waybill_terms',?)").run(JSON.stringify(longTerms)); } catch (e) { try { db.prepare("UPDATE settings SET v=? WHERE k='waybill_terms'").run(JSON.stringify(longTerms)); } catch (e2) {} }

const mk = (op) => {
  const bol = B.issue({ opCode: op, snapshot: {
    route: { from_place: 'القاهرة', to_place: 'أسوان', distance_km: 900 },
    cargo: { desc: 'حديد تسليح', tons: 20, pack: 'بندل', count: '200', weight: '20 طن', condition: 'سليم', declared_value: 500000, requirements: 'رافعة', safety: 'أحزمة', container: { no: 'MSKU1234567', type: '40 قدم', weight: 28000 }, intl: { country: 'تركيا', customs_port: 'الإسكندرية', bearer: 'العميل' }, permits: { company: 'PRM-778', contractor: 'PRM-C-99' } },
    truck: { type: 'تريلا', plate: 'ABC-123', trailer: 'TR-9', driver: { name: 'سيد السائق', license_no: 'LIC-1', phone: '0100111222' }, license_unit: 'وحدة', head_exp: '2027-01-01' },
    parties: { shipper: { name: 'شركة العميل', address: 'القاهرة', tax_no: '123', contact: 'م', phone: '0100' }, receiver: { name: 'مخازن أسوان', phone: '0100111', contact: 'أمين', address: 'أسوان' }, broker: { name: 'ديزل', tax_no: 'T', commercial_reg: 'C' }, operator: { name: 'مشغل', supplier_class: 'شركة' } },
    money: { client_total: 23108.26, client_base: 19680, transport_value: 19680, supplier_total: 18000, admin3: 590.4, nawlon: 19680, vat_registered: true, vat_rate: 0.14, vat_recorded: 2837.86 },
    delivery: { status: 'كاملة' },
    stops: [{ type: 'load', place: 'مصنع العاشر', date: '2026-12-30' }, { type: 'unload', place: 'مخزن أسوان', date: '2026-12-31' }],
  }, isTest: true }, 'm');
  return B.get(bol.id);
};

const pagesOf = (html) => {
  const parts = html.split(/<div class="page\b/);
  return parts.slice(1).map((p) => '<div class="page' + p);
};

try {
  for (const copy of ['client', 'carrier', 'agent', 'staff', 'internal', 'receiver']) {
    const html = B.printHtml(mk('OP-2P-' + copy), copy, { gate: false });
    const pages = pagesOf(html);
    N.ok(pages.length === 2, copy + ': ورقتين بالظبط', pages.length);
    const [p1, p2] = pages;
    N.ok(/التوقيعات الإلكترونية/.test(p2), copy + ': التوقيعات على الورقة التانية (مش مقصوصة)');
    N.ok(/إقرار التضامن/.test(p2), copy + ': إقرار التضامن على الورقة التانية');
    N.ok(/الشروط/.test(p2), copy + ': الشروط على الورقة التانية');
    N.ok(!/التوقيعات الإلكترونية/.test(p1), copy + ': التوقيعات مش مقصوصة على الورقة الأولى');
    N.ok(/class="foot"/.test(p2), copy + ': فوتر الورقة التانية موجود (الورقة كاملة مش مقطوعة)');
    // الأقسام ١–٦ على الورقة الأولى
    for (const sec of ['الأطراف', 'المسار والأوقات', 'الشحنة', 'العربية والسائق', 'التأمين والمسؤولية']) {
      N.ok(new RegExp(sec).test(p1), copy + ': «' + sec + '» على الورقة الأولى');
    }
    N.ok(/تسليم البضاعة/.test(p1) || /تسليم البضاعة/.test(p2), copy + ': «تسليم البضاعة» موجودة (أول أو تاني ورقة)');
  }

  // التوقيعات الأربعة موجودة كمربعات على الورقة التانية (حتى لو لسه ماتوقعتش)
  const html2 = B.printHtml(mk('OP-2P-boxes'), 'client', { gate: false });
  const p2b = pagesOf(html2)[1] || '';
  for (const role of ['الشاحن', 'السائق', 'المستلم', 'المندوب']) {
    N.ok(new RegExp(role).test(p2b), 'مربع توقيع «' + role + '» على الورقة التانية');
  }
} catch (e) { N.ok(false, 'الفحص وقع', String((e && e.message) || e)); }
N.done();
