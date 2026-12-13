#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""patch-app-order-map.py — خريطة الطلب في شاشة #/order/<code>.

الاستخدام (من مجلد السيرفر):
    python3 patch-app-order-map.py app.js

7 استبدالات صغيرة، كل واحد بـassert. باك أب + node --check + changelog.
"""
import io, os, sys, time, shutil, subprocess

DEFAULT = "app.js"

HELPERS = r"""// ---------- خريطة الطلب: كل عربيات الطلب على خريطة واحدة ----------
const etaWords = (m) => m == null ? '' : m < 60 ? `${Math.max(1, Math.round(m))} دقيقة` : `${(m / 60).toFixed(m < 600 ? 1 : 0)} ساعة`;
const etaLine = (t) => !t || !t.live || t.km_left == null ? null : h('div', { class: 'muted', style: 'font-size:12px' }, `باقي ${fmtNum(t.km_left)} كم • حوالي ${etaWords(t.eta_min)} (خط مستقيم)`);
const noseLL = (ll, brg, km) => { const R = 6371, d = km / R, b = brg * Math.PI / 180, a1 = ll[0] * Math.PI / 180, o1 = ll[1] * Math.PI / 180; const a2 = Math.asin(Math.sin(a1) * Math.cos(d) + Math.cos(a1) * Math.sin(d) * Math.cos(b)); const o2 = o1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(a1), Math.cos(d) - Math.sin(a1) * Math.sin(a2)); return [a2 * 180 / Math.PI, o2 * 180 / Math.PI]; };
// لافتة الماركر: مبتلزقش في النقطة (١٠ بكسل فوقها)، ولو اتنين قريبين بتطلع اللي فوق
const pinLevelCss = () => { if (document.getElementById('dz-pin-lv')) return; const st = document.createElement('style'); st.id = 'dz-pin-lv'; st.textContent = '.pin.lv0 b{transform:translateX(-50%) translateY(-4px)}.pin.lv1 b{transform:translateX(-50%) translateY(-24px)}.pin.lv2 b{transform:translateX(-50%) translateY(-42px)}.pin.lv3 b{transform:translateX(-50%) translateY(-60px)}.pin.lv4 b{transform:translateX(-50%) translateY(-78px)}'; document.head.append(st); };
const pinLv = (state, label, lv) => L.divIcon({ className: 'pin ' + state + ' lv' + (lv || 0), html: h('div', {}, h('i', {}), label ? h('b', {}, label) : null), iconSize: [20, 20], iconAnchor: [10, 10] });
async function orderMapDraw(mapBox, mapEl, mapInfo, od) {
  if (!((od && od.trucks) || []).some(t => t.live)) { mapBox.hidden = true; return; }
  let map; try { await loadLeaflet(); pinLevelCss(); map = makeMap(mapEl); } catch (e) { mapBox.hidden = true; mapInfo.replaceChildren(h('span', { class: 'muted' }, 'تعذر تحميل الخريطة — المواقع ظاهرة تحت في كروت العربيات.')); return; }
  let layer = null, tok = 0;
  const paint = (d) => {
    if (!map) return;
    if (layer) layer.remove(); layer = L.layerGroup().addTo(map);
    const b = [];
    if (d.from_ll && d.to_ll) L.polyline([d.from_ll, d.to_ll], { color: '#8fa2c4', weight: 2, dashArray: '6 8', opacity: .9 }).addTo(layer);
    if (d.from_ll) L.circleMarker(d.from_ll, { radius: 7, color: '#fff', weight: 2, fillColor: '#2f6f4f', fillOpacity: 1 }).addTo(layer).bindTooltip('من: ' + (d.from_place || ''));
    if (d.to_ll) { L.circleMarker(d.to_ll, { radius: 7, color: '#fff', weight: 2, fillColor: '#a33', fillOpacity: 1 }).addTo(layer).bindTooltip('إلى: ' + (d.to_place || '')); b.push(d.to_ll); }
    const movers = (d.trucks || []).filter(t => t.live);
    for (const t of movers) {
      const ll = [t.live.lat, t.live.lng]; b.push(ll);
      if (t.trail && t.trail.length > 1) L.polyline(t.trail, { color: '#B8892B', weight: 3, opacity: .5 }).addTo(layer);
      if (t.bearing != null) L.polyline([ll, noseLL(ll, t.bearing, .4)], { color: '#B8892B', weight: 4, opacity: .95 }).addTo(layer);
    }
    if (b.length > 1) map.fitBounds(b, { padding: [34, 34] }); else if (b.length) map.setView(b[0], 11);
    const my = ++tok;
    setTimeout(() => {
      if (my !== tok || !map) return;
      const placed = [];
      const fits = (r) => !placed.some(q => r.left < q.right && r.right > q.left && r.top < q.bottom && r.bottom > q.top);
      for (const t of movers) {
        const ll = [t.live.lat, t.live.lng]; const pt = map.latLngToContainerPoint(ll);
        const w = Math.max(62, String(t.plate || t.code).length * 8 + 20);
        let lv = 0;
        for (; lv < 5; lv++) { const bottom = pt.y - 16 - lv * 20; const r = { left: pt.x - w / 2, right: pt.x + w / 2, top: bottom - 18, bottom }; if (fits(r)) { placed.push(r); break; } }
        if (lv > 4) lv = 4;
        const mk = L.marker(ll, { icon: pinLv(t.live.state, t.plate || t.code, lv) }).addTo(layer);
        mk.bindTooltip(`${t.plate || t.code}${t.driver_name ? ' • ' + t.driver_name : ''}${t.km_left != null ? ' • باقي ' + fmtNum(t.km_left) + ' كم' : ''}`);
        mk.on('click', () => { const el = document.getElementById('tcard-' + t.code); if (!el) return; el.scrollIntoView({ behavior: 'smooth', block: 'center' }); const old = el.style.boxShadow; el.style.boxShadow = '0 0 0 2px #B8892B'; setTimeout(() => { el.style.boxShadow = old; }, 1800); });
      }
    }, 90);
    const n = movers.length;
    mapInfo.replaceChildren(h('span', { class: 'badge live' }, `${n} عربية على الخريطة`), h('span', { class: 'muted' }, ' • بيتحدّث كل ٣٠ ثانية'));
  };
  paint(od);
  const oc = od.code;
  PORTAL.timer = setInterval(async () => { if (!document.body.contains(mapEl)) { clearInterval(PORTAL.timer); return; } try { paint(await api('portal/order/' + encodeURIComponent(oc))); } catch (e) {} }, 30000);
}
"""

EDITS = [
    # 1) helpers before the order screen
    ("// ---------- الطلب المجمع: كل عربية لوحدها، وحالتها، وموافقة العميل على كل واحدة ----------",
     HELPERS + "// ---------- الطلب المجمع: كل عربية لوحدها، وحالتها، وموافقة العميل على كل واحدة ----------"),
    # 2) الدالة بقت async وبتجيب بيانات الخريطة
    ("function portalOrder(code) {",
     "async function portalOrder(code) {\n  let od = null; try { od = await api('portal/order/' + encodeURIComponent(code)); } catch (e) { od = null; }"),
    # 3) خريطة بيانات العربيات بالكود
    ("  const live = all.filter(x => !x.cancelled);",
     "  const live = all.filter(x => !x.cancelled);\n  const tl = {}; ((od && od.trucks) || []).forEach(t => { tl[t.code] = t; });"),
    # 4) عناصر الخريطة قبل شل الصفحة
    ("  portalShell('order', back,",
     "  const mapEl = h('div', { class: 'map small', dir: 'ltr' }), mapInfo = h('div', { class: 'p-mapinfo' }), mapBox = h('div', { class: 'panel' }, h('h4', {}, 'العربيات على الخريطة'), mapEl, mapInfo);\n  portalShell('order', back,"),
    # 5) الخريطة فوق كروت العربيات
    ("    h('h4', {}, 'العربيات على الطلب'),",
     "    mapBox,\n    h('h4', {}, 'العربيات على الطلب'),"),
    # 6) الكارت بياخد id + سطر الباقي والوقت
    ("const card = (x) => h('div', { class: 'panel', style: 'margin-bottom:10px' },",
     "const card = (x) => h('div', { class: 'panel', id: 'tcard-' + x.code, style: 'margin-bottom:10px' },"),
    ("    x.client_ok === 'مرفوض' && x.client_ok_note ? h('div', { class: 'asst-chk warn' }, 'سبب الرفض: ' + x.client_ok_note) : null,",
     "    etaLine(tl[x.code]),\n    x.client_ok === 'مرفوض' && x.client_ok_note ? h('div', { class: 'asst-chk warn' }, 'سبب الرفض: ' + x.client_ok_note) : null,"),
    # 7) رسم الخريطة بعد الشل
    ("    h('small', { class: 'muted' }, 'كل عربية بتتحرك لوحدها أول ما توافق عليها — موافقتك على عربية مش بتستنى الباقي.'));",
     "    h('small', { class: 'muted' }, 'كل عربية بتتحرك لوحدها أول ما توافق عليها — موافقتك على عربية مش بتستنى الباقي.'));\n  await orderMapDraw(mapBox, mapEl, mapInfo, od);"),
]


def main():
    path = sys.argv[1] if len(sys.argv) > 1 else DEFAULT
    if not os.path.isfile(path):
        sys.exit("مفيش ملف بالمسار ده: " + path)
    src = io.open(path, encoding="utf-8").read()
    out = src
    for i, (old, new) in enumerate(EDITS, 1):
        n = out.count(old)
        if n != 1:
            sys.exit("وقف عند التعديل %d: النص الأصلي اتكرر %d مرة (المفروض مرة واحدة) — مفيش أي كتابة." % (i, n))
        out = out.replace(old, new, 1)
    bak = path + ".bak-" + time.strftime("%Y%m%d-%H%M")
    shutil.copy2(path, bak)
    io.open(path, "w", encoding="utf-8").write(out)
    print("backup: " + bak)
    print("patched: %s (8 تعديلات)" % path)
    try:
        r = subprocess.run(["node", "--check", path], capture_output=True, text=True)
        print("node --check: " + ("OK" if r.returncode == 0 else "FAILED\n" + r.stderr))
        if r.returncode != 0:
            shutil.copy2(bak, path)
            sys.exit("رجّعت النسخة القديمة لأن الفحص فشل.")
    except FileNotFoundError:
        print("node مش موجود هنا — اعمل node --check يدوي قبل الريستارت.")
    print("changelog: %s | app.js | خريطة الطلب: ماركر لكل عربية + سهم اتجاه + مسار آخر ١٠ دقايق + خط المصدر/الوجهة + باقي المسافة والوقت، والضغط على الماركر يوديك لكارت العربية | تنفيذ آلي" % time.strftime("%Y-%m-%d %H:%M", time.localtime()))


if __name__ == "__main__":
    main()
