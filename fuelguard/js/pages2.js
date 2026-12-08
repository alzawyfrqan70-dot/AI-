/* الصفحات (2): الخطة اليومية، خطوط السير، التتبع GPS — خرائط حقيقية ومراقبة المندوبين */
const Maps = {
  ok: () => typeof L !== 'undefined',
  make(el, center = [33.31, 44.40], zoom = 11, { hot = true } = {}) {
    if (!Maps.ok()) { el.innerHTML = `<div class="map-fallback"><div>${icon('map', 40)}<p>تعذّر تحميل مكتبة الخرائط</p></div></div>`; return null; }
    const map = L.map(el, { zoomControl: true, attributionControl: true }).setView(center, zoom);
    const base = {
      'خريطة الشوارع': L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', { maxZoom: 19, subdomains: 'abcd', attribution: '© OpenStreetMap · © CARTO' }),
      'OpenStreetMap': L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }),
      'قمر صناعي': L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Tiles © Esri' })
    };
    base['خريطة الشوارع'].addTo(map);
    const overlays = {};
    if (hot) {
      const g = L.layerGroup(); Engine.HOTSPOTS.forEach(h => L.circle([h.lat, h.lng], { radius: h.r * 1000, color: '#d4675a', weight: 1, fillColor: '#d4675a', fillOpacity: .1 }).bindTooltip(`🚦 ${h.n} — منطقة ازدحام`).addTo(g));
      overlays['🚦 مناطق ازدحام بغداد'] = g; g.addTo(map);
    }
    map.fg = overlays; map.ctrl = L.control.layers(base, overlays, { position: 'topleft', collapsed: true }).addTo(map);
    setTimeout(() => map.invalidateSize(), 250);
    return map;
  },
  stopIcon: (n, cls = '') => L.divIcon({ className: '', html: `<div class="stop-pin ${cls}">${n}</div>`, iconSize: [26, 26], iconAnchor: [13, 13] }),
  vehIcon: (label, color, alarm) => L.divIcon({ className: '', html: `<div class="veh-pin ${alarm ? 'alarm' : ''}" style="background:${color}"><span>${label}</span></div>`, iconSize: [34, 34], iconAnchor: [17, 34] }),
  evtIcon: (type, sev) => L.divIcon({ className: '', html: `<div class="evt-pin ${sev}">${icon((Engine.EVT[type] || { ic: 'alert' }).ic, 14)}</div>`, iconSize: [26, 26], iconAnchor: [13, 13] }),
  drawRoute(map, depot, stops, { geometry, editable = false, onDrag, light = false, fit = true } = {}) {
    const layers = [], pts = [[depot.lat, depot.lng], ...stops.map(s => [s.lat, s.lng]), [depot.lat, depot.lng]], line = geometry && geometry.length > 2 ? geometry : pts;
    layers.push(L.polyline(line, { color: '#3d8f86', weight: light ? 3 : 5, opacity: light ? .4 : .9, dashArray: geometry ? null : '8 8' }).addTo(map));
    if (light) return layers;
    layers.push(L.marker([depot.lat, depot.lng], { icon: Maps.stopIcon('★', 'depot') }).bindPopup(`<b>${esc(depot.name)}</b>`).addTo(map));
    stops.forEach((s, i) => {
      const mk = L.marker([s.lat, s.lng], { icon: Maps.stopIcon(i + 1, s.done ? 'done' : ''), draggable: editable }).bindPopup(`<b>${i + 1}. ${esc(s.name)}</b>${s.done ? `<br>✔ تم التسليم${s.verified === false ? ' (غير موثق بالموقع)' : s.distM != null ? ` · ${s.distM} م عن الزبون` : ''}` : ''}`).addTo(map);
      if (editable) mk.on('dragend', e => { const p = e.target.getLatLng(); onDrag && onDrag(i, p.lat, p.lng); });
      layers.push(mk);
    });
    if (fit) try { map.fitBounds(L.latLngBounds(line), { padding: [40, 40] }); } catch (e) { /* ignore */ }
    return layers;
  }
};
const KM_SRC = { road: ['مسافة الطرق الفعلية', 'b-ok'], estimate: ['تقدير تقريبي', 'b-warn'], gps: ['تتبع GPS', 'b-ok'] };

async function tripMap(t) {
  const st = Store.db.settings, m = UI.modal({ title: `${esc(t.routeName)} — ${esc(vById(t.vehicleId)?.plate || '')}`, size: 'lg', body: `<div class="map" id="tmap"></div><p style="color:var(--muted);font-size:12.5px;margin-top:10px" id="tinfo">جاري تحميل المسار على الطرق…</p>` });
  setTimeout(async () => {
    const map = Maps.make($('#tmap', m.el)); if (!map) return;
    const pts = [st.depot, ...t.stops], res = await Geo.route(pts.concat([st.depot]), st);
    Maps.drawRoute(map, st.depot, t.stops, { geometry: res.geometry });
    $('#tinfo', m.el).innerHTML = `المسار على شبكة الطرق: <b>${num(res.km, 1)} كم</b> ${res.approx ? '(تقدير — لا يوجد اتصال بخدمة التوجيه)' : ''} · الدبوس الأخضر = تم التسليم.`;
  }, 80);
}

/* ================= الخطة اليومية ================= */
Pages.trips = () => {
  const db = App.scope(), st = db.settings, today = dayKey(new Date()), date = App.tripDate || today;
  const list = db.trips.filter(t => t.date === date).sort((a, b) => ({ active: 0, planned: 1, done: 2 }[a.status] - { active: 0, planned: 1, done: 2 }[b.status]));
  const km = sum(list, t => t.actualKm), pk = sum(list.filter(t => t.status === 'done'), t => t.plannedKm), doneKm = sum(list.filter(t => t.status === 'done'), t => t.actualKm);
  const waste = Math.max(0, doneKm - pk), allow = sum(list, t => t.allowance), spent = sum(list, t => t.actualL * t.price), cpk = km ? spent / km : 0;
  const card = t => {
    const v = vById(t.vehicleId) || {}, done = t.stops.filter(s => s.done).length, total = t.stops.length || t.stopCount, pct = t.status === 'done' ? 100 : t.stops.length ? done / t.stops.length * 100 : 0;
    const dev = t.plannedKm && t.status === 'done' ? (t.actualKm / t.plannedKm - 1) * 100 : 0, cost = t.actualL * t.price, lvl = E.trafficLevelOf(t.traffic), src = KM_SRC[t.kmSource] || KM_SRC.estimate;
    const unv = t.stops.filter(s => s.done && s.verified === false).length, pos = Sim.position(t.vehicleId);
    const stB = { active: UI.badge('جارية', 'b-info', 'play'), planned: UI.badge('مخططة', 'b-warn', 'clock'), done: UI.badge('منتهية', 'b-ok', 'check') }[t.status];
    return `<div class="card" data-id="${t.id}"><div class="card-h"><div class="ic g-blue" style="margin:0;width:42px;height:42px">${icon('truck', 22)}</div>
      <div><h3>${esc(t.routeName)}</h3><div class="sub">${esc(v.plate || '—')} · ${esc(uName(t.driverId))}</div></div><div class="right">${t.fridgeOn ? UI.badge('براد', 'b-info', 'snow') : ''}${stB}</div></div>
      <div class="pill-row" style="margin-bottom:12px">${UI.badge('ازدحام: ' + E.trafficLabel(lvl), E.trafficColor(lvl), 'activity')}${t.congKm ? UI.badge(`${t.congKm} كم بمناطق مزدحمة`, 'b-mute', 'pin') : ''}${UI.badge(src[0], src[1])}${unv ? UI.badge(`${unv} تسليم غير موثق`, 'b-danger', 'alert') : ''}</div>
      <div class="meter"><span>تقدم التوزيع</span><span>${t.status === 'done' ? `${total} / ${total}` : `${done} / ${total}`} نقطة</span></div><div class="bar" style="margin-bottom:14px"><i style="width:${pct}%"></i></div>
      <div class="grid2" style="margin-bottom:12px"><div class="tag">المخطط (طرق): ${num(t.plannedKm)} كم</div><div class="tag" style="${dev > 10 ? 'background:rgba(212,103,90,.14);color:var(--danger)' : ''}">الفعلي (GPS): ${num(t.actualKm)} كم ${t.status === 'done' && t.plannedKm ? `<span dir="ltr">(${dev >= 0 ? '+' : ''}${num(dev)}%)</span>` : ''}</div><div class="tag">المخصص: ${money(t.allowance)}</div><div class="tag">المصروف: ${t.actualL ? money(cost) : '—'}</div></div>
      ${t.stops.length ? `<div style="max-height:${t.status === 'active' ? 280 : 130}px;overflow:auto;margin-bottom:12px">${t.stops.map((s, i) => { const d = E.haversine(pos, s) * 1000, near = d <= st.monitor.geofenceM;
        return `<div class="stop-item ${s.done ? 'done' : ''}"><div class="num">${i + 1}</div><div class="nm">${esc(s.name)}${s.done && s.verified === false ? ' <span class="badge b-danger" style="padding:1px 8px">غير موثق</span>' : s.done && s.distM != null ? ` <small style="color:var(--muted)">✓ ${s.distM} م</small>` : ''}</div>${t.status === 'active' && !s.done ? `<span class="badge ${near ? 'b-ok' : 'b-mute'}" title="بُعد المركبة عن الزبون">${near ? 'قريب' : num(d / 1000, 1) + ' كم'}</span><button class="btn btn-sm btn-primary" data-stop="${i}">${icon('check', 14)} تم التسليم</button>` : s.done ? `<small style="color:var(--muted)">${s.doneAt ? new Date(s.doneAt).toLocaleTimeString('ar-IQ', { hour: '2-digit', minute: '2-digit' }) : ''}</small>` : ''}</div>`; }).join('')}</div>` : ''}
      <div style="display:flex;gap:8px;flex-wrap:wrap">${t.status === 'planned' ? `<button class="btn btn-sm btn-primary" data-act="start">${icon('play', 14)} بدء الرحلة</button>` : ''}${t.status === 'active' ? `<button class="btn btn-sm btn-accent" data-act="finish">${icon('check', 14)} إنهاء وتسوية</button>` : ''}${t.stops.length ? `<button class="btn btn-sm" data-act="map">${icon('map', 14)} الخريطة</button>` : ''}${App.isStaff() && t.status !== 'done' ? `<button class="btn btn-sm btn-danger" data-act="del">${icon('trash', 14)}</button>` : ''}</div></div>`;
  };
  const html = `<div class="stack"><div class="toolbar"><div style="display:flex;gap:8px;align-items:center"><span style="color:var(--muted);font-weight:700">${icon('calendar', 18)} التاريخ</span><input type="date" id="tdate" value="${date}"></div><button class="btn btn-sm" id="ttoday">اليوم</button><span class="grow"></span><button class="btn btn-primary" id="addT">${icon('plus', 18)} تعيين رحلة</button></div>
    <div class="kpis">${UI.kpi({ ic: 'truck', grad: 'g-blue', label: 'عدد الرحلات', value: list.length, unit: `(${list.filter(t => t.status === 'done').length} منتهية)` })}${UI.kpi({ ic: 'route', grad: 'g-violet', label: 'المسافة (فعلي / مخطط)', value: num(km), unit: `كم / ${num(sum(list, t => t.plannedKm))}` })}${UI.kpi({ ic: 'nav', grad: waste > 0 ? 'g-rose' : 'g-green', label: 'هدر المسافة (منتهية)', value: num(waste), unit: 'كم', trend: waste ? `≈ ${money(waste * cpk)} وقود ضائع` : 'ملتزمين بالخطة', dir: waste ? 'up' : 'down' })}${UI.kpi({ ic: 'wallet', grad: 'g-teal', label: 'المخصصات / المصروف', value: num(allow / 1000), unit: `/ ${num(spent / 1000)} ألف د.ع` })}</div>
    <div class="row r-1-1">${list.map(card).join('') || `<div class="card" style="grid-column:1/-1">${UI.empty('لا توجد رحلات بهذا التاريخ')}</div>`}</div></div>`;

  /* تسليم نقطة: يتحقق النظام من موقع المركبة (GPS) بدل ثقة السائق */
  const completeStop = async (t, i) => {
    const s = t.stops[i], v = vById(t.vehicleId), p = await Geo.where(t.vehicleId, st), dM = Math.round(E.haversine(p, s) * 1000), ok = dM <= st.monitor.geofenceM;
    const fin = (verified, reason) => {
      const prev = t.stops.slice(0, i).reverse().find(x => x.done) || st.depot;
      s.done = true; s.doneAt = new Date().toISOString(); s.verified = verified; s.distM = dM; if (reason) s.reason = reason;
      t.actualKm = Math.round(t.actualKm + E.haversine(prev, s) * st.roadFactor * 1.04);
      t.actualL = +E.expectedFuel(v, { km: t.actualKm, loadKg: t.loadKg, fridgeOn: t.fridgeOn, stops: t.stops.filter(x => x.done).length, trafficLevel: E.trafficLevelOf(t.traffic) }, st).total.toFixed(1);
      if (!verified) Store.db.events.unshift({ id: Store.uid('e'), vehicleId: t.vehicleId, driverId: t.driverId, type: 'delivery_unverified', severity: 'medium', date: new Date().toISOString(), lat: +p.lat.toFixed(5), lng: +p.lng.toFixed(5), text: `تسجيل تسليم «${s.name}» والمركبة تبعد ${dM} م عن الزبون (${reason || 'بدون سبب'})` });
      Store.save(); UI.toast(verified ? `✔ تم تسليم «${s.name}» — موثّق بالموقع (${dM} م)` : `⚠ تسليم غير موثق بالموقع — سُجّلت مخالفة`, verified ? '' : 'warn'); App.render();
    };
    if (ok) return fin(true);
    UI.form({ title: 'المركبة بعيدة عن موقع الزبون', submit: 'تسجيل التسليم كغير موثق', intro: `<div class="alert high"><div class="ai g-rose">${icon('alert', 18)}</div><div><b>موقع المركبة (${p.source === 'device' ? 'GPS الجهاز' : 'GPS المركبة'}) يبعد ${num(dM)} م عن «${esc(s.name)}»</b><span>الحد المسموح ${st.monitor.geofenceM} م. سيُسجَّل التسليم كمخالفة تظهر للمدير.</span></div></div>`,
      fields: [{ name: 'reason', label: 'سبب التسليم خارج الموقع', type: 'select', value: 'طلب الزبون الاستلام بمكان آخر', options: ['طلب الزبون الاستلام بمكان آخر', 'المدخل مغلق أو ممنوع دخول الشاحنات', 'عطل أو ضعف بإشارة GPS', 'أخرى'].map(x => ({ v: x, t: x })), span: 2 }],
      onSubmit: f => { fin(false, f.reason); } });
  };
  /* إنهاء الرحلة: المسافة والوقود يحسبهما النظام (GPS + نموذج الاستهلاك) لا المندوب */
  const finishTrip = t => {
    const v = vById(t.vehicleId), left = t.stops.filter(s => !s.done), last = t.stops.slice().reverse().find(s => s.done) || st.depot;
    const ret = left.length ? 0 : E.haversine(last, st.depot) * st.roadFactor * 1.04, km = Math.round(t.actualKm + ret);
    const L = +E.expectedFuel(v, { km, loadKg: t.loadKg, fridgeOn: t.fridgeOn, stops: t.stops.filter(s => s.done).length, trafficLevel: E.trafficLevelOf(t.traffic) }, st).total.toFixed(1), cost = L * t.price, diff = t.allowance - cost, unv = t.stops.filter(s => s.done && s.verified === false).length;
    UI.form({ title: 'إنهاء الرحلة وتسوية المخصص', submit: 'إنهاء وتسوية',
      intro: `<div class="alert"><div class="ai g-teal">${icon('lock', 18)}</div><div><b>المسافة والوقود محسوبان من النظام</b><span>لا يمكن للمندوب إدخال مسافة أو سعر. المسافة من تتبع GPS، والوقود من نموذج الاستهلاك بسعر ${num(t.price)} د.ع/لتر.</span></div></div>
        <dl class="kv" style="margin:6px 0 14px"><dt>المسافة المتتبعة (GPS)</dt><dd>${num(km)} كم (المخطط ${num(t.plannedKm)})</dd><dt>الوقود المقدّر</dt><dd>${num(L, 1)} لتر</dd><dt>الكلفة الفعلية</dt><dd>${money(cost)}</dd><dt>المخصص المصروف</dt><dd>${money(t.allowance)}</dd><dt>${diff >= 0 ? 'المتبقي للإرجاع' : 'تجاوز المخصص'}</dt><dd style="color:${diff >= 0 ? 'var(--ok)' : 'var(--danger)'}">${money(Math.abs(diff))}</dd><dt>تسليمات غير موثقة</dt><dd>${unv}</dd></dl>
        ${left.length ? `<div class="alert high"><div class="ai g-rose">${icon('alert', 18)}</div><div><b>${left.length} نقاط لم تُسلَّم</b><span>${left.map(s => esc(s.name)).join('، ')} — اكتب السبب.</span></div></div>` : ''}`,
      fields: [{ name: 'note', label: left.length ? 'سبب عدم إكمال النقاط (مطلوب)' : 'ملاحظات (اختياري)', type: 'textarea', span: 2 }],
      onSubmit: f => { if (left.length && !f.note.trim()) return 'اكتب سبب عدم إكمال النقاط';
        t.actualKm = km; t.actualL = L; t.status = 'done'; t.kmSource = 'gps'; t.note = f.note.trim(); t.expectedL = L; v.odometer += km; v.fuelLevel = Math.max(v.tankCap * 0.1, v.fuelLevel - L); t.stops.forEach(s => { if (!s.done) s.skipped = true; });
        Store.save(); Sim.sync(); UI.toast(diff >= 0 ? `تمت التسوية — المتبقي للإرجاع ${money(diff)} ✓` : `تمت التسوية — تجاوز المخصص بمقدار ${money(-diff)}`, diff >= 0 ? '' : 'warn'); App.render(); } });
  };
  const mount = () => {
    $('#tdate').onchange = e => { App.tripDate = e.target.value; App.render(); }; $('#ttoday').onclick = () => { App.tripDate = null; App.render(); };
    $('#addT').onclick = () => addTrip();
    $$('.card[data-id]').forEach(c => c.addEventListener('click', e => {
      const t = Store.db.trips.find(x => x.id === c.dataset.id), b = e.target.closest('[data-act],[data-stop]'); if (!b) return;
      if (b.dataset.stop != null) return completeStop(t, +b.dataset.stop);
      const a = b.dataset.act;
      if (a === 'map') tripMap(t);
      if (a === 'start') { t.status = 'active'; Store.save(); Sim.sync(); UI.toast('بدأت الرحلة — التتبع والمراقبة فعّالان 🚚'); App.render(); }
      if (a === 'del') UI.confirm('حذف هذه الرحلة؟', 'حذف').then(ok => { if (ok) { Store.db.trips = Store.db.trips.filter(x => x.id !== t.id); Store.save(); Sim.sync(); App.render(); } });
      if (a === 'finish') finishTrip(t);
    }));
  };
  return { title: 'الخطة اليومية للتوزيع', html, mount };
};
function addTrip() {
  const db = Store.db, st = db.settings, vs = App.scope().vehicles;
  if (!db.routes.length) return UI.toast('أنشئ خط سير أولاً من صفحة خطوط السير', 'warn');
  UI.form({ title: 'تعيين رحلة جديدة', size: 'lg', submit: 'إنشاء الرحلة وصرف المخصص',
    fields: [{ name: 'routeId', label: 'خط السير', type: 'select', value: db.routes[0].id, options: db.routes.map(r => ({ v: r.id, t: `${r.name} (${r.stops.length} نقاط)` })) },
      { name: 'vehicleId', label: 'المركبة', type: 'select', value: vs[0]?.id, options: vs.map(v => ({ v: v.id, t: `${v.plate} — ${v.brand} ${v.model}` })) },
      { name: 'date', label: 'التاريخ', type: 'date', value: dayKey(new Date()) }, { name: 'time', label: 'وقت الانطلاق', type: 'time', value: '07:30' },
      { name: 'loadKg', label: 'وزن الحمولة (كغم)', type: 'number', value: 500, min: 0 },
      { name: 'fridgeOn', label: '❄️ تشغيل البراد (مواد مبردة)', type: 'checkbox', value: false }],
    onInput: (n, api) => {
      const v = vById(api.get('vehicleId')), r = db.routes.find(x => x.id === api.get('routeId')); if (!v || !r) return;
      if (n === 'vehicleId') { api.set('loadKg', Math.round(v.maxLoadKg * 0.6 / 50) * 50); if (!v.hasFridge) api.set('fridgeOn', false); }
      const stops = orderedStops(r, st), km = Math.round(E.tourKm(st.depot, stops, st)), dep = new Date(`${api.get('date') || dayKey(new Date())}T${api.get('time') || '07:30'}`), cong = E.congestion(st.depot, stops, st);
      const pl = E.planTrip(v, { km, stops: stops.length, loadKg: +api.get('loadKg') || 0, fridgeOn: v.hasFridge && api.get('fridgeOn'), depart: dep, congShare: cong.share }, st);
      api.hint(`<div class="alert"><div class="ai g-teal">${icon('calc', 18)}</div><div><b>≈ ${num(km)} كم · ${num(pl.ex.total, 1)} لتر · مخصص ${money(pl.allowance)}</b><span>ازدحام ${E.trafficLabel(pl.level)} (${num(pl.level * 100)}%) · ${num(cong.km)} كم بمناطق مزدحمة · المسافة النهائية تُحسب من الطرق الفعلية عند الإنشاء · السائق: ${esc(uName(v.driverId))}</span></div></div>`);
    },
    onSubmit: async f => {
      const v = vById(f.vehicleId), r = db.routes.find(x => x.id === f.routeId); if (!v || !r) return 'اختر المركبة والخط';
      if (v.status !== 'active') return 'هذه المركبة بالصيانة حالياً'; if (!r.stops.length) return 'الخط بدون نقاط';
      const stops = orderedStops(r, st), res = await Geo.route([st.depot, ...stops, st.depot], st), dep = new Date(`${f.date}T${f.time || '07:30'}`);
      db.trips.push(makeTrip({ v, route: r, stops, date: f.date, km: res.km, approx: res.approx, depart: dep, loadKg: f.loadKg || 0, fridgeOn: f.fridgeOn }));
      Store.save(); UI.toast(`تم إنشاء الرحلة — ${num(res.km)} كم على الطرق ${res.approx ? '(تقدير)' : ''} ✓`); App.tripDate = f.date; App.render(); } });
}

/* ================= خطوط السير ================= */
Pages.routes = () => {
  const db = Store.db, st = db.settings;
  if (!App.selRoute || !db.routes.find(r => r.id === App.selRoute)) App.selRoute = db.routes[0]?.id;
  const html = `<div class="row" style="grid-template-columns:300px minmax(0,1fr)"><div class="stack"><button class="btn btn-primary btn-block" id="newR">${icon('plus', 18)} خط سير جديد</button><div id="rlist" class="stack" style="gap:10px"></div></div><div id="rdetail"></div></div>`;
  const mount = () => {
    let map = null, layers = [], addMode = false, route = null, info = null, tok = 0;
    const kmCache = {};
    const est = r => E.tourKm(st.depot, r.stops, st);
    const fuelFor = (r, km) => { const v = vById(r.vehicleId) || db.vehicles[0]; return v ? E.expectedFuel(v, { km, loadKg: v.maxLoadKg * 0.6, fridgeOn: false, stops: r.stops.length, trafficLevel: .45 }, st).total : 0; };
    const drawList = () => { $('#rlist').innerHTML = db.routes.map(r => `<div class="veh-item ${r.id === App.selRoute ? 'sel' : ''}" data-r="${r.id}"><b>${esc(r.name)}</b><div style="color:var(--muted);font-size:12.5px;margin-top:3px">${r.stops.length} نقاط · ${num(kmCache[r.id] ?? est(r))} كم${r.vehicleId ? ' · ' + esc(vById(r.vehicleId)?.plate || '') : ''}</div></div>`).join('') || UI.empty('لا توجد خطوط'); };
    const draw = () => {
      route = db.routes.find(r => r.id === App.selRoute); drawList(); const box = $('#rdetail'); info = null;
      if (!route) { box.innerHTML = UI.card('خط السير', UI.empty('أنشئ خط سير جديد')); return; }
      const km0 = kmCache[route.id] ?? est(route), cg = E.congestion(st.depot, route.stops, st);
      box.innerHTML = `<div class="stack"><div class="kpis" style="grid-template-columns:repeat(4,1fr)">${UI.kpi({ ic: 'pin', grad: 'g-teal', label: 'نقاط التوزيع', value: route.stops.length })}${UI.kpi({ ic: 'route', grad: 'g-violet', label: 'طول الخط على الطرق', value: `<span id="kmv">${num(km0)}</span>`, unit: 'كم', trend: '<span id="kmsrc">جاري الحساب…</span>' })}${UI.kpi({ ic: 'fuel', grad: 'g-amber', label: 'وقود تقديري', value: `<span id="flv">${num(fuelFor(route, km0), 1)}</span>`, unit: 'لتر' })}${UI.kpi({ ic: 'activity', grad: 'g-rose', label: 'مناطق ازدحام بالمسار', value: num(cg.km), unit: 'كم', trend: cg.names.length ? esc(cg.names.slice(0, 2).join('، ')) : 'لا يمر بمناطق مزدحمة' })}</div>
        ${UI.card(esc(route.name), `<div class="toolbar"><button class="btn btn-accent" id="opt">${icon('zap', 17)} تحسين المسار</button><button class="btn" id="addS">${icon('pin', 17)} <span id="addSt">إضافة نقطة بالنقر على الخريطة</span></button><select id="rveh" style="min-width:200px"><option value="">— المركبة المعتادة —</option>${db.vehicles.map(v => `<option value="${v.id}" ${v.id === route.vehicleId ? 'selected' : ''}>${esc(v.plate)}</option>`).join('')}</select><span class="grow"></span><button class="btn" id="renR">${icon('edit', 16)} تسمية</button><button class="btn btn-danger" id="delR">${icon('trash', 16)}</button></div><div class="map" id="rmap"></div><div style="color:var(--muted);font-size:12.5px;margin:8px 0">الخط الأخضر يتبع شبكة الطرق الفعلية. اسحب الدبابيس لتعديل المواقع. الدوائر الحمراء = مناطق الازدحام بالتفصيل. غيّر الطبقة (شوارع/قمر صناعي) من أيقونة الطبقات.</div>
          <div id="slist"></div>`, { ic: 'route' })}</div>`;
      map = Maps.make($('#rmap'), [st.depot.lat, st.depot.lng], 11); renderMap(); renderStops(); loadInfo();
      $('#opt').onclick = optimize; $('#rveh').onchange = e => { route.vehicleId = e.target.value; Store.save(); draw(); };
      $('#addS').onclick = () => { addMode = !addMode; $('#addSt').textContent = addMode ? 'انقر على الخريطة الآن… (اضغط للإلغاء)' : 'إضافة نقطة بالنقر على الخريطة'; $('#rmap').style.cursor = addMode ? 'crosshair' : ''; };
      $('#renR').onclick = () => UI.form({ title: 'تسمية الخط', fields: [{ name: 'name', label: 'اسم الخط', value: route.name, span: 2 }], onSubmit: f => { if (!f.name.trim()) return 'أدخل اسماً'; route.name = f.name.trim(); Store.save(); draw(); } });
      $('#delR').onclick = () => UI.confirm(`حذف خط <b>${esc(route.name)}</b>؟`, 'حذف').then(ok => { if (ok) { db.routes = db.routes.filter(r => r.id !== route.id); App.selRoute = db.routes[0]?.id; Store.save(); draw(); } });
      if (map) map.on('click', ev => { if (!addMode) return; addMode = false; $('#rmap').style.cursor = ''; $('#addSt').textContent = 'إضافة نقطة بالنقر على الخريطة';
        UI.form({ title: 'نقطة توزيع جديدة', fields: [{ name: 'name', label: 'اسم الزبون / الموقع', span: 2, placeholder: 'سوبرماركت النور — المنصور' }], onSubmit: f => { if (!f.name.trim()) return 'أدخل الاسم'; route.stops.push({ id: Store.uid('s'), name: f.name.trim(), lat: +ev.latlng.lat.toFixed(5), lng: +ev.latlng.lng.toFixed(5) }); Store.save(); draw(); } }); });
    };
    /* مسار الطرق الفعلي (يتبع الشوارع) + المسافة الحقيقية */
    const loadInfo = async () => {
      const r = route, my = ++tok; if (!r || r.stops.length < 1) return;
      const res = await Geo.route(roadPoints(r, st), st); if (my !== tok || r !== route) return; info = res; kmCache[r.id] = res.km;
      $('#kmv') && ($('#kmv').textContent = num(res.km)); $('#flv') && ($('#flv').textContent = num(fuelFor(r, res.km), 1)); $('#kmsrc') && ($('#kmsrc').textContent = res.approx ? '⚠ تقدير (بدون إنترنت)' : '✓ مسافة الطرق الفعلية'); drawList(); renderMap(false);
    };
    const renderMap = (fit = true) => { if (!map) return; layers.forEach(l => map.removeLayer(l)); const stops = orderedStops(route, st); layers = Maps.drawRoute(map, st.depot, route.stops, { geometry: info && !info.approx ? info.geometry : null, editable: true, fit, onDrag: (i, la, ln) => { route.stops[i].lat = +la.toFixed(5); route.stops[i].lng = +ln.toFixed(5); Store.save(); draw(); } }); void stops; };
    const renderStops = () => { $('#slist').innerHTML = route.stops.map((s, i) => `<div class="stop-item"><div class="num">${i + 1}</div><div class="nm">${esc(s.name)}</div><button class="icon-btn" data-up="${i}" title="أعلى" style="width:32px;height:32px">▲</button><button class="icon-btn" data-dn="${i}" title="أسفل" style="width:32px;height:32px">▼</button><button class="icon-btn" data-rm="${i}" style="width:32px;height:32px;color:var(--danger)">${icon('x', 15)}</button></div>`).join('') || UI.empty('لا توجد نقاط. انقر على الخريطة لإضافة نقطة'); };
    const optimize = async () => {
      if (route.stops.length < 3) return UI.toast('أضف 3 نقاط على الأقل للتحسين', 'warn');
      UI.toast('جاري حساب المسافات على الطرق الفعلية…');
      const o = E.optimizeRoute(st.depot, route.stops, st), v = vById(route.vehicleId) || db.vehicles[0];
      const [b, a] = await Promise.all([Geo.route([st.depot, ...route.stops, st.depot], st), Geo.route([st.depot, ...o.order, st.depot], st)]);
      const bk = b.km, ak = Math.min(a.km, bk), saved = bk - ak, ex = k => E.expectedFuel(v, { km: k, loadKg: v.maxLoadKg * 0.6, fridgeOn: false, stops: route.stops.length, trafficLevel: .45 }, st).total, ls = ex(bk) - ex(ak), pr = E.priceOf(v, st);
      const m = UI.modal({ title: '🧭 نتيجة تحسين المسار', body: `<div class="grid2"><div class="card" style="background:var(--card2)"><div class="sub" style="color:var(--muted)">الترتيب الحالي</div><div class="calc-big" style="font-size:30px">${num(bk, 1)} <small>كم</small></div></div><div class="card" style="background:rgba(95,167,126,.08)"><div class="sub" style="color:var(--muted)">الترتيب الأمثل</div><div class="calc-big" style="font-size:30px;color:var(--ok)">${num(ak, 1)} <small>كم</small></div></div></div>
        <div class="alert" style="margin-top:14px"><div class="ai g-green">${icon('leaf', 18)}</div><div><b>${saved > 0.05 ? `توفير ${num(saved, 1)} كم (${num(saved / bk * 100)}%) لكل رحلة` : 'الترتيب الحالي جيد أصلاً'}</b><span>≈ ${num(ls, 1)} لتر ≈ ${money(ls * pr)} للرحلة، وحوالي ${money(ls * pr * 26)} شهرياً (26 يوم عمل) — بسعر ${num(pr)} د.ع/لتر</span></div></div>
        <ol style="padding-right:22px;margin-top:10px;line-height:2">${o.order.map(s => `<li>${esc(s.name)}</li>`).join('')}</ol><p style="color:var(--muted);font-size:12.5px">الترتيب بخوارزمية أقرب جار + 2-opt، والمسافات المعروضة من شبكة الطرق الفعلية ${a.approx || b.approx ? '(تقدير لعدم توفر الإنترنت)' : ''}.</p>`,
        footer: `<button class="btn btn-primary" id="apply" ${saved > 0.05 ? '' : 'disabled'}>${icon('check', 17)} تطبيق الترتيب الأمثل</button><button class="btn" data-c>إغلاق</button>` });
      $('[data-c]', m.el).onclick = m.close; $('#apply', m.el).onclick = () => { route.stops = o.order; Store.save(); m.close(); UI.toast('تم تطبيق الترتيب الأمثل ✓'); draw(); };
    };
    $('#rlist').addEventListener('click', e => { const c = e.target.closest('[data-r]'); if (c) { App.selRoute = c.dataset.r; draw(); } });
    $('#rdetail').addEventListener('click', e => {
      const b = e.target.closest('[data-up],[data-dn],[data-rm]'); if (!b) return; const a = route.stops;
      if (b.dataset.up != null) { const i = +b.dataset.up; if (i > 0) [a[i - 1], a[i]] = [a[i], a[i - 1]]; }
      if (b.dataset.dn != null) { const i = +b.dataset.dn; if (i < a.length - 1) [a[i + 1], a[i]] = [a[i], a[i + 1]]; }
      if (b.dataset.rm != null) a.splice(+b.dataset.rm, 1);
      Store.save(); draw();
    });
    $('#newR').onclick = () => UI.form({ title: 'خط سير جديد', fields: [{ name: 'name', label: 'اسم الخط', span: 2, placeholder: 'خط الكرادة والمنصور' }], onSubmit: f => { if (!f.name.trim()) return 'أدخل اسم الخط'; const r = { id: Store.uid('r'), name: f.name.trim(), depot: st.depot, stops: [], vehicleId: '' }; db.routes.push(r); App.selRoute = r.id; Store.save(); draw(); } });
    draw();
  };
  return { title: 'إدارة خطوط السير', html, mount };
};

/* ================= التتبع GPS ================= */
Pages.gps = () => {
  const db = App.scope(), st = db.settings, today = dayKey(new Date());
  const html = `<div class="row" style="grid-template-columns:minmax(0,1fr) 340px"><div class="stack"><div class="card"><div class="card-h"><span style="color:var(--primary)">${icon('nav', 20)}</span><h3>التتبع المباشر والمراقبة</h3><span class="live">مباشر (محاكاة ×${Sim.SCALE})</span><div class="right"><button class="btn btn-sm btn-primary" id="me">${icon('pin', 15)} تتبّع جهازي (GPS حقيقي)</button></div></div>
    <div class="toolbar" style="margin-bottom:10px"><label class="check" style="padding:6px 12px"><input type="checkbox" id="tTrail" checked> آثار الحركة</label><label class="check" style="padding:6px 12px"><input type="checkbox" id="tPlan" checked> المسارات المخططة</label><label class="check" style="padding:6px 12px"><input type="checkbox" id="tEvt" checked> أحداث المراقبة</label></div>
    <div class="map lg" id="gmap"></div>
    <p style="color:var(--muted);font-size:12.5px;margin-top:10px">المركبات تتحرك على <b>شبكة الطرق الفعلية</b> وبسرعات تتأثر بازدحام بغداد الآن. المواقع محاكاة لرحلات اليوم النشطة؛ عند ربط أجهزة تتبع تصل الإحداثيات الحقيقية بنفس الواجهة (الإعدادات ← مصدر GPS). غيّر الخلفية إلى «قمر صناعي» من أيقونة الطبقات.</p></div>
    ${UI.card('أحداث المراقبة المباشرة', '<div id="feed"></div>', { ic: 'eye', sub: 'مخالفات تُرصد تلقائياً' })}</div>
    <div class="card"><div class="card-h"><h3>المركبات</h3><span class="sub" id="gcount"></span></div><div class="veh-list" id="gl"></div></div></div>`;
  const mount = () => {
    const map = Maps.make($('#gmap'), [st.depot.lat, st.depot.lng], 11), colors = ['#3d8f86', '#7c84c0', '#d9a441', '#d4675a', '#7fb0cc', '#a487c4'], mon = st.monitor;
    const veh = db.vehicles.map((v, i) => ({ v, i, color: colors[i % colors.length], mk: null, trail: null, plan: null, geomRef: null }));
    let sel = null, evLayer = null;
    const state = x => Sim.state(x.v.id), pos = x => Sim.position(x.v.id);
    if (map) {
      L.circle([st.depot.lat, st.depot.lng], { radius: 350, color: '#d9a441', fillOpacity: .08, weight: 2, dashArray: '5 5' }).addTo(map).bindPopup('نطاق المستودع (Geofence)');
      L.marker([st.depot.lat, st.depot.lng], { icon: Maps.stopIcon('★', 'depot') }).addTo(map).bindPopup(`<b>${esc(st.depot.name)}</b>`);
      veh.forEach(x => { const p = pos(x); x.mk = L.marker([p.lat, p.lng], { icon: Maps.vehIcon(x.i + 1, '#64748b'), zIndexOffset: 400 }).addTo(map).bindPopup(`<b>${esc(x.v.plate)}</b><br>${esc(uName(x.v.driverId))}`); x.trail = L.polyline([], { color: x.color, weight: 4, opacity: .95 }).addTo(map); });
      evLayer = L.layerGroup().addTo(map);
      const act = veh.filter(x => state(x)); if (act.length) map.fitBounds(L.latLngBounds(act.map(x => { const p = pos(x); return [p.lat, p.lng]; }).concat([[st.depot.lat, st.depot.lng]])), { padding: [70, 70] });
    }
    const drawEvents = () => { if (!map) return; evLayer.clearLayers(); (Store.db.events || []).filter(e => dayKey(e.date) === today && db.vehicles.some(v => v.id === e.vehicleId)).slice(0, 40).forEach(e => L.marker([e.lat, e.lng], { icon: Maps.evtIcon(e.type, e.severity) }).bindPopup(`<b>${E.EVT[e.type]?.t || e.type}</b><br>${esc(vById(e.vehicleId)?.plate)} · ${esc(uName(e.driverId))}<br>${esc(e.text || '')}`).addTo(evLayer)); };
    const feed = () => { const ev = (Store.db.events || []).filter(e => db.vehicles.some(v => v.id === e.vehicleId)).slice(0, 7); $('#feed').innerHTML = ev.map(e => `<div class="alert ${e.severity}"><div class="ai ${e.severity === 'high' ? 'g-rose' : e.severity === 'medium' ? 'g-amber' : 'g-blue'}">${icon((E.EVT[e.type] || { ic: 'alert' }).ic, 16)}</div><div><b>${E.EVT[e.type]?.t || e.type} · ${esc(vById(e.vehicleId)?.plate)} ${e.live ? '<span class="badge b-danger" style="padding:0 7px">مباشر</span>' : ''}</b><span>${esc(e.text || '')} — ${fmtDT(e.date)}</span></div></div>`).join('') || UI.empty('لا توجد أحداث'); };
    const status = x => { const s = state(x); if (x.v.status !== 'active') return ['بالصيانة', 'b-warn']; if (!s) return db.trips.some(t => t.vehicleId === x.v.id && t.date === today && t.status === 'done') ? ['أنهت الدوام', 'b-mute'] : ['بالمستودع', 'b-info']; return s.status === 'stopped' ? ['متوقفة (مخالفة؟)', 'b-danger'] : s.status === 'dwell' ? ['عند زبون', 'b-violet'] : s.status === 'parked' ? ['عادت للمستودع', 'b-mute'] : s.speed > mon.speedLimit ? ['تجاوز السرعة!', 'b-danger'] : ['في الطريق', 'b-ok']; };
    const list = () => {
      $('#gl').innerHTML = veh.map(x => { const s = state(x), [stt, cls] = status(x), t = s && db.trips.find(y => y.id === s.tripId), nx = t ? t.stops.find(y => !y.done) : null, p = pos(x), d = nx ? E.haversine(p, nx) * st.roadFactor : 0, lvl = x.v.fuelLevel / x.v.tankCap * 100;
        return `<div class="veh-item ${sel === x.v.id ? 'sel' : ''}" data-i="${x.i}"><div style="display:flex;justify-content:space-between;align-items:center"><b><span class="dotc" style="background:${x.color}"></span>${esc(x.v.plate)}</b>${UI.badge(stt, cls)}</div><div style="color:var(--muted);font-size:12.5px;margin:3px 0 8px">${esc(uName(x.v.driverId))}${s ? ` · <b style="color:${s.speed > mon.speedLimit ? 'var(--danger)' : 'var(--text)'}">${s.speed} كم/س</b>` : ''}</div>
          ${t ? `<div style="font-size:12.5px;margin-bottom:6px">${icon('pin', 13)} التالي: <b>${esc(nx ? nx.name : 'العودة للمستودع')}</b>${nx ? ` · ${num(d, 1)} كم` : ''}</div>` : ''}
          <div class="bar ${lvl < 25 ? 'danger' : lvl < 45 ? 'warn' : ''}" style="height:6px"><i style="width:${lvl}%"></i></div><div style="display:flex;justify-content:space-between;font-size:12px;color:var(--muted);margin-top:4px"><span>الوقود ${num(lvl)}%</span><span>${t && t.fridgeOn ? '❄️ البراد يعمل' : x.v.hasFridge ? 'البراد مطفأ' : ''}</span></div></div>`; }).join('');
      $('#gcount').textContent = `${veh.filter(x => state(x)).length} نشطة من ${veh.length}`;
    };
    const update = () => {
      veh.forEach(x => { const s = state(x), p = pos(x); if (!map || !x.mk) return;
        x.mk.setLatLng([p.lat, p.lng]); const stt = status(x)[1]; x.mk.setIcon(Maps.vehIcon(x.i + 1, !s ? '#64748b' : stt === 'b-danger' ? '#d4675a' : x.color, stt === 'b-danger'));
        if (s) { x.trail.setLatLngs(s.trail); if (s.geom !== x.geomRef) { x.geomRef = s.geom; if (x.plan) map.removeLayer(x.plan); x.plan = L.polyline(s.geom, { color: x.color, weight: 3, opacity: .35, dashArray: s.approx ? '6 6' : null }); if ($('#tPlan').checked) x.plan.addTo(map); } } else { x.trail.setLatLngs([]); if (x.plan) { map.removeLayer(x.plan); x.plan = null; x.geomRef = null; } } });
      if (!document.querySelector('#gl .veh-item:hover')) list();
    };
    drawEvents(); feed(); list(); update();
    $('#tTrail').onchange = e => veh.forEach(x => x.trail && (e.target.checked ? x.trail.addTo(map) : map.removeLayer(x.trail)));
    $('#tPlan').onchange = e => veh.forEach(x => x.plan && (e.target.checked ? x.plan.addTo(map) : map.removeLayer(x.plan)));
    $('#tEvt').onchange = e => { if (map) e.target.checked ? evLayer.addTo(map) : map.removeLayer(evLayer); };
    $('#gl').addEventListener('click', e => { const c = e.target.closest('[data-i]'); if (!c || !map) return; const x = veh[+c.dataset.i]; sel = x.v.id; map.flyTo(x.mk.getLatLng(), 14); x.mk.openPopup(); list(); });
    const unsub = Sim.onEvent(ev => { if (!db.vehicles.some(v => v.id === ev.vehicleId)) return; drawEvents(); feed(); });
    const tick = setInterval(update, 1000);
    App.onLeave(() => { clearInterval(tick); unsub(); });
    let watch = null, me = null, trail = null;
    $('#me').onclick = () => {
      if (!navigator.geolocation) return UI.toast('المتصفح لا يدعم GPS', 'err');
      if (watch != null) { navigator.geolocation.clearWatch(watch); watch = null; $('#me').innerHTML = `${icon('pin', 15)} تتبّع جهازي (GPS حقيقي)`; return; }
      $('#me').innerHTML = `${icon('x', 15)} إيقاف التتبع`; const pts = [];
      watch = navigator.geolocation.watchPosition(p => { const ll = [p.coords.latitude, p.coords.longitude]; pts.push(ll); if (!map) return;
        if (!me) { me = L.circleMarker(ll, { radius: 9, color: '#fff', weight: 3, fillColor: '#5b8bb5', fillOpacity: 1 }).addTo(map).bindPopup('موقعك الحالي'); trail = L.polyline(pts, { color: '#5b8bb5', weight: 4 }).addTo(map); map.flyTo(ll, 15); } else { me.setLatLng(ll); trail.setLatLngs(pts); }
        UI.toast(`📍 موقعك: ${ll[0].toFixed(4)}, ${ll[1].toFixed(4)} (دقة ${Math.round(p.coords.accuracy)}م)`); }, err => UI.toast('تعذّر الحصول على الموقع: ' + err.message, 'err'), { enableHighAccuracy: true });
      App.onLeave(() => watch != null && navigator.geolocation.clearWatch(watch));
    };
  };
  return { title: 'التتبع GPS والمراقبة', html, mount };
};
