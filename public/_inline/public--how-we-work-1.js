(function(){var f=document.getElementById('qf');if(!f)return;
f.addEventListener('submit',function(e){e.preventDefault();
var g=function(id){var el=document.getElementById(id);return el?(el.value||'').trim():'';};
var name=g('qf-name'),phone=g('qf-phone'),co=g('qf-co'),tr=g('qf-trucks'),cg=g('qf-cargo'),rt=g('qf-route');
var d=phone.replace(/[^0-9]/g,'');if(d.indexOf('20')===0)d=d.slice(2);if(d.charAt(0)==='0')d=d.slice(1);
var err=document.getElementById('qf-err'),msg='';
if(name.length<3)msg='اكتب الاسم (٣ حروف على الأقل).';
else if(!/^1[0125][0-9]{8}$/.test(d))msg='اكتب موبايل مصري صح.';
else if(!(Number(tr)>=1&&Number(tr)<=500))msg='عدد الشاحنات من ١ لـ٥٠٠.';
else if(!cg)msg='اكتب نوع البضاعة.';
else if(!rt)msg='اكتب الخط.';
if(msg){err.textContent=msg;err.hidden=false;return;}
err.hidden=true;
var t=['تأهيل عميل من الموقع','الاسم: '+name,'الموبايل: '+d,co?'الشركة: '+co:'','عدد الشاحنات في الشهر: '+tr,'البضاعة: '+cg,'الخط: '+rt].filter(Boolean).join('\n');
// UI-195 (قرار محمد ٢٥ ديسمبر): الزرار مكتوب عليه «واتساب» وكان بيفتح إيميل (mailto). بقى يفتح واتساب فعلًا،
//   ولو مفيش رقم واتساب مضبوط في الإعدادات بيقولها صريحة ويحوّل على الإيميل بدل ما يضحك على الزائر.
fetch('/api/public').then(function(r){return r.json();}).then(function(j){
  var n=String((j&&(j.emergency_whatsapp||j.company_phone))||'').replace(/\D/g,'');
  if(n.indexOf('0')===0)n='2'+n;
  if(n.length>=10){ window.location.href='https://wa.me/'+n+'?text='+encodeURIComponent(t); return; }
  var b=document.querySelector('#qf button[type=submit]'); if(b) b.textContent='أرسل التأهيل على الإيميل';
  var nt=document.getElementById('qf-note'); if(nt) nt.textContent='مفيش رقم واتساب مضبوط دلوقتي — بنبعت على الإيميل. مفيش بيانات بتتحفظ على الموقع.';
  window.location.href='mailto:info@diziel.com?subject='+encodeURIComponent('RFQ')+'&body='+encodeURIComponent(t);
}).catch(function(){ window.location.href='mailto:info@diziel.com?subject='+encodeURIComponent('RFQ')+'&body='+encodeURIComponent(t); });});})();

// CSP-INLINE-HANDLERS (دفعة ٣)
(function(){
const H2 = {
  1: function(event){ var n=this.parentNode.querySelector('.dz-nav');var on=n.classList.toggle('open');this.setAttribute('aria-expanded',on?'true':'false') },
};
document.addEventListener('click', function(e){
  const el = e.target && e.target.closest ? e.target.closest('[data-onclick]') : null;
  if(!el) return; const n=el.getAttribute('data-onclick'); if(H2[n]) H2[n].call(el,e);
});
})();
