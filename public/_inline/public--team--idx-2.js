(function(){
var D=JSON.parse(document.getElementById('data').textContent),rows=D.rows,floors=D.floors;
var norm=function(s){return (s||'').replace(/[ً-ْـ]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه')
 .replace(/[٠-٩]/g,function(d){return '٠١٢٣٤٥٦٧٨٩'.indexOf(d)}).replace(/[\s\-_.]/g,'').toLowerCase();};
var q=document.getElementById('q'),bar=document.getElementById('chips'),main=document.getElementById('floors'),cur='all';
function el(t,c,txt){var e=document.createElement(t);if(c)e.className=c;if(txt!=null)e.textContent=txt;return e;}
function avatar(r){if(r.avatar){var i=el('img','av');i.src='avatars/'+r.id+'.png';i.alt='';i.loading='lazy';return i;}
 var d=el('div','av '+r.gender,r.name.replace(/^(م|أ|د)\.\s*/,'').replace(/^الحاج\s*/,'').charAt(0));d.setAttribute('aria-hidden','true');return d;}
function chip(k,t){var b=el('button','chip',t);b.type='button';b.setAttribute('aria-pressed',k===cur);b.onclick=function(){cur=k;draw();};return b;}
function draw(){
 bar.textContent='';bar.appendChild(chip('all','كل الأدوار'));floors.forEach(function(f){bar.appendChild(chip(String(f.floor),f.dept));});
 var words=norm(q.value)?q.value.split(/\s+/).map(norm).filter(Boolean):[];main.textContent='';var shown=0;
 floors.forEach(function(f){if(cur!=='all'&&String(f.floor)!==cur)return;
  var list=rows.filter(function(r){if(r.floor!==f.floor)return false;var hay=norm([r.name,r.role,r.job,r.schedule,f.dept,r.state_text].join(' '));
   return words.every(function(w){return hay.indexOf(w)>=0;});});
  if(!list.length)return;shown+=list.length;
  var s=el('section','floor'),h=el('h2',null,f.dept);h.appendChild(el('small',null,'الدور '+f.floor+' · '+list.length+' موظف'));s.appendChild(h);
  var g=el('div','grid');list.forEach(function(r){var c=el('button','card');c.type='button';c.appendChild(avatar(r));c.appendChild(el('h3',null,r.name));
   c.appendChild(el('div','role',r.role));c.appendChild(el('div','meta',r.schedule));c.appendChild(el('span','pill '+r.state,r.state_text));
   if(r.at)c.appendChild(el('div','meta','آخر تقرير: '+r.at));
   if(r.voice_file)c.appendChild(el('div','meta','🔊 ليه صوت'));
   if(r.area_label){var a=el('div','area');var b=el('b',r.area_status,r.area_label);a.appendChild(b);if(r.summary)a.appendChild(document.createTextNode(' · '+r.summary));c.appendChild(a);}
   c.onclick=function(){open(r,f);};g.appendChild(c);});s.appendChild(g);main.appendChild(s);});
 if(!shown)main.appendChild(el('p','empty','مفيش موظف بالاسم ده.'));
}
var dlg=document.getElementById('dlg');
function open(r,f){var b=document.getElementById('dlg-b');b.textContent='';b.appendChild(avatar(r));b.appendChild(el('h3',null,r.name));
 b.appendChild(el('div','role',r.role+' · '+f.dept));b.appendChild(el('p',null,'شغله: '+r.job));b.appendChild(el('p',null,'الميعاد: '+r.schedule));
 b.appendChild(el('p','q','أسلوبه: '+r.voice));
 if(r.voice_file){var au=document.createElement('audio');au.controls=true;au.preload='none';au.src='voices/'+r.voice_file;au.style.width='100%';b.appendChild(au);b.appendChild(el('p','meta','صوت مولّد بالذكاء الاصطناعي'));}if(dlg.showModal)dlg.showModal();}
q.addEventListener('input',draw);draw();
})();
