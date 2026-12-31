const $ = (id) => document.getElementById(id);
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (v) => { const s = String(v == null ? '' : v); const m = s.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/); return m ? m[3] + '/' + m[2] + '/' + m[1] + ' ' + m[4] + ':' + m[5] : (s ? s.slice(0, 16) : '—'); };
// إصدار العقد: رقم العقد للعرض، والباقي (سعر/صلاحية) في عنوان الخانة — مفيش مفتاح داخلي في الواجهة
const docVer = (v) => { const parts = String(v == null ? '' : v).split('|'); const no = parts[0] || '—'; const price = parts[2] ? Number(parts[2]).toLocaleString('en-US') : null; const until = parts[3] ? fmt(parts[3]) : null; return { no, title: [price ? 'سعر ' + price : null, until ? 'صالح حتى ' + until : null].filter(Boolean).join(' · ') }; };
function fail(e) { const el = $('err'); el.style.display = 'block'; el.textContent = String((e && e.message) || e); $('ok').style.display = 'none'; }
function good(t) { const el = $('ok'); el.style.display = 'block'; el.textContent = t; $('err').style.display = 'none'; }
async function api(path, opts) {
  const r = await fetch('/api/contract-sign/' + path, Object.assign({ credentials: 'same-origin', headers: { 'Content-Type': 'application/json' } }, opts || {}));
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || j.message || ('خطأ ' + r.status));
  return j;
}
async function loadConfig() {
  const c = await api('config');
  if (c.need_setting) { $('ttl').innerHTML = '<span class="pill bad">محتاج إعداد</span> مدة صلاحية كود التوقيع مش مضبوطة — تتحدد من الإعدادات (contract_sign.code_ttl_min).'; $('start').disabled = true; $('sign').disabled = true; }
  else { $('ttl').textContent = 'الكود صالح ' + c.ttl_min + ' دقيقة — يتحدد من الإعدادات.'; }
}
async function loadLog() {
  const id = +$('cid').value; if (!id) return;
  const j = await api('log?contract=' + id);
  const el = $('log');
  if (!j.rows || !j.rows.length) { el.innerHTML = '<tr><td colspan="7" class="empty">مفيش طلبات توقيع على العقد ده.</td></tr>'; return; }
  el.innerHTML = j.rows.map((x) => { const dv = docVer(x.doc_version); return '<tr><td>' + x.id + '</td><td title="' + esc(dv.title) + '">' + esc(dv.no) + '</td><td>' + (x.status === 'signed' ? '<span class="pill ok">موقّع</span>' : x.status === 'pending' ? '<span class="pill warn">مستني</span>' : x.status === 'expired' ? '<span class="pill bad">انتهى</span>' : '<span class="pill">' + esc(x.status) + '</span>') + '</td><td>' + esc(x.signer_name || '—') + '</td><td>' + esc(x.signed_at ? fmt(x.signed_at) : '—') + '</td><td>' + esc(x.ip || '—') + '</td><td dir="ltr" style="font-family:monospace;font-size:11px">' + esc((x.snapshot_hash || '').slice(0, 16) || '—') + '</td></tr>'; }).join('');
  loadArch(id);
}
// UJ-CT-07: أرشيف النسخ الموقّعة — بصمة الملف وحالتها (مؤرشف / البصمة مختلفة / الملف مفقود)
async function loadArch(id, check) {
  const el = $('arch');
  let j; try { j = await api('archive?contract=' + id); } catch (e) { el.innerHTML = '<tr><td colspan="6" class="empty">' + esc(e.message || 'تعذر تحميل الأرشيف') + '</td></tr>'; return; }
  if (!j.rows || !j.rows.length) { el.innerHTML = '<tr><td colspan="6" class="empty">مفيش نسخة مؤرشفة على العقد ده بعد.</td></tr>'; return; }
  const rows = [];
  for (const a of j.rows) {
    let st = a.status_label || { ar: 'مؤرشف' };
    if (check) { try { const v = await api('archive/verify?id=' + encodeURIComponent(a.id)); st = v.label || st; } catch (e) { } }
    const cls = /مفقود/.test(st.ar) ? 'bad' : /مختلفة/.test(st.ar) ? 'bad' : 'ok';
    rows.push('<tr><td>' + a.id + '</td><td>' + esc(a.signer_name || '—') + '</td><td>' + esc(a.signed_at ? fmt(a.signed_at) : '—') + '</td><td dir="ltr" style="font-family:monospace;font-size:11px">' + esc(String(a.sha256 || '').slice(0, 16)) + '…</td><td><span class="pill ' + cls + '">' + esc(st.ar) + '</span> <span class="muted" dir="ltr">' + esc(st.en || '') + '</span></td><td><a href="/api/contract-sign/archive/file?id=' + encodeURIComponent(a.id) + '" download>تنزيل</a></td></tr>');
  }
  el.innerHTML = rows.join('');
}
$('verifyAll').onclick = () => { const id = +$('cid').value; if (!id) { fail('اكتب رقم العقد الأول'); return; } loadArch(id, true); };
$('start').onclick = async () => {
  try {
    const j = await api('start', { method: 'POST', body: JSON.stringify({ contract_id: +$('cid').value }) });
    $('startinfo').style.display = 'block';
    $('startinfo').innerHTML = 'طلب توقيع رقم <b>' + j.signature_id + '</b> · بصمة النسخة <span dir="ltr" style="font-family:monospace">' + esc(String(j.hash).slice(0, 16)) + '…</span><br>الكود اتبعت على حسابك. صالح لحد ' + esc(fmt(j.expires_at)) + (j.warning ? '<br><span style="color:#8a5a00">' + esc(j.warning) + '</span>' : '');
    good('الكود اتبعت على حسابك في التطبيق.');
    loadLog();
  } catch (e) { fail(e); }
};
$('sign').onclick = async () => {
  try {
    const j = await api('sign', { method: 'POST', body: JSON.stringify({ contract_id: +$('cid').value, full_name: $('name').value, code: $('code').value }) });
    good('تم التوقيع — ' + (j.contract_no || ('#' + j.contract_id)) + ' · ' + esc(j.name) + ' · ' + fmt(j.signed_at) + '. العقد مقفول، وأي تعديل بعده محتاج ملحق.');
    // UJ-CT-07: النسخة المؤرشفة — بصمة الملف وقابلية التنزيل
    if (j.archive && j.archive.id) {
      const a = j.archive;
      const box = document.createElement('div');
      box.className = 'ok';
      box.style.display = 'block';
      box.innerHTML = 'النسخة المؤرشفة اتحفظت · بصمة الملف <span dir="ltr" style="font-family:monospace">' + esc(String(a.sha256 || '').slice(0, 16)) + '…</span> · <a href="/api/contract-sign/archive/file?id=' + encodeURIComponent(a.id) + '" download>تنزيل نسخة العقد الموقّع</a>';
      $('ok').insertAdjacentElement('afterend', box);
    } else if (j.archive_warning) {
      const w = document.createElement('div');
      w.className = 'err';
      w.style.display = 'block';
      w.textContent = 'التوقيع تم، بس أرشفة النسخة ما تمّتش: ' + j.archive_warning;
      $('ok').insertAdjacentElement('afterend', w);
    }
    loadLog();
  } catch (e) { fail(e); }
};
$('export').onclick = async () => {
  try {
    const r = await fetch('/api/contract-sign/export', { credentials: 'same-origin' });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || ('خطأ ' + r.status));
    const blob = new Blob([j.csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'contract-signatures.csv'; a.click();
    good('اتصدّر ' + j.count + ' توقيع.');
  } catch (e) { fail(e); }
};
$('cid').addEventListener('change', () => loadLog().catch(fail));
const q = new URLSearchParams(location.search).get('c');
if (q) $('cid').value = q;
loadConfig().catch(fail);
if (q) loadLog().catch(fail);
