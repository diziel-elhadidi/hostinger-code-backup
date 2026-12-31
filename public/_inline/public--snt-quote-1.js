/* renderQuote(data) — كل البيانات تيجي من النظام.
   data = { code, client, date, validityDays, load, goods, tonnage,
            rows:[{from,to,vehicle,vehicleEn,price}], terms:[...] } */
function fmtDate(d){
  if(!d) return '—';
  var m = String(d).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? m[3] + '-' + m[2] + '-' + m[1] : String(d);
}
function money(n){
  var v = Number(n||0);
  return v.toLocaleString('en-US');
}
function isoName(s){
  return String(s == null ? '' : s).replace(/(\d+(?:[.\/-]\d+)*)/g, '\u200E$1\u200E');
}
function esc(s){ return String(s == null ? '' : s).replace(/[&<>]/g, function (c) { return {'&':'&amp;','<':'&lt;','>':'&gt;'}[c]; }); }
function renderQuote(d){
  d = d || {};
  var code = d.code || 'SNT-Q-2026-0000';
  var client = d.client || '—';
  ['q-code','q-code-2','q-code-3','q-code-4'].forEach(function(id){
    var el = document.getElementById(id); if(el) el.textContent = code;
  });
  document.getElementById('q-client').innerHTML = '<bdi dir="auto">' + esc(isoName(client)) + '</bdi>';
  document.getElementById('q-date').textContent = fmtDate(d.date);
  document.getElementById('q-valid').textContent = (d.validityDays || 15) + ' يوم';
  document.getElementById('q-greet').innerHTML = 'السادة / <bdi dir="auto">' + esc(isoName(client)) + '</bdi> المحترمين،';
  document.getElementById('q-sig-client').textContent = 'موافقة العميل (' + client + ')';
  document.getElementById('q-load').textContent = d.load ? ('التحميل من ' + d.load) : 'التحميل من —';
  var g = [];
  if(d.goods) g.push('البضاعة: ' + d.goods);
  if(d.tonnage) g.push('الحمولة: ' + d.tonnage + ' طن');
  if(d.trucks > 1) g.push('عدد الشاحنات: ' + d.trucks);
  document.getElementById('q-goods').textContent = g.length ? g.join(' • ') : '—';

  var rows = d.rows || [];
  var tb = document.getElementById('q-rows');
  tb.innerHTML = '';
  rows.forEach(function(r, i){
    var tr = document.createElement('tr');
    tr.innerHTML =
      '<td>' + String(i+1).padStart(2,'0') + '</td>' +
      '<td>' + (r.from||'') + ' ← ' + (r.to||'') + '</td>' +
      '<td class="veh"><b>' + (r.vehicle||'') + '</b><span>' + (r.vehicleEn||'') + '</span></td>' +
      '<td>' + money(r.price) + '</td>';
    tb.appendChild(tr);
  });
  document.getElementById('t-routes').textContent = rows.length || 0;
  document.getElementById('t-loads').textContent = d.load ? 1 : 0;
  var noteEl = document.querySelector('.note');
  if (noteEl && d.trucks > 1) {
    var sum = rows.reduce(function (a, r) { return a + (+r.price || 0); }, 0) * d.trucks;
    noteEl.textContent = 'جميع الأسعار بالجنيه المصري للنقلة الواحدة. إجمالي ' + d.trucks + ' شاحنات: ' + money(sum) + ' جنيه قبل الضريبة.';
  }
  var spEl = document.getElementById('q-special');
  if (spEl) {
    var spTxt = String(d.special == null ? '' : d.special).trim();
    if (spTxt) { spEl.innerHTML = '<b>شروط خاصة على الطلب:</b> ' + esc(spTxt); spEl.hidden = false; }
    else { spEl.textContent = ''; spEl.hidden = true; }
  }
  if (d.company) Array.prototype.forEach.call(document.querySelectorAll('.q-co'), function (el) { el.textContent = d.company; });
  if (d.company) Array.prototype.forEach.call(document.querySelectorAll('.q-sig-co'), function (el) { el.textContent = 'عن ' + d.company + ' (SNT)'; });
  if (d.phone) Array.prototype.forEach.call(document.querySelectorAll('.q-phone'), function (el) { el.textContent = d.phone; });

  var fl = d.fleet || [];
  var flBox = document.getElementById('q-fleet');
  if (flBox && fl.length) {
    flBox.innerHTML = '';
    fl.forEach(function (name, i) {
      var row = document.createElement('div'); row.className = 'r';
      var no = document.createElement('div'); no.className = 'no'; no.textContent = String(i + 1).padStart(2, '0');
      var box = document.createElement('div');
      var b = document.createElement('b'); b.setAttribute('dir', 'auto'); b.textContent = name;
      box.appendChild(b); row.appendChild(no); row.appendChild(box); flBox.appendChild(row);
    });
  }

  var terms = d.terms || [];
  var ol = document.getElementById('q-terms');
  ol.innerHTML = '';
  terms.forEach(function(t){
    var li = document.createElement('li'); li.textContent = t; ol.appendChild(li);
  });
}

/* الافتراضي للمعاينة — نفس بيانات العرض الحقيقي */
var DEMO = {
  code: 'SNT-Q-2026-1029',
  client: 'السويدي إلكتريك',
  date: '2026-10-29',
  validityDays: 15,
  load: 'العاشر من رمضان',
  goods: 'سستم كاميرات',
  tonnage: 40,
  rows: [{ from:'العاشر من رمضان', to:'الإسكندرية', vehicle:'تريال لوبد (معدات ثقيلة)', vehicleEn:'LOWBED TRAILER', price:180000 }],
  terms: [
    'الأسعار الواردة بالجدول بالجنيه المصري للنقلة الواحدة من مكان التحميل إلى مكان التفريغ المذكور.',
    'الأسعار لا تشمل ضريبة القيمة المضافة ولا أي استقطاعات ولا أي إيصالات طرق رسمية.',
    'العرض ساري لمدة 15 يوماً من تاريخه، ويجوز مراجعة الأسعار بعد ذلك في حال تغيّر أسعار الوقود.',
    'التحميل والتعتيق بمعرفة العميل وعلى مسؤوليته، ما لم يُتفق على غير ذلك كتابياً.',
    'يتم الحجز قبل موعد التحميل بـ 24 ساعة على الأقل لضمان توفر نوع السيارة المطلوب.',
    'ساعات الانتظار الإضافية أو المبيت (البيات) أو أي نقاط تحميل/تسليم إضافية تُحسب بالاتفاق.',
    'طريقة وموعد السداد حسب الاتفاق المبرم بين الطرفين.'
  ]
};

var _d = null;
try { _d = JSON.parse(localStorage.getItem("snt_quote") || "null"); } catch (e) {}
renderQuote(_d || DEMO);
if (location.search.indexOf("auto=1") >= 0) setTimeout(function () { window.print(); }, 700);

// CSP-INLINE-HANDLERS: تحويل on*="…" لتفويض حدث واحد
(function(){
const H = {
  1: function(event){ window.print() },
};
document.addEventListener('click', function(e){
  const el = e.target && e.target.closest ? e.target.closest('[data-onclick]') : null;
  if(!el) return; const n=el.getAttribute('data-onclick'); if(H[n]) H[n].call(el,e);
});
document.addEventListener('change', function(e){
  const el = e.target && e.target.closest ? e.target.closest('[data-onchange]') : null;
  if(!el) return; const n=el.getAttribute('data-onchange'); if(H[n]) H[n].call(el,e);
});
})();
