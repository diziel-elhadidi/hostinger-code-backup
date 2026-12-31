(async function () {
  var tok = location.pathname.split('/').pop(), $ = function (i) { return document.getElementById(i); };
  try {
    var r = await fetch('/api/share/' + encodeURIComponent(tok)); var d = await r.json(); $('loading').hidden = true;
    if (!r.ok) { $('dead').textContent = d.error || 'الرابط غير صالح'; $('dead').hidden = false; return; }
    $('co').textContent = d.company || 'متابعة الرحلة';
    $('route').textContent = d.from_place + ' ← ' + d.to_place;
    $('note').textContent = 'رحلة ' + (d.code || '') + ' — ' + (d.delivered ? 'تم التسليم' + (d.delivery_date ? ' بتاريخ ' + d.delivery_date : '') : 'الحالة الحالية: ' + d.status);
    $('steps').innerHTML = '';
    d.stages.forEach(function (s, i) { var li = document.createElement('li'); li.className = i < d.stage || d.delivered ? 'done' : i === d.stage ? 'now' : ''; var m = document.createElement('i'); li.appendChild(m); li.appendChild(document.createTextNode(s)); $('steps').appendChild(li); });
    if (d.whatsapp) { var n = String(d.whatsapp).replace(/\D/g, ''); if (n) { $('wa').href = 'https://wa.me/' + n; $('wa').hidden = false; } }
    $('app').hidden = false;
  } catch (e) { $('loading').hidden = true; $('dead').textContent = 'تعذّر التحميل. جرّب تاني.'; $('dead').hidden = false; }
})();
