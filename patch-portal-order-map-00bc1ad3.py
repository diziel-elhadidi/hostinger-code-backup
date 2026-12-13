#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""patch-portal-order-map.py — endpoint واحد لخريطة الطلب: portal/order/<code>.

الاستخدام (من مجلد السيرفر):
    python3 patch-portal-order-map.py portal.js

باك أب + assert + node --check + سطر changelog. مفيش أي لمس لـ server.js ولا للوجين ولا للفلوس.
"""
import io, os, sys, time, shutil, subprocess

DEFAULT = "portal.js"

VIEW_FN = r"""// ---------- خريطة الطلب: عربيات الطلب الواحدة + مواقعها في رد واحد ----------
// إحداثيات المدن الرئيسية (خط مستقيم). أي مكان متسجل في الأماكن بإحداثياته بياخد الأولوية عليه.
const normPlace = (s) => String(s || '').split(/[—\-–(]/)[0].trim().replace(/^ال/, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ');
// إحداثيات المدن الرئيسية (خط مستقيم). أي مكان متسجل في «الأماكن» بإحداثياته بياخد الأولوية على القاموس ده.
const CITY_RAW = {
  'القاهرة': [30.04442, 31.235712], 'الإسكندرية': [31.200092, 29.918739], 'أسيوط': [27.178312, 31.185926], 'أسوان': [24.088938, 32.899829],
  'الجيزة': [30.013056, 31.208853], 'شبرا الخيمة': [30.128611, 31.242222], 'بنها': [30.466667, 31.183333], 'طنطا': [30.788457, 31.001862],
  'المحلة الكبرى': [30.970633, 31.166667], 'كفر الشيخ': [31.111735, 30.939737], 'دمنهور': [31.034082, 30.468233], 'دمياط': [31.416479, 31.813327],
  'المنصورة': [31.040948, 31.37847], 'الزقازيق': [30.58768, 31.502], 'بورسعيد': [31.265289, 32.301866], 'الإسماعيلية': [30.596492, 32.271455],
  'السويس': [29.966834, 32.549807], 'العين السخنة': [29.6005, 32.3306], 'شبين الكوم': [30.554971, 31.009018], 'مدينة السادات': [30.366667, 30.533333],
  'السادس من أكتوبر': [29.928542, 30.918805], 'العاشر من رمضان': [30.293714, 31.744227], 'برج العرب': [30.918805, 29.547502], 'الفيوم': [29.308376, 30.84285],
  'بني سويف': [29.066132, 31.099428], 'المنيا': [28.109878, 30.750299], 'ملوي': [27.7314, 30.8416], 'أسيوط الجديدة': [27.1907, 31.2569],
  'سوهاج': [26.559719, 31.694793], 'جرجا': [26.3372, 31.8916], 'طهطا': [26.7693, 31.4953], 'قنا': [26.155124, 32.716013],
  'الأقصر': [25.687243, 32.639636], 'إدفو': [24.9776, 32.8747], 'كوم أمبو': [24.4764, 32.9465], 'الغردقة': [27.257896, 33.811607],
  'سفاجا': [26.7457, 33.9365], 'مرسى علم': [25.0698, 34.9007], 'شرم الشيخ': [27.915817, 34.32995], 'مرسى مطروح': [31.354344, 27.237322],
  'سيوة': [29.2032, 25.5195], 'الواحات البحرية': [28.3486, 28.8653], 'الخارجة': [25.4514, 30.5464], 'الداخلة': [25.5101, 28.9726],
};
const CITY_LL = (() => { const o = {}; for (const k in CITY_RAW) o[normPlace(k)] = CITY_RAW[k]; return o; })();
function llOf(c, name) {
  const nm = normPlace(name); if (!nm) return null;
  for (const pl of ((c && c.R && c.R.places) || [])) {
    const a = normPlace(pl.name), al = normPlace(pl.alias);
    if (!a || (a !== nm && al !== nm)) continue;
    const la = +(pl.lat != null ? pl.lat : pl.latitude), ln = +(pl.lng != null ? pl.lng : pl.longitude);
    if (Number.isFinite(la) && Number.isFinite(ln) && la && ln) return [la, ln];
  }
  return CITY_LL[nm] || null;
}
const kmBetween = (a, b) => { if (!a || !b) return null; const R = 6371, r = (d) => d * Math.PI / 180; const dLat = r(b[0] - a[0]), dLng = r(b[1] - a[1]); const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(dLng / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
const bearBetween = (a, b) => { if (!a || !b) return null; const r = (d) => d * Math.PI / 180; const dLng = r(b[1] - a[1]); const y = Math.sin(dLng) * Math.cos(r(b[0])); const x = Math.cos(r(a[0])) * Math.sin(r(b[0])) - Math.sin(r(a[0])) * Math.cos(r(b[0])) * Math.cos(dLng); return Math.round((Math.atan2(y, x) * 180 / Math.PI + 360) % 360); };
function orderView(u, code) {
  const x = context(u); if (!x) return null; const { c, p, kind, perms } = x;
  if (kind !== 'client') return null;                       // خريطة الطلب للعميل صاحب الطلب بس
  const f = (c.R.offers || []).find(r => r.code === code && r.client === p.code);
  if (!f) return null;
  const from_ll = llOf(c, f.from_place), to_ll = llOf(c, f.to_place);
  const ops = mineOps(c, p.code, kind).filter(o => o.offer === code);
  const trucks = ops.map(o => {
    const s = shipment(c, o, kind, perms);
    const t = { code: o.code, plate: o.plate || null, truck: o.truck || null, driver_name: o.driver_name || '', status: o.status, stage: s.stage, cancelled: !!s.cancelled, client_ok: s.client_ok || null, can_decide: !!s.can_decide, live: s.live || null };
    if (t.live) {
      let trail = [];
      try { trail = D.db.prepare('SELECT lat,lng FROM track_points WHERE operation=? AND ts>=? ORDER BY ts, id').all(o.code, Date.now() - 10 * 60000).map(r => [r.lat, r.lng]); } catch (e) { trail = []; }
      if (trail.length > 80) { const step = Math.ceil(trail.length / 80); trail = trail.filter((_, i) => i % step === 0); }
      t.trail = trail;
      const ll = [t.live.lat, t.live.lng];
      t.bearing = trail.length > 1 ? bearBetween(trail[trail.length - 2], trail[trail.length - 1]) : (from_ll ? bearBetween(from_ll, ll) : null);
      const left = to_ll ? kmBetween(ll, to_ll) : null;
      t.km_left = left == null ? null : Math.round(left);
      const sp = t.live.speed && t.live.speed > 5 ? t.live.speed : 50;   // خط مستقيم: سرعة الشاحنة الحالية، وإلا 50 كم/س
      t.eta_min = left == null ? null : Math.max(1, Math.round(left / sp * 60));
    }
    return t;
  });
  return { code: f.code, trucks_needed: f.trucks_needed != null ? f.trucks_needed : null, state: f.status || f.state || null, cargo: f.cargo || '', tons: f.tons != null ? f.tons : null, from_place: f.from_place || '', to_place: f.to_place || '', from_ll, to_ll, trucks };
}
"""

OLD_ROUTE = "    if (p[1] === 'shipment' && p[2]) { const s = oneShipment(u, p[2]); if (!s) throw nf('الرحلة غير موجودة'); return send(res, 200, s), true; }"
NEW_ROUTE = OLD_ROUTE + "\n    if (p[1] === 'order' && p[2]) { const o = orderView(u, p[2]); if (!o) throw nf('الطلب غير موجود'); return send(res, 200, o), true; }"

EDITS = [
    ("async function route(ctx) {", VIEW_FN + "async function route(ctx) {"),
    (OLD_ROUTE, NEW_ROUTE),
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
    print("patched: %s (2 تعديلات)" % path)
    try:
        r = subprocess.run(["node", "--check", path], capture_output=True, text=True)
        print("node --check: " + ("OK" if r.returncode == 0 else "FAILED\n" + r.stderr))
        if r.returncode != 0:
            shutil.copy2(bak, path)
            sys.exit("رجّعت النسخة القديمة لأن الفحص فشل.")
    except FileNotFoundError:
        print("node مش موجود هنا — اعمل node --check يدوي قبل الريستارت.")
    print("changelog: %s | portal.js | endpoint portal/order/<code>: عربيات الطلب + مواقعها + مسار آخر ١٠ دقايق + اتجاه + باقي المسافة والوقت خط مستقيم | تنفيذ آلي" % time.strftime("%Y-%m-%d %H:%M", time.localtime()))


if __name__ == "__main__":
    main()
