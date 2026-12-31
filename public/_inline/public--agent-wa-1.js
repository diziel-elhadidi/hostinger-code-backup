const $ = (id) => document.getElementById(id);
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmtAt = (v) => { const s = String(v == null ? '' : v); const m = s.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/); return m ? m[3] + '/' + m[2] + '/' + m[1] + ' ' + m[4] + ':' + m[5] : (s ? s.slice(0, 16) : '—'); };
function fail(e) { const el = $('err'); el.style.display = 'block'; el.textContent = String((e && e.message) || e); $('ok').style.display = 'none'; }
function good(t) { const el = $('ok'); el.style.display = 'block'; el.textContent = t; $('err').style.display = 'none'; }
async function api(path, opts) {
  const r = await fetch('/api/agent-wa/' + path, Object.assign({ credentials: 'same-origin', headers: { 'Content-Type': 'application/json' } }, opts || {}));
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || j.message || ('خطأ ' + r.status));
  return j;
}
async function loadCfg() {
  const o = await api('');
  $('cfg').innerHTML = '<span>المفتاح: <b>' + (o.on ? '<span class="pill ok">مفتوح</span>' : '<span class="pill bad">مقفول</span>') + '</b></span>'
    + '<span>السقف في الساعة: <b>' + (o.cap_per_hour == null ? '<span class="pill bad">محتاج إعداد</span>' : o.cap_per_hour + ' رسالة') + '</b></span>'
    + '<span>اتستخدم في آخر ساعة: <b>' + o.used_last_hour + '</b></span>';
  $('cfg_on').value = o.on ? 'on' : 'off';
  if (o.cap_per_hour != null) $('cfg_cap').value = o.cap_per_hour;
}
async function loadAgents() {
  const j = await api('agents?q=' + encodeURIComponent($('q').value || ''));
  const el = $('agents');
  if (!j.rows || !j.rows.length) { el.innerHTML = '<tr><td colspan="7" class="empty">مفيش وكلاء أو ملاك مطابقين.</td></tr>'; return; }
  el.innerHTML = j.rows.map((a) => {
    const cls = a.state === 'verified' ? 'ok' : (a.state === 'PHONE_CHANGED' ? 'warn' : 'bad');
    return '<tr><td>' + esc(a.code) + '</td><td>' + esc(a.name) + '</td><td>' + esc(a.type) + '</td><td dir="ltr">' + esc(a.phone_mask || '—') + '</td>'
      + '<td><span class="pill ' + cls + '">' + esc(a.state_label.ar) + '</span> <span class="muted" dir="ltr">' + esc(a.state_label.en) + '</span></td>'
      + '<td>' + esc(a.verified_at ? fmtAt(a.verified_at) : '—') + '</td>'
      + '<td><button class="ghost" data-verify="' + esc(a.code) + '">أكّد الرقم</button> <button class="ghost" data-pick="' + esc(a.code) + '">اختاره</button></td></tr>';
  }).join('');
}
async function loadLog() {
  const j = await api('log?limit=100');
  const el = $('log');
  if (!j.rows || !j.rows.length) { el.innerHTML = '<tr><td colspan="8" class="empty">مفيش رسائل اتسجلت بعد.</td></tr>'; return; }
  el.innerHTML = j.rows.map((r) => {
    const cls = r.status === 'sent' ? 'ok' : (r.status === 'no_provider' || r.status === 'retry') ? 'warn' : 'bad';
    return '<tr><td>' + r.id + '</td><td>' + esc(r.party_code) + '</td><td dir="ltr">' + esc(r.phone_mask || '—') + '</td><td>' + esc((r.template_label && r.template_label.ar) || '—') + '</td>'
      + '<td><span class="pill ' + cls + '">' + esc(r.status_label.ar) + '</span></td><td>' + esc(r.reason || '—') + '</td><td>' + esc(fmtAt(r.at)) + '</td><td>' + esc(r.by || '—') + '</td></tr>';
  }).join('');
}
window.verifyParty = async (code) => {
  // UI-119 (قرار 2026-12-23): تأكيد رقم طرف بضغطة من غير سؤال — الرقم بعدها بيبقى معتمد للواتساب
  if (!window.confirm('تأكّد رقم الطرف ' + code + '؟ بعد التأكيد الرقم يبقى معتمد لإرسال واتساب عليه.')) return;
  try { await api('verify', { method: 'POST', body: { party_code: code } }); good('الرقم اتأكد للطرف ' + code); loadAgents(); }
  catch (e) { fail(e); }
};
window.pick = (code) => { $('s_party').value = code; $('s_preview').click(); };
$('cfg_save').onclick = async () => {
  try {
    const body = { on: $('cfg_on').value, max_per_hour: $('cfg_cap').value };
    const r = await api('settings', { method: 'POST', body });
    good('اتحفظ — المفتاح: ' + (r.on ? 'مفتوح' : 'مقفول') + (r.cap_per_hour ? ' · السقف: ' + r.cap_per_hour : ''));
    loadCfg();
  } catch (e) { fail(e); }
};
$('flush').onclick = async () => {
  // UI-119 (قرار 2026-12-23): «إرسال الطابور» بيبعت واتساب خارجي لكل الطابور بضغطة — تأكيد + قفل الزرار
  if (!window.confirm('تبعت كل رسايل الطابور دلوقتي؟ ده إرسال واتساب حقيقي لأطراف بره النظام، ومش بيتلغى بعد ما يتبعت.')) return;
  const _fb = $('flush'); if (_fb.disabled) return; _fb.disabled = true;
  try { const r = await api('flush', { method: 'POST', body: {} }); good('الطابور: اتبعت ' + r.sent + (r.skipped ? ' · ' + r.skipped : '') + ' · اتزامن ' + r.synced); loadCfg(); loadLog(); }
  catch (e) { fail(e); }
  finally { _fb.disabled = false; }
};
$('search').onclick = () => loadAgents().catch(fail);
$('s_preview').onclick = async () => {
  try {
    const j = await api('preview?party=' + encodeURIComponent($('s_party').value) + '&template=' + encodeURIComponent($('s_tpl').value) + '&ref=' + encodeURIComponent($('s_ref').value || ''));
    $('s_show').style.display = 'block';
    $('s_show').textContent = 'إلى: ' + (j.to || '—') + '\n' + j.title + '\n' + j.body + (j.can_send ? '' : '\n\n(مش هتتبعت: ' + j.why + ')');
    if (!$('s_body').value) $('s_body').value = j.body;
    good('راجع النص تحت قبل الإرسال.');
  } catch (e) { fail(e); }
};
$('s_send').onclick = async () => {
  try {
    const body = { party_code: $('s_party').value, template: $('s_tpl').value, ref: $('s_ref').value || null };
    if ($('s_body').value) body.body = $('s_body').value;
    const r = await api('send', { method: 'POST', body });
    good('اتسجلت (' + r.status_label.ar + ') للرقم ' + r.to + (r.status === 'no_provider' ? ' — مفيش مزوّد مضبوط، فمفيش إرسال' : ''));
    $('s_body').value = ''; $('s_show').style.display = 'none';
    loadLog(); loadCfg();
  } catch (e) { fail(e); }
};
(async () => { try { await loadCfg(); await loadAgents(); await loadLog(); } catch (e) { fail(e); } })();

// CSP-INLINE-HANDLERS: verifyParty/pick كانوا onclick= في قالب — بقوا تفويض
document.addEventListener('click', function(e){
  const t = e.target; const el = t && t.closest ? t.closest('[data-verify],[data-pick]') : null;
  if (!el) return;
  if (el.hasAttribute('data-verify') && typeof verifyParty === 'function') return verifyParty(el.getAttribute('data-verify'));
  if (el.hasAttribute('data-pick') && typeof pick === 'function') return pick(el.getAttribute('data-pick'));
});
