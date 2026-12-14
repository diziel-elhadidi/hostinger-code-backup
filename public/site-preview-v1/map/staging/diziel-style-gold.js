// Diziel light map style for OpenMapTiles-schema pmtiles (protomaps-leaflet)
(function () {
  const C = {
    land: '#EFD9A2', water: '#9CC7C4', park: '#C9D49A', building: '#DDBF80', buildingEdge: '#C9A865',
    motorway: '#A8431A', primary: '#C8702A', secondary: '#D99A45', tertiary: '#E3B566', minor: '#F6E8C4',
    casing: '#FBF3DC', navy: '#0B2240', rail: '#8A6D3B', boundary: '#9A7B45', residential: '#F3E2B4',
    industrial: '#E4CB90', sand: '#E8CF8C', farm: '#D2D9A0'
  };
  const FONT = window.DIZIEL_FONT || 'Plex Arabic';
  const is = (...v) => (z, f) => v.includes(f.props.class);
  const and = (...fs) => (z, f) => fs.every(x => x(z, f));
  const notTunnel = (z, f) => f.props.brunnel !== 'tunnel' && f.props.ramp !== 1;
  // width helper: interpolate between [zoom,width] stops
  const w = (stops) => (z) => {
    if (z <= stops[0][0]) return stops[0][1];
    for (let i = 1; i < stops.length; i++) {
      if (z <= stops[i][0]) { const [z0, w0] = stops[i - 1], [z1, w1] = stops[i]; return w0 + (w1 - w0) * (z - z0) / (z1 - z0); }
    }
    return stops[stops.length - 1][1];
  };
  const road = {
    motorway: { color: C.motorway, width: w([[5, 1], [9, 1.6], [12, 2.8], [14, 4.5], [18, 12]]), min: 0 },
    trunk: { color: C.motorway, width: w([[5, 0.9], [9, 1.4], [12, 2.4], [14, 4], [18, 10]]), min: 0 },
    primary: { color: C.primary, width: w([[7, 0.8], [10, 1.4], [12, 2.6], [14, 4.5], [18, 11]]), min: 7 },
    secondary: { color: C.secondary, width: w([[9, 0.8], [12, 1.8], [14, 3.5], [18, 9]]), min: 9 },
    tertiary: { color: C.tertiary, width: w([[10, 0.7], [12, 1.4], [14, 3], [18, 8]]), min: 10 },
    minor: { color: C.minor, width: w([[12, 0.6], [14, 2], [16, 4], [18, 7]]), min: 12 },
    service: { color: C.minor, width: w([[14, 1], [16, 2.5], [18, 4.5]]), min: 14 }
  };
  const order = ['service', 'minor', 'tertiary', 'secondary', 'primary', 'trunk', 'motorway'];
  const paint = [
    { dataLayer: 'landcover', filter: is('grass', 'wood', 'farmland'), symbolizer: new protomapsL.PolygonSymbolizer({ fill: C.farm }) },
    { dataLayer: 'landcover', filter: is('sand'), symbolizer: new protomapsL.PolygonSymbolizer({ fill: C.sand }) },
    { dataLayer: 'landuse', filter: is('residential', 'suburb', 'neighbourhood'), symbolizer: new protomapsL.PolygonSymbolizer({ fill: C.residential }) },
    { dataLayer: 'landuse', filter: is('industrial', 'commercial', 'retail'), symbolizer: new protomapsL.PolygonSymbolizer({ fill: C.industrial }) },
    { dataLayer: 'park', symbolizer: new protomapsL.PolygonSymbolizer({ fill: C.park }) },
    { dataLayer: 'landuse', filter: is('cemetery', 'playground', 'pitch', 'stadium', 'school', 'university', 'hospital'), symbolizer: new protomapsL.PolygonSymbolizer({ fill: C.park, opacity: 0.6 }) },
    { dataLayer: 'water', symbolizer: new protomapsL.PolygonSymbolizer({ fill: C.water }) },
    { dataLayer: 'waterway', minzoom: 8, symbolizer: new protomapsL.LineSymbolizer({ color: C.water, width: w([[8, 0.6], [14, 2], [18, 5]]) }) },
    { dataLayer: 'aeroway', filter: (z, f) => f.props.class === 'runway' || f.props.class === 'taxiway', symbolizer: new protomapsL.LineSymbolizer({ color: C.building, width: w([[10, 1], [14, 5], [18, 18]]) }) },
    { dataLayer: 'building', minzoom: 13, symbolizer: new protomapsL.PolygonSymbolizer({ fill: C.building, stroke: C.buildingEdge, width: 0.5 }) },
    { dataLayer: 'boundary', filter: (z, f) => f.props.admin_level <= 4 && !f.props.maritime, symbolizer: new protomapsL.LineSymbolizer({ color: C.boundary, width: 0.8, dash: [4, 3] }) },
    { dataLayer: 'transportation', minzoom: 11, filter: is('transit'), symbolizer: new protomapsL.LineSymbolizer({ color: C.rail, width: 1, dash: [6, 3] }) },
    { dataLayer: 'transportation', minzoom: 14, filter: is('path', 'pier'), symbolizer: new protomapsL.LineSymbolizer({ color: C.minor, width: 1, dash: [2, 2] }) }
  ];
  // casings first (white), then fills, low class to high so highways sit on top
  order.forEach(c => paint.push({
    dataLayer: 'transportation', minzoom: Math.max(road[c].min, 10), filter: and(is(c), notTunnel),
    symbolizer: new protomapsL.LineSymbolizer({ color: C.casing, width: (z) => road[c].width(z) + (z >= 12 ? 1.8 : 0.8) })
  }));
  order.forEach(c => paint.push({
    dataLayer: 'transportation', minzoom: road[c].min, filter: and(is(c), notTunnel),
    symbolizer: new protomapsL.LineSymbolizer({ color: road[c].color, width: road[c].width })
  }));
  // ramps (ramp=1): thinner and lighter than the main road, drawn after mains
  const rampColor = { motorway: '#C0663A', trunk: '#C0663A', primary: '#DDA05A', secondary: '#E6B879', tertiary: '#EDCB96' };
  const isRamp = (c) => (z, f) => f.props.class === c && f.props.ramp === 1;
  ['tertiary', 'secondary', 'primary', 'trunk', 'motorway'].forEach(c => paint.push({
    dataLayer: 'transportation', minzoom: 12, filter: isRamp(c),
    symbolizer: new protomapsL.LineSymbolizer({ color: C.casing, width: (z) => Math.max(1, road[c].width(z) * 0.5) + 1.2 })
  }));
  ['tertiary', 'secondary', 'primary', 'trunk', 'motorway'].forEach(c => paint.push({
    dataLayer: 'transportation', minzoom: 12, filter: isRamp(c),
    symbolizer: new protomapsL.LineSymbolizer({ color: rampColor[c], width: (z) => Math.max(1, road[c].width(z) * 0.5) })
  }));

  const txt = (o) => new protomapsL.TextSymbolizer(Object.assign({ fontFamily: FONT, fill: C.navy, stroke: '#FBF3DC', width: 3, labelProps: ['name', 'name_en', 'name:latin'] }, o));
  const labels = [
    { dataLayer: 'place', maxzoom: 9, filter: is('city'), symbolizer: txt({ fontSize: (z) => z < 6 ? 12 : 15, fontWeight: 700 }) },
    { dataLayer: 'place', minzoom: 4, maxzoom: 14, filter: (z, f) => f.props.class === 'city', symbolizer: txt({ fontSize: 16, fontWeight: 700 }) },
    { dataLayer: 'place', minzoom: 7, maxzoom: 15, filter: is('town'), symbolizer: txt({ fontSize: 13, fontWeight: 600 }) },
    { dataLayer: 'place', minzoom: 8, maxzoom: 16, filter: is('village'), symbolizer: txt({ fontSize: 12, fontWeight: 500 }) },
    { dataLayer: 'place', minzoom: 12, filter: is('suburb', 'quarter', 'neighbourhood', 'hamlet'), symbolizer: txt({ fontSize: 12, fontWeight: 500 }) },
    { dataLayer: 'water_name', minzoom: 4, symbolizer: txt({ fontSize: 13, fontWeight: 500, fontStyle: 'italic', fill: '#2F6F73' }) },
    { dataLayer: 'transportation_name', minzoom: 8, filter: (z, f) => z >= 14 || ['motorway', 'trunk'].includes(f.props.class) || (z >= 10 && f.props.class === 'primary') || (z >= 13 && f.props.class === 'secondary'),
      symbolizer: new protomapsL.LineLabelSymbolizer({ fontFamily: FONT, fontSize: 12, fontWeight: 600, fill: C.navy, stroke: '#FBF3DC', width: 3, labelProps: ['name', 'name_en', 'name:latin', 'ref'], repeatDistance: 250 }) }
  ];
  // tiles carry no names for Nile / Mediterranean / Red Sea / Mariout, so add them as static labels
  const WATER = [
    ['البحر المتوسط', 32.2, 29.0, 4, 9], ['البحر المتوسط', 31.65, 30.0, 8, 11], ['البحر الأحمر', 27.0, 34.4, 5, 10], ['البحر الأحمر', 28.0, 33.6, 8, 10],
    ['بحيرة مريوط', 31.12, 29.86, 10, 14],
    ['نهر النيل', 25.545, 32.475, 10, 10], ['نهر النيل', 24.265, 32.879, 10, 10], ['نهر النيل', 27.394, 30.905, 10, 10],
    ['بحيرة ناصر', 23.0, 32.9, 6, 10]
  ];
  function addWaterLabels(map) {
    if (!document.getElementById('wlabel-style')) { const st = document.createElement('style'); st.id = 'wlabel-style'; st.textContent = '.wlabel span{position:absolute;transform:translate(-50%,-50%);white-space:nowrap;font-size:13px;font-weight:500;font-style:italic;color:#2F6F73;text-shadow:0 0 3px #FBF3DC,0 0 3px #FBF3DC;pointer-events:none}.wlabel{background:none;border:0}'; document.head.appendChild(st); }
    const mk = WATER.map(([t, la, lo, zmin, zmax]) => ({ m: L.marker([la, lo], { interactive: false, keyboard: false, icon: L.divIcon({ className: 'wlabel', html: '<span style="font-family:' + FONT + ',sans-serif">' + t + '</span>', iconSize: [0, 0] }) }), zmin, zmax }));
    const upd = () => { const z = map.getZoom(); mk.forEach(({ m, zmin, zmax }) => { const on = z >= zmin && z <= zmax; if (on && !map.hasLayer(m)) m.addTo(map); if (!on && map.hasLayer(m)) map.removeLayer(m); }); };
    map.on('zoomend', upd); upd();
  }
  window.DizielStyle = { addWaterLabels, paintRules: paint, labelRules: labels, colors: C, font: FONT };
})();
