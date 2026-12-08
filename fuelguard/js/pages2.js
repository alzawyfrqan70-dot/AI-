/* الصفحات (2): الخطة اليومية، خطوط السير، التتبع GPS */
const Maps = {
  ok: () => typeof L !== 'undefined',
  make(el, center = [33.31, 44.40], zoom = 11) {
    if (!Maps.ok()) { el.innerHTML = `<div class="map-fallback"><div>${icon('map', 40)}<p>تعذّر تحميل مكتبة الخرائط</p></div></div>`; return null; }
    const m = L.map(el, { zoomControl: true, attributionControl: true }).setView(center, zoom);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m);
    setTimeout(() => m.invalidateSize(), 250);
    return m;
  },
  stopIcon: (n, cls = '') => L.divIcon({ className: '', html: `<div class="stop-pin ${cls}">${n}</div>`, iconSize: [26, 26], iconAnchor: [13, 13] }),
  vehIcon: (label, color) => L.divIcon({ className: '', html: `<div class="veh-pin" style="background:${color}"><span>${label}</span></div>`, iconSize: [34, 34], iconAnchor: [17, 34] }),
  drawRoute(map, depot, stops, { editable = false, onDrag, light = false, fit = true } = {}) {
    const layers = [], pts = [[depot.lat, depot.lng], ...stops.map(s => [s.lat, s.lng]), [depot.lat, depot.lng]];
    layers.push(L.polyline(pts, { color: '#0ea5a4', weight: light ? 2 : 4, opacity: light ? .3 : .85, dashArray: '8 8' }).addTo(map));
    if (light) return layers;
    layers.push(L.marker([depot.lat, depot.lng], { icon: Maps.stopIcon('★', 'depot') }).bindPopup(`<b>${esc(depot.name)}</b>`).addTo(map));
    stops.forEach((s, i) => {
      const mk = L.marker([s.lat, s.lng], { icon: Maps.stopIcon(i + 1, s.done ? 'done' : ''), draggable: editable }).bindPopup(`<b>${i + 1}. ${esc(s.name)}</b>${s.done ? '<br>✔ تم التسليم' : ''}`).addTo(map);
      if (editable) mk.on('dragend', e => { const p = e.target.getLatLng(); onDrag && onDrag(i, p.lat, p.lng); });
      layers.push(mk);
    });
    if (fit) try { map.fitBounds(L.latLngBounds(pts), { padding: [40, 40] }); } catch (e) { /* ignore */ }
    return layers;
  }
};
function tripMap(t) {
  const st = Store.db.settings, m = UI.modal({ title: `${esc(t.routeName)} — ${esc(vById(t.vehicleId)?.plate || '')}`, size: 'lg', body: `<div class="map" id="tmap"></div><p style="color:var(--muted);font-size:12.5px;margin-top:10px">الخط المتقطع يمثل ترتيب الزيارات (خط مباشر تقريبي). الدبوس الأخضر = تم التسليم.</p>` });
  setTimeout(() => { const map = Maps.make($('#tmap', m.el)); if (map && t.stops.length) Maps.drawRoute(map, st.depot, t.stops); }, 80);
}

/* ================= الخطة اليومية ================= */
Pages.trips = () => {
  const db = App.scope(), st = db.settings, today = dayKey(new Date()), date = App.tripDate || today;
  const list = db.trips.filter(t => t.date === date).sort((a, b) => ({ active: 0, planned: 1, done: 2 }[a.status] - { active: 0, planned: 1, done: 2 }[b.status]));
  const km = sum(list, t => t.actualKm), pk = sum(list.filter(t => t.status === 'done'), t => t.plannedKm), doneKm = sum(list.filter(t => t.status === 'done'), t => t.actualKm);
  const waste = Math.max(0, doneKm - pk), allow = sum(list, t => t.allowance), spent = sum(list, t => t.actualL * t.price), cpk = km ? spent / km : 0;
  const card = t => {
    const v = vById(t.vehicleId) || {}, done = t.stops.filter(s => s.done).length, total = t.stops.length || t.stopCount, pct = t.status === 'done' ? 100 : t.stops.length ? done / t.stops.length * 100 : 0;
    const dev = t.plannedKm && t.status === 'done' ? (t.actualKm / t.plannedKm - 1) * 100 : 0, cost = t.actualL * t.price;
    const stB = { active: UI.badge('جارية', 'b-info', 'play'), planned: UI.badge('مخططة', 'b-warn', 'clock'), done: UI.badge('منتهية', 'b-ok', 'check') }[t.status];
    return `<div class="card" data-id="${t.id}"><div class="card-h"><div class="ic g-blue" style="margin:0;width:42px;height:42px">${icon('truck', 22)}</div>
      <div><h3>${esc(t.routeName)}</h3><div class="sub">${esc(v.plate || '—')} · ${esc(uName(t.driverId))}</div></div><div class="right">${t.fridgeOn ? UI.badge('براد', 'b-info', 'snow') : ''}${stB}</div></div>
      <div class="meter"><span>تقدم التوزيع</span><span>${t.status === 'done' ? `${total} / ${total}` : `${done} / ${total}`} نقطة</span></div><div class="bar" style="margin-bottom:14px"><i style="width:${pct}%"></i></div>
      <div class="grid2" style="margin-bottom:12px"><div class="tag">المخطط: ${num(t.plannedKm)} كم</div><div class="tag" style="${dev > 10 && t.actualKm ? 'background:rgba(239,68,68,.14);color:var(--danger)' : ''}">الفعلي: ${num(t.actualKm)} كم ${t.status === 'done' && t.plannedKm ? `<span dir="ltr">(${dev >= 0 ? '+' : ''}${num(dev)}%)</span>` : ''}</div><div class="tag">المخصص: ${money(t.allowance)}</div><div class="tag">المصروف: ${t.actualL ? money(cost) : '—'}</div></div>
      ${t.stops.length ? `<div style="max-height:${t.status === 'active' ? 260 : 130}px;overflow:auto;margin-bottom:12px">${t.stops.map((s, i) => `<div class="stop-item ${s.done ? 'done' : ''}"><div class="num">${i + 1}</div><div class="nm">${esc(s.name)}</div>${t.status === 'active' && !s.done ? `<button class="btn btn-sm btn-primary" data-stop="${i}">${icon('check', 14)} تم التسليم</button>` : s.done ? `<small style="color:var(--muted)">${s.doneAt ? new Date(s.doneAt).toLocaleTimeString('ar-IQ', { hour: '2-digit', minute: '2-digit' }) : ''} ✔</small>` : ''}</div>`).join('')}</div>` : ''}
      <div style="display:flex;gap:8px;flex-wrap:wrap">${t.status === 'planned' ? `<button class="btn btn-sm btn-primary" data-act="start">${icon('play', 14)} بدء الرحلة</button>` : ''}${t.status === 'active' ? `<button class="btn btn-sm btn-accent" data-act="finish">${icon('check', 14)} إنهاء وتسوية</button>` : ''}${t.stops.length ? `<button class="btn btn-sm" data-act="map">${icon('map', 14)} الخريطة</button>` : ''}${App.isStaff() && t.status !== 'done' ? `<button class="btn btn-sm btn-danger" data-act="del">${icon('trash', 14)}</button>` : ''}</div></div>`;
  };
  const html = `<div class="stack"><div class="toolbar"><div style="display:flex;gap:8px;align-items:center"><span style="color:var(--muted);font-weight:700">${icon('calendar', 18)} التاريخ</span><input type="date" id="tdate" value="${date}" max="${today}"></div><button class="btn btn-sm" id="ttoday">اليوم</button><span class="grow"></span><button class="btn btn-primary" id="addT">${icon('plus', 18)} تعيين رحلة</button></div>
    <div class="kpis">${UI.kpi({ ic: 'truck', grad: 'g-blue', label: 'عدد الرحلات', value: list.length, unit: `(${list.filter(t => t.status === 'done').length} منتهية)` })}${UI.kpi({ ic: 'route', grad: 'g-violet', label: 'المسافة (فعلي / مخطط)', value: num(km), unit: `كم / ${num(sum(list, t => t.plannedKm))}` })}${UI.kpi({ ic: 'nav', grad: waste > 0 ? 'g-rose' : 'g-green', label: 'هدر المسافة (منتهية)', value: num(waste), unit: 'كم', trend: waste ? `≈ ${money(waste * cpk)} وقود ضائع` : 'ملتزمين بالخطة', dir: waste ? 'up' : 'down' })}${UI.kpi({ ic: 'wallet', grad: 'g-teal', label: 'المخصصات / المصروف', value: num(allow / 1000), unit: `/ ${num(spent / 1000)} ألف د.ع` })}</div>
    <div class="row r-1-1">${list.map(card).join('') || `<div class="card" style="grid-column:1/-1">${UI.empty('لا توجد رحلات بهذا التاريخ')}</div>`}</div></div>`;
  const mount = () => {
    $('#tdate').onchange = e => { App.tripDate = e.target.value; App.render(); }; $('#ttoday').onclick = () => { App.tripDate = null; App.render(); };
    $('#addT').onclick = () => addTrip();
    $$('.card[data-id]').forEach(c => c.addEventListener('click', e => {
      const t = Store.db.trips.find(x => x.id === c.dataset.id), v = vById(t.vehicleId), b = e.target.closest('[data-act],[data-stop]'); if (!b) return;
      if (b.dataset.stop != null) { const i = +b.dataset.stop, s = t.stops[i], prev = t.stops.slice(0, i).reverse().find(x => x.done) || st.depot; s.done = true; s.doneAt = new Date().toISOString();
        t.actualKm = Math.round(t.actualKm + E.haversine(prev, s) * st.roadFactor * 1.04); t.actualL = +E.expectedFuel(v, { km: t.actualKm, loadKg: t.loadKg, fridgeOn: t.fridgeOn, stops: t.stops.filter(x => x.done).length, traffic: t.traffic }, st).total.toFixed(1);
        Store.save(); UI.toast(`✔ تم تسليم: ${s.name}`); App.render(); return; }
      const a = b.dataset.act;
      if (a === 'map') tripMap(t);
      if (a === 'start') { t.status = 'active'; Store.save(); UI.toast('بدأت الرحلة 🚚'); App.render(); }
      if (a === 'del') UI.confirm('حذف هذه الرحلة؟', 'حذف').then(ok => { if (ok) { Store.db.trips = Store.db.trips.filter(x => x.id !== t.id); Store.save(); App.render(); } });
      if (a === 'finish') {
        const estL = +E.expectedFuel(v, { km: Math.max(t.actualKm, t.plannedKm), loadKg: t.loadKg, fridgeOn: t.fridgeOn, stops: t.stopCount, traffic: t.traffic }, st).total.toFixed(1);
        UI.form({ title: 'إنهاء الرحلة وتسوية المخصص', submit: 'إنهاء وتسوية', intro: `<div class="alert"><div class="ai g-teal">${icon('wallet', 18)}</div><div><b>المخصص المصروف: ${money(t.allowance)}</b><span>سيُحسب الفرق بين المخصص والكلفة الفعلية</span></div></div>`,
          fields: [{ name: 'km', label: 'المسافة الفعلية (كم)', type: 'number', value: Math.max(t.actualKm, t.plannedKm), min: 1 }, { name: 'l', label: 'الوقود المستهلك فعلياً (لتر)', type: 'number', value: estL, min: 0, step: 0.1 }],
          onSubmit: f => { if (!(f.km > 0)) return 'أدخل المسافة'; if (!(f.l >= 0)) return 'أدخل الوقود';
            t.actualKm = f.km; t.actualL = f.l; t.status = 'done'; t.expectedL = +E.expectedFuel(v, { km: f.km, loadKg: t.loadKg, fridgeOn: t.fridgeOn, hours: t.hours, stops: t.stopCount, traffic: t.traffic }, st).total.toFixed(1);
            v.odometer += f.km; v.fuelLevel = Math.max(v.tankCap * 0.1, v.fuelLevel - f.l); t.stops.forEach(s => s.done = true); Store.save();
            const diff = t.allowance - f.l * t.price; UI.toast(diff >= 0 ? `تمت التسوية — المتبقي للإرجاع ${money(diff)} ✓` : `تمت التسوية — تجاوز المخصص بمقدار ${money(-diff)}`, diff >= 0 ? '' : 'warn'); App.render(); } });
      }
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
      { name: 'date', label: 'التاريخ', type: 'date', value: dayKey(new Date()) }, { name: 'loadKg', label: 'وزن الحمولة (كغم)', type: 'number', value: 500, min: 0 },
      { name: 'traffic', label: 'الازدحام المتوقع', type: 'select', value: 'medium', options: [{ v: 'low', t: 'خفيف' }, { v: 'medium', t: 'متوسط' }, { v: 'high', t: 'مزدحم' }] },
      { name: 'fridgeOn', label: '❄️ تشغيل البراد (مواد مبردة)', type: 'checkbox', value: false }, { name: 'opt', label: '🧭 ترتيب النقاط تلقائياً بأقصر مسار', type: 'checkbox', value: true, span: 2 }],
    onInput: (n, api) => {
      const v = vById(api.get('vehicleId')), r = db.routes.find(x => x.id === api.get('routeId')); if (!v || !r) return;
      if (n === 'vehicleId') { api.set('loadKg', Math.round(v.maxLoadKg * 0.6 / 50) * 50); if (!v.hasFridge) api.set('fridgeOn', false); }
      const stops = api.get('opt') ? E.optimizeRoute(st.depot, r.stops, st).order : r.stops, km = Math.round(E.tourKm(st.depot, stops, st)), fr = v.hasFridge && api.get('fridgeOn');
      const ex = E.expectedFuel(v, { km, loadKg: +api.get('loadKg') || 0, fridgeOn: fr, stops: stops.length, traffic: api.get('traffic') }, st);
      api.hint(`<div class="alert"><div class="ai g-teal">${icon('calc', 18)}</div><div><b>${num(km)} كم · ${num(ex.total, 1)} لتر · مخصص ${money(E.allowance(ex.total, E.priceOf(v, st), st))}</b><span>${v.hasFridge ? '' : 'المركبة بدون براد. '}${esc(uName(v.driverId))} هو السائق</span></div></div>`);
    },
    onSubmit: f => {
      const v = vById(f.vehicleId), r = db.routes.find(x => x.id === f.routeId); if (!v || !r) return 'اختر المركبة والخط';
      if (v.status !== 'active') return 'هذه المركبة بالصيانة حالياً';
      const order = f.opt ? E.optimizeRoute(st.depot, r.stops, st).order : r.stops, stops = order.map(s => ({ ...s, done: false, doneAt: null })), km = Math.round(E.tourKm(st.depot, stops, st));
      const fr = v.hasFridge && f.fridgeOn, ex = E.expectedFuel(v, { km, loadKg: f.loadKg || 0, fridgeOn: fr, stops: stops.length, traffic: f.traffic }, st);
      db.trips.push({ id: Store.uid('t'), date: f.date, vehicleId: v.id, driverId: v.driverId, routeName: r.name, routeId: r.id, stopCount: stops.length, stops, plannedKm: km, actualKm: 0, loadKg: f.loadKg || 0, fridgeOn: fr, traffic: f.traffic, hours: +ex.hours.toFixed(1), expectedL: +ex.total.toFixed(1), actualL: 0, price: E.priceOf(v, st), allowance: E.allowance(ex.total, E.priceOf(v, st), st), status: 'planned' });
      Store.save(); UI.toast('تم إنشاء الرحلة وصرف المخصص ✓'); App.tripDate = f.date; App.render(); } });
}

/* ================= خطوط السير ================= */
Pages.routes = () => {
  const db = Store.db, st = db.settings;
  if (!App.selRoute || !db.routes.find(r => r.id === App.selRoute)) App.selRoute = db.routes[0]?.id;
  const html = `<div class="row" style="grid-template-columns:300px minmax(0,1fr)"><div class="stack"><button class="btn btn-primary btn-block" id="newR">${icon('plus', 18)} خط سير جديد</button><div id="rlist" class="stack" style="gap:10px"></div></div><div id="rdetail"></div></div>`;
  const mount = () => {
    let map = null, layers = [], addMode = false, route = null;
    const stats = r => { const km = E.tourKm(st.depot, r.stops, st), v = vById(r.vehicleId) || db.vehicles[0], ex = v ? E.expectedFuel(v, { km, loadKg: v.maxLoadKg * 0.6, fridgeOn: false, stops: r.stops.length, traffic: 'medium' }, st) : { total: 0 }; return { km, ex, v }; };
    const drawList = () => { $('#rlist').innerHTML = db.routes.map(r => `<div class="veh-item ${r.id === App.selRoute ? 'sel' : ''}" data-r="${r.id}"><b>${esc(r.name)}</b><div style="color:var(--muted);font-size:12.5px;margin-top:3px">${r.stops.length} نقاط · ${num(stats(r).km)} كم${r.vehicleId ? ' · ' + esc(vById(r.vehicleId)?.plate || '') : ''}</div></div>`).join('') || UI.empty('لا توجد خطوط'); };
    const draw = () => {
      route = db.routes.find(r => r.id === App.selRoute); drawList(); const box = $('#rdetail');
      if (!route) { box.innerHTML = UI.card('خط السير', UI.empty('أنشئ خط سير جديد')); return; }
      const s = stats(route);
      box.innerHTML = `<div class="stack"><div class="kpis" style="grid-template-columns:repeat(3,1fr)">${UI.kpi({ ic: 'pin', grad: 'g-teal', label: 'نقاط التوزيع', value: route.stops.length })}${UI.kpi({ ic: 'route', grad: 'g-violet', label: 'طول الخط (ذهاب وعودة)', value: num(s.km), unit: 'كم' })}${UI.kpi({ ic: 'fuel', grad: 'g-amber', label: 'وقود تقديري', value: num(s.ex.total, 1), unit: 'لتر' })}</div>
        ${UI.card(esc(route.name), `<div class="toolbar"><button class="btn btn-accent" id="opt">${icon('zap', 17)} تحسين المسار</button><button class="btn" id="addS">${icon('pin', 17)} <span id="addSt">إضافة نقطة بالنقر على الخريطة</span></button><select id="rveh" style="min-width:200px"><option value="">— المركبة المعتادة —</option>${db.vehicles.map(v => `<option value="${v.id}" ${v.id === route.vehicleId ? 'selected' : ''}>${esc(v.plate)}</option>`).join('')}</select><span class="grow"></span><button class="btn" id="renR">${icon('edit', 16)} تسمية</button><button class="btn btn-danger" id="delR">${icon('trash', 16)}</button></div><div class="map" id="rmap"></div><div style="color:var(--muted);font-size:12.5px;margin:8px 0">اسحب الدبابيس لتعديل المواقع. الخط يمثل ترتيب الزيارات من المستودع ثم العودة.</div>
          <div id="slist"></div>`, { ic: 'route' })}</div>`;
      map = Maps.make($('#rmap'), [st.depot.lat, st.depot.lng], 11); renderMap(); renderStops();
      $('#opt').onclick = optimize; $('#rveh').onchange = e => { route.vehicleId = e.target.value; Store.save(); draw(); };
      $('#addS').onclick = () => { addMode = !addMode; $('#addSt').textContent = addMode ? 'انقر على الخريطة الآن… (اضغط للإلغاء)' : 'إضافة نقطة بالنقر على الخريطة'; $('#rmap').style.cursor = addMode ? 'crosshair' : ''; };
      $('#renR').onclick = () => UI.form({ title: 'تسمية الخط', fields: [{ name: 'name', label: 'اسم الخط', value: route.name, span: 2 }], onSubmit: f => { if (!f.name.trim()) return 'أدخل اسماً'; route.name = f.name.trim(); Store.save(); draw(); } });
      $('#delR').onclick = () => UI.confirm(`حذف خط <b>${esc(route.name)}</b>؟`, 'حذف').then(ok => { if (ok) { db.routes = db.routes.filter(r => r.id !== route.id); App.selRoute = db.routes[0]?.id; Store.save(); draw(); } });
      if (map) map.on('click', ev => { if (!addMode) return; addMode = false; $('#rmap').style.cursor = ''; $('#addSt').textContent = 'إضافة نقطة بالنقر على الخريطة';
        UI.form({ title: 'نقطة توزيع جديدة', fields: [{ name: 'name', label: 'اسم الزبون / الموقع', span: 2, placeholder: 'سوبرماركت النور — المنصور' }], onSubmit: f => { if (!f.name.trim()) return 'أدخل الاسم'; route.stops.push({ id: Store.uid('s'), name: f.name.trim(), lat: +ev.latlng.lat.toFixed(5), lng: +ev.latlng.lng.toFixed(5) }); Store.save(); draw(); } }); });
    };
    const renderMap = () => { if (!map) return; layers.forEach(l => map.removeLayer(l)); layers = Maps.drawRoute(map, st.depot, route.stops, { editable: true, onDrag: (i, la, ln) => { route.stops[i].lat = +la.toFixed(5); route.stops[i].lng = +ln.toFixed(5); Store.save(); draw(); } }); };
    const renderStops = () => { $('#slist').innerHTML = route.stops.map((s, i) => `<div class="stop-item"><div class="num">${i + 1}</div><div class="nm">${esc(s.name)}</div><button class="icon-btn" data-up="${i}" title="أعلى" style="width:32px;height:32px">▲</button><button class="icon-btn" data-dn="${i}" title="أسفل" style="width:32px;height:32px">▼</button><button class="icon-btn" data-rm="${i}" style="width:32px;height:32px;color:var(--danger)">${icon('x', 15)}</button></div>`).join('') || UI.empty('لا توجد نقاط. انقر على الخريطة لإضافة نقطة'); };
    const optimize = () => {
      if (route.stops.length < 3) return UI.toast('أضف 3 نقاط على الأقل للتحسين', 'warn');
      const o = E.optimizeRoute(st.depot, route.stops, st), v = vById(route.vehicleId) || db.vehicles[0], saved = o.before - o.after;
      const ex = k => E.expectedFuel(v, { km: k, loadKg: v.maxLoadKg * 0.6, fridgeOn: false, stops: route.stops.length, traffic: 'medium' }, st).total, ls = ex(o.before) - ex(o.after), pr = E.priceOf(v, st);
      const m = UI.modal({ title: '🧭 نتيجة تحسين المسار', body: `<div class="grid2"><div class="card" style="background:var(--card2)"><div class="sub" style="color:var(--muted)">الترتيب الحالي</div><div class="calc-big" style="font-size:30px">${num(o.before, 1)} <small>كم</small></div></div><div class="card" style="background:rgba(16,185,129,.08)"><div class="sub" style="color:var(--muted)">الترتيب الأمثل</div><div class="calc-big" style="font-size:30px;color:var(--ok)">${num(o.after, 1)} <small>كم</small></div></div></div>
        <div class="alert" style="margin-top:14px"><div class="ai g-green">${icon('leaf', 18)}</div><div><b>توفير ${num(saved, 1)} كم (${num(saved / o.before * 100)}%) لكل رحلة</b><span>≈ ${num(ls, 1)} لتر ≈ ${money(ls * pr)} للرحلة الواحدة، وحوالي ${money(ls * pr * 26)} شهرياً (26 يوم عمل)</span></div></div>
        <ol style="padding-right:22px;margin-top:10px;line-height:2">${o.order.map(s => `<li>${esc(s.name)}</li>`).join('')}</ol><p style="color:var(--muted);font-size:12.5px">الخوارزمية: أقرب جار + تحسين 2-opt على المسافات الجغرافية × معامل الطريق ${st.roadFactor}.</p>`,
        footer: `<button class="btn btn-primary" id="apply">${icon('check', 17)} تطبيق الترتيب الأمثل</button><button class="btn" data-c>إغلاق</button>` });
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
  const html = `<div class="row" style="grid-template-columns:minmax(0,1fr) 340px"><div class="card"><div class="card-h"><span style="color:var(--primary)">${icon('nav', 20)}</span><h3>التتبع المباشر</h3><span class="live">مباشر (محاكاة)</span><div class="right"><button class="btn btn-sm btn-primary" id="me">${icon('pin', 15)} تتبّع جهازي (GPS حقيقي)</button></div></div><div class="map lg" id="gmap"></div>
    <p style="color:var(--muted);font-size:12.5px;margin-top:10px">المواقع المعروضة محاكاة لرحلات اليوم النشطة. عند ربط أجهزة تتبع (أو تطبيق السائق) تصل الإحداثيات الحقيقية بنفس الواجهة. زر «تتبّع جهازي» يستخدم GPS الهاتف/الحاسوب فعلياً.</p></div>
    <div class="card"><div class="card-h"><h3>المركبات</h3><span class="sub" id="gcount"></span></div><div class="veh-list" id="gl"></div></div></div>`;
  const mount = () => {
    const map = Maps.make($('#gmap'), [st.depot.lat, st.depot.lng], 11);
    const colors = ['#0ea5a4', '#6366f1', '#f59e0b', '#ef4444', '#38bdf8', '#a855f7'], sims = [];
    db.vehicles.forEach((v, i) => {
      const t = db.trips.find(x => x.vehicleId === v.id && x.date === today && x.status === 'active');
      const path = t ? [st.depot, ...t.stops] : null, seg = t ? Math.min(t.stops.filter(s => s.done).length, t.stops.length - 1) : 0;
      sims.push({ v, t, path, seg, f: 0.25 + (i * 0.17) % 0.6, speed: 35 + (i * 7) % 20, color: colors[i % colors.length], jit: { lat: (i % 3 - 1) * 0.0007, lng: (Math.floor(i / 3) - .5) * 0.0009 } });
    });
    const pos = s => { if (s.path) { const a = s.path[s.seg], b = s.path[s.seg + 1] || s.path[0]; return { lat: a.lat + (b.lat - a.lat) * s.f, lng: a.lng + (b.lng - a.lng) * s.f }; } return { lat: st.depot.lat + s.jit.lat, lng: st.depot.lng + s.jit.lng }; };
    if (map) {
      L.circle([st.depot.lat, st.depot.lng], { radius: 350, color: '#f59e0b', fillOpacity: .08, weight: 2, dashArray: '5 5' }).addTo(map).bindPopup('نطاق المستودع (Geofence)');
      L.marker([st.depot.lat, st.depot.lng], { icon: Maps.stopIcon('★', 'depot') }).addTo(map).bindPopup(`<b>${esc(st.depot.name)}</b>`);
      const active = db.trips.filter(t => t.date === today && t.status === 'active');
      active.forEach(t => Maps.drawRoute(map, st.depot, t.stops, { light: true }));
      sims.forEach((s, i) => { const p = pos(s); s.mk = L.marker([p.lat, p.lng], { icon: Maps.vehIcon(i + 1, s.t ? s.color : '#64748b'), zIndexOffset: s.t ? 500 : 0 }).addTo(map).bindPopup(`<b>${esc(s.v.plate)}</b><br>${esc(uName(s.v.driverId))}`); });
      const act = sims.filter(s => s.t); if (act.length) map.fitBounds(L.latLngBounds(act.map(s => { const p = pos(s); return [p.lat, p.lng]; }).concat([[st.depot.lat, st.depot.lng]])), { padding: [60, 60] });
    }
    const status = s => s.v.status !== 'active' ? ['بالصيانة', 'b-warn'] : s.t ? ['في الطريق', 'b-ok'] : db.trips.some(x => x.vehicleId === s.v.id && x.date === today && x.status === 'done') ? ['أنهت الدوام', 'b-mute'] : ['بالمستودع', 'b-info'];
    const list = () => {
      $('#gl').innerHTML = sims.map((s, i) => { const [stt, cls] = status(s), nx = s.t ? s.t.stops.find(x => !x.done) : null, p = pos(s), d = nx ? E.haversine(p, nx) * st.roadFactor : 0, lvl = s.v.fuelLevel / s.v.tankCap * 100;
        return `<div class="veh-item" data-i="${i}"><div style="display:flex;justify-content:space-between;align-items:center"><b>${esc(s.v.plate)}</b>${UI.badge(stt, cls)}</div><div style="color:var(--muted);font-size:12.5px;margin:3px 0 8px">${esc(uName(s.v.driverId))}${s.t ? ` · ${s.speed} كم/س` : ''}</div>
          ${s.t ? `<div style="font-size:12.5px;margin-bottom:6px">${icon('pin', 13)} التالي: <b>${esc(nx ? nx.name : 'العودة للمستودع')}</b>${nx ? ` · ${num(d, 1)} كم · ~${Math.max(1, Math.round(d / s.speed * 60))} د` : ''}</div>` : ''}
          <div class="bar ${lvl < 25 ? 'danger' : lvl < 45 ? 'warn' : ''}" style="height:6px"><i style="width:${lvl}%"></i></div><div style="display:flex;justify-content:space-between;font-size:12px;color:var(--muted);margin-top:4px"><span>الوقود ${num(lvl)}%</span><span>${s.t && s.t.fridgeOn ? '❄️ البراد يعمل' : s.v.hasFridge ? 'البراد مطفأ' : ''}</span></div></div>`; }).join('');
      $('#gcount').textContent = `${sims.filter(s => s.t).length} نشطة من ${sims.length}`;
    };
    list(); let hl = [];
    $('#gl').addEventListener('click', e => { const c = e.target.closest('[data-i]'); if (!c || !map) return; const s = sims[+c.dataset.i]; hl.forEach(l => map.removeLayer(l)); hl = s.t ? Maps.drawRoute(map, st.depot, s.t.stops, { fit: false }) : []; map.flyTo(s.mk.getLatLng(), 13); s.mk.openPopup(); });
    const tick = setInterval(() => {
      sims.forEach(s => { if (!s.path) return; s.f += 0.012; if (s.f >= 1) { s.f = 0; s.seg = (s.seg + 1) % s.path.length; if (s.seg >= s.path.length - 1) s.seg = 0; } s.speed = Math.round(clamp(s.speed + (Math.random() * 10 - 5), 22, 62)); const p = pos(s); s.mk && s.mk.setLatLng([p.lat, p.lng]); });
      if (!document.querySelector('#gl .veh-item:hover')) list();
    }, 1400);
    App.onLeave(() => clearInterval(tick));
    let watch = null, me = null, trail = null;
    $('#me').onclick = () => {
      if (!navigator.geolocation) return UI.toast('المتصفح لا يدعم GPS', 'err');
      if (watch != null) { navigator.geolocation.clearWatch(watch); watch = null; $('#me').innerHTML = `${icon('pin', 15)} تتبّع جهازي (GPS حقيقي)`; return; }
      $('#me').innerHTML = `${icon('x', 15)} إيقاف التتبع`; const pts = [];
      watch = navigator.geolocation.watchPosition(p => { const ll = [p.coords.latitude, p.coords.longitude]; pts.push(ll); if (!map) return;
        if (!me) { me = L.circleMarker(ll, { radius: 9, color: '#fff', weight: 3, fillColor: '#2563eb', fillOpacity: 1 }).addTo(map).bindPopup('موقعك الحالي'); trail = L.polyline(pts, { color: '#2563eb', weight: 4 }).addTo(map); map.flyTo(ll, 15); } else { me.setLatLng(ll); trail.setLatLngs(pts); }
        UI.toast(`📍 موقعك: ${ll[0].toFixed(4)}, ${ll[1].toFixed(4)} (دقة ${Math.round(p.coords.accuracy)}م)`); }, err => UI.toast('تعذّر الحصول على الموقع: ' + err.message, 'err'), { enableHighAccuracy: true });
      App.onLeave(() => watch != null && navigator.geolocation.clearWatch(watch));
    };
  };
  return { title: 'التتبع GPS', html, mount };
};
