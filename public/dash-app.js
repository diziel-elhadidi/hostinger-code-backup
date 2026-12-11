(function(){
  var EXT = /\/external\/?$/.test(location.pathname);
  var STATUS = [], OWNERS = [], ITEMS = [], CANWRITE = false, CANAPPROVE = false, READY = false;
  var AWAITING = 'awaiting_owner_approval', AWAITING_AR = 'بانتظار موافقة المالك';
  var $ = function(s){ return document.querySelector(s); };
  function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];}); }
  function toast(m,err){ var t=$('#toast'); t.textContent=m; t.className=err?'err':''; t.style.display='block'; clearTimeout(t._t); t._t=setTimeout(function(){t.style.display='none';},4000); }
  function api(path,opt){ return fetch('/api/dashboard/'+path, Object.assign({credentials:'same-origin',headers:{'Content-Type':'application/json'}},opt||{})).then(function(r){
    if(r.status===401){ location.href='/'; throw new Error('محتاج تسجيل دخول'); }
    return r.json().then(function(j){ if(!r.ok) throw new Error((j&&j.error)||('خطأ '+r.status)); return j; });
  }); }
  function stClass(s){ return s==='خلص'?'خلص':s==='شغال'?'شغال':s==='مفتوح'?'مفتوح':s==='معتمد'?'معتمد':'ext'; }
  function badge(it){ return it.owner_approval===1 ? '<span class="legacy">'+AWAITING_AR+'</span>' : ''; }
  function star(it){ return it.is_external? '<span class="star" title="معلَّم للعرض الخارجي">★</span>' : ''; }
  function reviewer(it){
    if(it.reviewed_by) return '<span class="rev-ok" title="'+esc(it.reviewed_at||'')+'">'+esc(it.reviewed_by)+'</span>';
    return '<span class="rev-none">بدون مراجعة</span>';
  }
  function std(it){ return it.standard_name ? '<span class="std" title="'+esc(it.standard_version||'')+'">'+esc(it.standard_name)+'</span>' : '<span class="std" title="كود غير معرّف في جدول المعايير: '+esc(it.standard_code||'فاضي')+'">—</span>'; }
  function ev(it){ return it.has_link ? '<a class="ev" href="'+esc(it.evidence_url)+'" target="_blank" rel="noopener">الدليل</a>' : '<span class="nolink">مفيش لينك</span>'; }

  function renderKpis(t){
    $('#kpis').innerHTML =
      '<div class="kpi"><b>'+t.items+'</b>إجمالي البنود</div>'+
      '<div class="kpi"><b>'+t.with_link+'</b>منشور بدليل</div>'+
      '<div class="kpi"><b>'+t.no_link+'</b>من غير لينك</div>'+
      '<div class="kpi"><b>'+t.done+'</b>خلص</div>'+
      '<div class="kpi'+(t.done_without_review?' warn':'')+'"><b>'+t.done_without_review+'</b>خلص بدون مراجعة</div>'+
      '<div class="kpi"><b>'+t.flagged_external+'</b>معلَّم خارجي ★</div>';
  }

  function setViewCounts(t){
    var a=$('#v-int-n'), b=$('#v-ext-n');
    if(a) a.textContent = (t && t.items != null) ? ' — '+t.items : '';
    if(b) b.textContent = (t && t.flagged_external != null) ? ' — '+t.flagged_external : '';
  }

  function rowHtml(it, ext){
    var edit = (!ext && CANWRITE) ? ' <button class="edit" data-code="'+esc(it.code)+'">تعديل</button>' : '';
    var legacy = it.legacy_no_review && it.status==='خلص' ? '<span class="legacy">مراجعة قديمة غير مسجلة</span>' : '';
    if(ext){
      return '<tr><td class="c">'+esc(it.code)+star(it)+'</td><td>'+esc(it.title)+legacy+badge(it)+'</td>'+
             '<td><span class="st '+stClass(it.status)+'">'+esc(it.status)+'</span></td>'+
             '<td class="own h-o">'+esc(it.owner)+'</td><td class="rv">'+reviewer(it)+'</td>'+
             '<td class="h-s">'+std(it)+'</td><td>'+ev(it)+edit+'</td></tr>';
    }
    return '<tr><td class="c">'+esc(it.code)+star(it)+'</td><td>'+esc(it.title)+legacy+badge(it)+'</td>'+
           '<td><span class="st '+stClass(it.status)+'">'+esc(it.status)+'</span></td>'+
           '<td class="own h-o">'+esc(it.owner)+'</td><td class="rv">'+reviewer(it)+'</td>'+
           '<td class="h-s">'+std(it)+'</td><td>'+ev(it)+edit+'</td></tr>';
  }

  function render(sum, data){
    var rows = data.rows || [];
    var bySec = {};
    rows.forEach(function(it){ (bySec[it.section] = bySec[it.section] || []).push(it); });
    var html = '';
    if(EXT){
      var order = (sum.by_section||[]).map(function(s){return s.section;});
      order.forEach(function(sec){
        var list = (bySec[sec]||[]);   // 2026-12-11: البند المعلّم خارجي يظهر حتى لو من غير لينك
        if(!list.length) return;
        var cnt = {}, tot = 0;
        list.forEach(function(it){ cnt[it.status]=(cnt[it.status]||0)+1; tot++; });
        var chips = Object.keys(cnt).map(function(k){ return '<span class="chip s-'+stClass(k)+'">'+esc(k)+' '+cnt[k]+'</span>'; }).join('');
        html += '<section><h2><span class="n">'+tot+'</span>'+esc(sec)+'</h2><div class="chips">'+chips+'</div>'+
          '<table><thead><tr><th>#</th><th>البند</th><th>الحالة</th><th class="h-o">المنفذ</th><th class="h-o">المراجع</th><th class="h-s">المعيار</th><th>الدليل</th></tr></thead><tbody>'+
          list.map(function(it){ return rowHtml(it,true); }).join('')+'</tbody></table></section>';
      });
      $('#ttl').textContent = 'البنود المعلَّمة للعرض الخارجي — ' + rows.length;
      $('#sub').textContent = 'البنود المعلَّمة للعرض الخارجي (مستثمرين وجهات حكومية)، مقسّمة بالأقسام. الحالة الحقيقية مش «تم التنفيذ».';
    } else {
      html = '<section><h2><span class="n">'+rows.length+'</span>البنود</h2>'+
        '<table><thead><tr><th>#</th><th>البند</th><th>الحالة</th><th class="h-o">المسؤول</th><th class="h-o">المراجع</th><th class="h-s">المعيار</th><th>الدليل</th></tr></thead><tbody>'+
        rows.map(function(it){ return rowHtml(it,false); }).join('')+'</tbody></table></section>';
      $('#ttl').textContent = 'سجل البنود — ' + rows.length;
      $('#sub').textContent = 'الشاشة الداخلية: كل البنود بحالاتها ومراجعاتها.';
    }
    $('#body').innerHTML = html || '<div class="empty">مفيش نتائج</div>';
    [].forEach.call(document.querySelectorAll('button.edit'), function(b){
      b.onclick = function(){ openEdit(b.getAttribute('data-code')); };
    });
  }

  function fillFilters(sum){
    var sec = $('#f-section'), st = $('#f-status');
    (sum.by_section||[]).forEach(function(s){ var o=document.createElement('option'); o.value=s.section; o.textContent=s.section+' ('+s.total+')'; sec.appendChild(o); });
    (sum.by_status||[]).forEach(function(s){ var o=document.createElement('option'); o.value=s.status; o.textContent=(s.status===AWAITING?AWAITING_AR:s.status)+' ('+s.c+')'; st.appendChild(o); });
  }

  var CUR = null;
  function openEdit(code){
    api('item/'+encodeURIComponent(code)).then(function(r){
      CUR = r.item;
      $('#dlg-h').textContent = r.item.code + ' — ' + r.item.title.slice(0,80);
      $('#e-status').innerHTML = STATUS.map(function(s){ return '<option>'+esc(s)+'</option>'; }).join('');
      $('#e-status').value = r.item.status;
      showApproval(r.item);
      $('#e-owner').innerHTML = (OWNERS.length?OWNERS:[]).map(function(o){ return '<option>'+esc(o)+'</option>'; }).join('');
      $('#e-owner').value = r.item.owner;
      $('#e-ev').value = r.item.evidence_url || '';
      $('#e-by').value = r.item.reviewed_by || '';
      $('#e-at').value = (r.item.reviewed_at||'').slice(0,10);
      $('#e-rev').value = r.item.review_evidence || '';
      $('#dlg').showModal();
    }).catch(function(e){ toast(e.message,true); });
  }

  $('#frm').addEventListener('submit', function(ev){
    if(ev.submitter && ev.submitter.value==='cancel'){ return; }
    ev.preventDefault();
    var body = { status: $('#e-status').value, owner: $('#e-owner').value, evidence_url: $('#e-ev').value.trim() };
    var by=$('#e-by').value.trim(), at=$('#e-at').value.trim(), rv=$('#e-rev').value.trim();
    if(by||at||rv){ body.reviewed_by=by; body.reviewed_at=at; body.review_evidence=rv; }
    api('item/'+encodeURIComponent(CUR.code), { method:'POST', body: JSON.stringify(body) })
      .then(function(r){ $('#dlg').close(); toast('اتحفظ: ' + r.item.code + ' — ' + r.item.status); load(); })
      .catch(function(e){ toast(e.message,true); });
  });

  // CH-105: الموافقة في شاشة التعديل
  var APV = document.createElement('div'); APV.className = 'hint';
  $('#frm .dlg-b').insertBefore(APV, $('#frm .dlg-b').firstChild);
  function showApproval(it){
    var txt = 'اتنشأ: ' + (it.created_at||'').slice(0,10);
    if(it.owner_approval===1) txt += ' · ' + AWAITING_AR;
    if(it.owner_approval===2) txt += ' · وافق ' + (it.owner_approved_by||'') + ' يوم ' + (it.owner_approved_at||'').slice(0,10);
    APV.textContent = txt + ' ';
    var next = it.owner_approval===1 ? (CANAPPROVE ? 2 : 0) : (it.owner_approval===0 ? 1 : 0);
    if(!READY || !CANWRITE || !next) return;
    var b = document.createElement('button'); b.type = 'button'; b.id = 'b-apv';
    b.textContent = next===2 ? 'موافقة المالك' : 'طلب موافقة المالك';
    b.onclick = function(){
      api('item/'+encodeURIComponent(it.code), { method:'POST', body: JSON.stringify({ owner_approval: next }) })
        .then(function(r){ CUR = r.item; showApproval(r.item); toast(next===2?'تمت الموافقة':'اتطلبت الموافقة'); load(); })
        .catch(function(e){ toast(e.message,true); });
    };
    APV.appendChild(b);
  }

  // CH-105: بند جديد
  var NEWBTN = document.createElement('button'); NEWBTN.type = 'button'; NEWBTN.id = 'b-new'; NEWBTN.textContent = '+ بند جديد'; NEWBTN.hidden = true;
  $('.bar').insertBefore(NEWBTN, $('#q'));
  var NEW = document.createElement('dialog'); NEW.id = 'dlg-new';
  NEW.innerHTML = '<form method="dialog" id="frm-new"><div class="dlg-h">بند جديد — بيدخل بانتظار موافقة المالك</div><div class="dlg-b">'+
    '<label>عنوان البند<textarea id="n-title" maxlength="500"></textarea></label><label>المالك<select id="n-owner"></select></label>'+
    '<label>القسم<input id="n-section" list="n-sections" maxlength="60"><datalist id="n-sections"></datalist></label>'+
    '<label>الكود (اختياري)<input id="n-code" dir="ltr" maxlength="40" placeholder="NEW-001"></label></div>'+
    '<div class="dlg-f"><button class="pri" value="save">إنشاء</button><button value="cancel">إلغاء</button></div></form>';
  document.body.appendChild(NEW);
  NEWBTN.addEventListener('click', function(){
    $('#frm-new').reset();
    $('#n-owner').innerHTML = '<option value="">— اختار المالك —</option>' + OWNERS.map(function(o){ return '<option>'+esc(o)+'</option>'; }).join('');
    $('#n-sections').innerHTML = [].map.call(document.querySelectorAll('#f-section option'), function(o){ return o.value ? '<option>'+esc(o.value)+'</option>' : ''; }).join('');
    NEW.showModal();
  });
  $('#frm-new').addEventListener('submit', function(ev){
    if(ev.submitter && ev.submitter.value==='cancel'){ return; }
    ev.preventDefault();
    var body = { title: $('#n-title').value.trim(), owner: $('#n-owner').value, section: $('#n-section').value.trim(), code: $('#n-code').value.trim() };
    api('items', { method:'POST', body: JSON.stringify(body) })
      .then(function(r){ NEW.close(); toast('اتنشأ: ' + r.item.code + ' — ' + AWAITING_AR); load(); })
      .catch(function(e){ toast(e.message,true); });
  });

  var timer=null;
  function load(){
    var p = new URLSearchParams();
    var q=$('#q').value.trim(); if(q) p.set('q',q);
    var s=$('#f-section').value; if(s) p.set('section',s);
    var t=$('#f-status').value; if(t) p.set('status',t);
    p.set('limit','1000');
    if(EXT) p.set('ext','1');   // 2026-12-11: شاشة الخارجية = المعلَّم للعرض الخارجي بس (is_external=1)
    Promise.all([api('summary'), api('items?'+p.toString())]).then(function(a){
      var sum=a[0], data=a[1];
      OWNERS = sum.owners || [];
      STATUS = sum.statuses || [];
      if(!$('#f-section').dataset.done){ fillFilters(sum); $('#f-section').dataset.done='1'; }
      renderKpis(sum.totals); setViewCounts(sum.totals); render(sum,data);
    }).catch(function(e){ $('#body').innerHTML='<div class="empty">'+esc(e.message)+'</div>'; });
  }
  $('#q').addEventListener('input', function(){ clearTimeout(timer); timer=setTimeout(load,300); });
  $('#f-section').addEventListener('change', load);
  $('#f-status').addEventListener('change', load);
  if(EXT){ $('#v-ext').classList.add('on'); } else { $('#v-int').classList.add('on'); }
  api('summary').then(function(sum){
    // صلاحية التعديل: من غير ما نكشف الأدوار، بنجرب POST فاضي؟ لأ — بنعتمد على العلم من الـsummary
    CANWRITE = !!sum.can_write;
    CANAPPROVE = !!sum.can_approve;
    READY = !!sum.approval_ready;
    NEWBTN.hidden = EXT || !CANWRITE || !READY;
  }).catch(function(){});
  load();
})();
