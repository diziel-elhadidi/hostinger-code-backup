
const f=document.getElementById('f'),err=document.getElementById('err'),btn=document.getElementById('btn');
fetch('/api/public/report-meta').then(r=>r.json()).then(j=>{const s=document.getElementById('type');(j.types||[]).forEach(t=>{const o=document.createElement('option');o.value=t;o.textContent=t;s.appendChild(o);});}).catch(()=>{});
const rd=file=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok({name:file.name,data:r.result});r.onerror=no;r.readAsDataURL(file);});
const inp=document.getElementById('imgs'),pick=document.getElementById('pick'),picked=document.getElementById('picked'),thumbs=document.getElementById('thumbs');
pick.addEventListener('click',()=>inp.click());
inp.addEventListener('change',()=>{const fs2=[...inp.files];thumbs.innerHTML='';
  if(!fs2.length){picked.textContent='مفيش صور مختارة';return;}
  picked.textContent=fs2.length===1?'صورة واحدة مختارة':(fs2.length+' صور مختارة');
  fs2.forEach(x=>{const i=document.createElement('img');i.src=URL.createObjectURL(x);i.alt=x.name;thumbs.appendChild(i);});});
f.addEventListener('submit',async e=>{
  e.preventDefault(); err.textContent=''; const d=new FormData(f);
  const files=[...document.getElementById('imgs').files];
  if(files.length>5){err.textContent='الحد الأقصى ٥ صور';return;}
  if(files.some(x=>x.size>8*1024*1024)){err.textContent='فيه صورة أكبر من ٨ ميجا';return;}
  btn.disabled=true; btn.textContent='بيتبعت…';
  try{
    const payload={name:d.get('name'),phone:d.get('phone'),type:d.get('type'),operation:d.get('operation'),place:d.get('place'),details:d.get('details'),website:d.get('website'),files:await Promise.all(files.map(rd))};
    const r=await fetch('/api/public/report',{method:'POST',headers:{'Content-Type':'application/json','X-Requested-With':'app'},body:JSON.stringify(payload)});
    const j=await r.json();
    if(!r.ok||!j.ok) throw new Error(j.error||'مش عارفين نبعت البلاغ دلوقتي');
    f.hidden=true; document.getElementById('code').textContent=j.code; document.getElementById('done').hidden=false;
    window.scrollTo(0,0);
  }catch(ex){err.textContent=ex.message;}
  btn.disabled=false; btn.textContent='إرسال البلاغ';
});
