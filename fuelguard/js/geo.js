/* ============================================================
   Geo — توجيه حقيقي على الطرق (OSRM) + محاكاة التتبع المباشر
   - المسافات تُؤخذ من شبكة الطرق الفعلية، وليست خطاً مستقيماً.
   - إذا انقطع الإنترنت يرجع تلقائياً لتقدير (مسافة مباشرة × معامل الطريق).
   - المحاكاة تتحرك على نفس هندسة الطريق، وتولّد أحداث مراقبة.
   ============================================================ */
const Geo = (() => {
  const E = Engine, CK = 'fuelguard_routecache_v1';
  let cache = {}; try { cache = JSON.parse(localStorage.getItem(CK) || '{}'); } catch (e) { cache = {}; }
  const key = pts => pts.map(p => p.lat.toFixed(4) + ',' + p.lng.toFixed(4)).join('|');
  function persist() {
    const ks = Object.keys(cache); if (ks.length > 24) ks.sort((a, b) => cache[a].t - cache[b].t).slice(0, ks.length - 24).forEach(k => delete cache[k]);
    try { localStorage.setItem(CK, JSON.stringify(cache)); } catch (e) { cache = {}; }
  }
  const fallback = (pts, st) => {
    const legs = pts.slice(1).map((p, i) => E.haversine(pts[i], p) * st.roadFactor);
    return { km: legs.reduce((a, b) => a + b, 0), minutes: 0, geometry: pts.map(p => [p.lat, p.lng]), legs, approx: true };
  };
  /* مسار فعلي يمر بالنقاط بالترتيب: [{lat,lng},…] → {km, geometry, legs, approx} */
  async function route(points, st) {
    if (points.length < 2) return fallback(points.length ? [points[0], points[0]] : [{ lat: 0, lng: 0 }, { lat: 0, lng: 0 }], st);
    const k = key(points); if (cache[k]) return cache[k].v;
    try {
      const ctrl = new AbortController(), to = setTimeout(() => ctrl.abort(), 7000);
      const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${points.map(p => p.lng + ',' + p.lat).join(';')}?overview=simplified&geometries=geojson`, { signal: ctrl.signal });
      clearTimeout(to); const j = await r.json(); if (j.code !== 'Ok' || !j.routes[0]) throw new Error(j.code);
      const rt = j.routes[0], v = { km: rt.distance / 1000, minutes: rt.duration / 60, geometry: rt.geometry.coordinates.map(c => [+c[1].toFixed(5), +c[0].toFixed(5)]), legs: rt.legs.map(l => l.distance / 1000), approx: false };
      cache[k] = { v, t: Date.now() }; persist(); return v;
    } catch (e) { return fallback(points, st); }
  }
  const nearestStation = (lat, lng, st) => {
    let best = null; (st.stations || []).forEach(s => { const d = E.haversine({ lat, lng }, s) * 1000; if (!best || d < best.distM) best = { station: s, distM: d }; });
    return best;
  };
  /* أين المركبة الآن؟ محاكاة أو GPS الجهاز حسب الإعدادات */
  async function where(vehicleId, st) {
    if (st.gpsSource === 'device' && navigator.geolocation) {
      try { const p = await new Promise((res, rej) => navigator.geolocation.getCurrentPosition(res, rej, { enableHighAccuracy: true, timeout: 5000 })); return { lat: p.coords.latitude, lng: p.coords.longitude, source: 'device' }; } catch (e) { /* يرجع للمحاكاة */ }
    }
    const p = Sim.position(vehicleId); return { lat: p.lat, lng: p.lng, source: 'sim' };
  }
  return { route, nearestStation, where, fallback };
})();

const Sim = (() => {
  const E = Engine, SCALE = 25;      // كل ثانية حقيقية = 25 ثانية محاكاة
  const S = {}, listeners = [], cooldown = {};
  let timer = null;
  const st = () => Store.db.settings;
  const lerp = (a, b, t) => a + (b - a) * t;

  function cumulative(geom) { const c = [0]; for (let i = 1; i < geom.length; i++) c.push(c[i - 1] + E.haversine({ lat: geom[i - 1][0], lng: geom[i - 1][1] }, { lat: geom[i][0], lng: geom[i][1] })); return c; }
  function at(s, f) {
    const g = s.geom, c = s.cum, tot = c[c.length - 1] || 1e-9, d = Math.min(Math.max(f, 0), 1) * tot; let i = 1;
    while (i < c.length - 1 && c[i] < d) i++;
    const seg = c[i] - c[i - 1] || 1e-9, t = (d - c[i - 1]) / seg;
    return { lat: lerp(g[i - 1][0], g[i][0], t), lng: lerp(g[i - 1][1], g[i][1], t), hd: Math.atan2(g[i][1] - g[i - 1][1], g[i][0] - g[i - 1][0]) };
  }
  function distToPath(s, p) {   // أقرب مسافة (كم) من نقطة إلى المسار المخطط (تقريب بالرؤوس + نقاط وسطية)
    let best = Infinity; for (let i = 0; i < s.geom.length; i++) { const d = E.haversine(p, { lat: s.geom[i][0], lng: s.geom[i][1] }); if (d < best) best = d; if (i && best > 0.05) { const m = { lat: (s.geom[i][0] + s.geom[i - 1][0]) / 2, lng: (s.geom[i][1] + s.geom[i - 1][1]) / 2 }; best = Math.min(best, E.haversine(p, m)); } }
    return best;
  }
  function emit(s, ev) {
    const k = s.vehicleId + ev.type, now = Date.now(); if (cooldown[k] && now - cooldown[k] < 150000) return; cooldown[k] = now;
    const e = { id: Store.uid('e'), vehicleId: s.vehicleId, driverId: s.driverId, severity: ev.severity || 'medium', date: new Date().toISOString(), live: true, ...ev };
    Store.db.events.unshift(e); Store.save(); listeners.forEach(f => { try { f(e); } catch (x) { /* ignore */ } });
  }
  const onEvent = f => { listeners.push(f); return () => listeners.splice(listeners.indexOf(f), 1); };

  function build(trip) {
    const db = Store.db, depot = st().depot, v = db.vehicles.find(x => x.id === trip.vehicleId); if (!v) return;
    const pts = [depot, ...trip.stops, depot], fb = Geo.fallback(pts, st());
    const s = { vehicleId: v.id, driverId: v.driverId, tripId: trip.id, geom: fb.geometry, cum: cumulative(fb.geometry), legs: fb.legs, approx: true, f: 0, speed: 0, status: 'moving', dwell: 0, trail: [], stopFrac: [], visited: new Set(), parkedAt: 0, scripted: {}, off: 0, hidx: v.id.length ? parseInt(v.id.slice(1), 10) || 0 : 0 };
    const setFracs = () => { const tot = s.legs.reduce((a, b) => a + b, 0) || 1; let acc = 0; s.stopFrac = trip.stops.map((_, i) => { acc += s.legs[i] || 0; return acc / tot; }); };
    setFracs();
    const done = trip.stops.filter(x => x.done).length; s.f = done ? s.stopFrac[done - 1] : 0; trip.stops.forEach((x, i) => { if (x.done) s.visited.add(i); });
    const p0 = at(s, s.f); s.lat = p0.lat; s.lng = p0.lng; s.trail.push([p0.lat, p0.lng]);
    S[v.id] = s;
    Geo.route(pts, st()).then(r => { const cur = S[v.id]; if (!cur || cur.tripId !== trip.id) return; cur.geom = r.geometry; cur.cum = cumulative(r.geometry); cur.legs = r.legs; cur.approx = r.approx; const tot = r.legs.reduce((a, b) => a + b, 0) || 1; let acc = 0; cur.stopFrac = trip.stops.map((_, i) => { acc += r.legs[i] || 0; return acc / tot; }); cur.km = r.km; });
    return s;
  }
  /* مزامنة المحاكاة مع رحلات اليوم النشطة (تُستدعى بعد كل رسم صفحة) */
  function sync() {
    const db = Store.db, today = E.dayKey(new Date()), act = db.trips.filter(t => t.date === today && t.status === 'active' && t.stops.length);
    Object.keys(S).forEach(id => { if (!act.some(t => t.vehicleId === id && t.id === S[id].tripId)) delete S[id]; });
    act.forEach(t => { if (!S[t.vehicleId]) build(t); });
  }
  function tick() {
    const db = Store.db, cfg = st(), mon = cfg.monitor, lvl = E.trafficAt(new Date(), cfg), dtS = SCALE, vFree = cfg.freeSpeed || 38;
    Object.values(S).forEach(s => {
      const trip = db.trips.find(t => t.id === s.tripId); if (!trip) return;
      const total = s.cum[s.cum.length - 1] || 1e-9, vid = s.hidx;
      if (s.status === 'parked') { s.speed = 0; if (Date.now() - s.parkedAt > 25000) { s.f = 0; s.status = 'moving'; s.visited.clear(); s.scripted = {}; } return; }
      if (s.status === 'dwell' || s.status === 'stopped') {
        s.dwell -= dtS; s.speed = 0;
        if (s.status === 'stopped') { s.stoppedFor = (s.stoppedFor || 0) + dtS; if (s.stoppedFor >= mon.stopMinutes * 60) emit(s, { type: 'unauthorized_stop', severity: 'medium', lat: s.lat, lng: s.lng, minutes: Math.round(s.stoppedFor / 60), text: `توقف ${Math.round(s.stoppedFor / 60)} دقيقة خارج أي زبون أو محطة معتمدة` }); }
        if (s.dwell <= 0) { s.status = 'moving'; s.stoppedFor = 0; }
        return;
      }
      // السرعة: انسيابية × أثر الازدحام الحالي، مع سيناريوهات المخالفات التجريبية
      let sp = vFree * (1 - 0.68 * lvl) * (0.9 + Math.random() * 0.25);
      if (vid === 2 && s.f > 0.08 && s.f < 0.9 && !s.scripted.speed && Math.random() < 0.05) { s.scripted.speed = 6; }
      if (s.scripted.speed > 0) { sp = 86 + Math.random() * 9; s.scripted.speed--; if (sp > mon.speedLimit) emit(s, { type: 'speeding', severity: 'medium', lat: s.lat, lng: s.lng, speed: Math.round(sp), text: `سرعة ${Math.round(sp)} كم/س (الحد ${mon.speedLimit})` }); }
      if (vid === 1 && !s.scripted.stop && s.f > 0.3 && s.f < 0.5 && Math.random() < 0.08) { s.scripted.stop = true; s.status = 'stopped'; s.dwell = (mon.stopMinutes + 6) * 60; s.stoppedFor = 0; s.speed = 0; return; }
      s.speed = Math.round(sp);
      const prevF = s.f; s.f = Math.min(1, s.f + (sp * dtS / 3600) / total);
      // الوصول لنقاط التوزيع: توقف قصير
      const ni = s.stopFrac.findIndex((fr, i) => !s.visited.has(i) && prevF < fr && s.f >= fr - 1e-9);
      if (ni >= 0) { s.visited.add(ni); s.status = 'dwell'; s.dwell = 240; s.f = s.stopFrac[ni]; }
      const p = at(s, s.f);
      // انحراف تجريبي عن المسار لمركبة محددة
      if (vid === 5 && s.f > 0.45 && s.f < 0.6) { s.off = Math.min(1, s.off + 0.25); } else s.off = Math.max(0, s.off - 0.25);
      const dl = s.off * 0.022 * Math.cos(p.hd + 1.57), dg = s.off * 0.022 * Math.sin(p.hd + 1.57);
      s.lat = p.lat + dl; s.lng = p.lng + dg;
      if (s.off > 0.9) { const dk = distToPath(s, { lat: s.lat, lng: s.lng }); if (dk > mon.deviationKm) emit(s, { type: 'deviation', severity: 'medium', lat: s.lat, lng: s.lng, km: +dk.toFixed(1), text: `المركبة تبعد ${dk.toFixed(1)} كم عن المسار المعتمد` }); }
      s.hd = p.hd; s.trail.push([s.lat, s.lng]); if (s.trail.length > 700) s.trail.shift();
      if (s.f >= 1) { s.status = 'parked'; s.parkedAt = Date.now(); s.speed = 0; }
    });
  }
  function start() { if (timer) return; sync(); timer = setInterval(tick, 1000); }
  function position(vehicleId) {
    const s = S[vehicleId]; if (s) return { lat: s.lat, lng: s.lng, speed: s.speed, status: s.status };
    const d = st().depot, i = parseInt(String(vehicleId).slice(1), 10) || 0; return { lat: d.lat + ((i % 3) - 1) * 0.0007, lng: d.lng + (Math.floor(i / 3) - .5) * 0.0009, speed: 0, status: 'depot' };
  }
  return { start, sync, position, onEvent, state: id => S[id], all: () => S, SCALE };
})();
