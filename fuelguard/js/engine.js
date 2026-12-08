/* ============================================================
   Engine — كل منطق الحساب (بدون تعلّم آلة):
   نموذج استهلاك الوقود، المخصصات، كشف التلاعب (قواعد)،
   التنبؤ بالانحدار الخطي، الصيانة، تحسين المسار، المساعد الذكي
   ============================================================ */
const Engine = (() => {
  const MONTHS = ['كانون الثاني','شباط','آذار','نيسان','أيار','حزيران','تموز','آب','أيلول','تشرين الأول','تشرين الثاني','كانون الأول'];
  const TRAFFIC_AR = { low: 'خفيف', medium: 'متوسط', high: 'مزدحم' };

  /* ---------- أدوات ---------- */
  const num = (n, d = 0) => (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  const money = n => num(Math.round(n)) + ' د.ع';
  const pad = n => String(n).padStart(2, '0');
  const dayKey = d => { d = new Date(d); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const monthKey = d => dayKey(d).slice(0, 7);
  const monthLabel = k => MONTHS[parseInt(k.slice(5, 7), 10) - 1];
  const fmtDate = d => { d = new Date(d); return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}`; };
  const fmtDT = d => { d = new Date(d); return `${fmtDate(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const sum = (a, f = x => x) => a.reduce((s, x) => s + (Number(f(x)) || 0), 0);
  const avg = (a, f) => a.length ? sum(a, f) / a.length : 0;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const daysBetween = (a, b) => (new Date(b) - new Date(a)) / 864e5;

  /* ---------- ازدحام بغداد ---------- */
  // مستوى الازدحام (0 = انسيابي، 1 = خانق) لكل ساعة من اليوم بأيام العمل
  const HOURLY = [0.10, 0.08, 0.06, 0.06, 0.08, 0.18, 0.35, 0.75, 0.95, 0.80, 0.55, 0.55, 0.70, 0.85, 0.90, 0.80, 0.70, 0.85, 0.95, 0.80, 0.55, 0.35, 0.20, 0.12];
  // مناطق ازدحام دائمة (أسواق، تقاطعات، سيطرات): المركز، نصف القطر بالكم، زيادة الازدحام
  const HOTSPOTS = [
    { n: 'الكرادة داخل', lat: 33.3035, lng: 44.4300, r: 2.2, add: 0.15 }, { n: 'المنصور وساحة الأندلس', lat: 33.3140, lng: 44.3550, r: 2.0, add: 0.12 },
    { n: 'الباب المعظم / الباب الشرقي', lat: 33.3450, lng: 44.3850, r: 2.0, add: 0.20 }, { n: 'الكاظمية', lat: 33.3800, lng: 44.3400, r: 1.8, add: 0.15 },
    { n: 'مدينة الصدر', lat: 33.3850, lng: 44.4650, r: 2.5, add: 0.15 }, { n: 'الأعظمية', lat: 33.3700, lng: 44.3750, r: 1.6, add: 0.10 },
    { n: 'الشورجة وسوق الجملة', lat: 33.3380, lng: 44.3980, r: 1.2, add: 0.25 }
  ];
  function trafficAt(date, st) {
    date = new Date(date); const h = date.getHours() + date.getMinutes() / 60, i = Math.floor(h), f = h - i;
    let v = HOURLY[i % 24] + (HOURLY[(i + 1) % 24] - HOURLY[i % 24]) * f; const d = date.getDay();
    if (d === 5) v *= 0.5; else if (d === 6) v *= 0.9; else if (d === 4 && h >= 16) v *= 1.08;
    return clamp(v * ((st && st.trafficScale) || 1), 0, 1);
  }
  function avgTraffic(depart, hours, st) {
    let s = 0, n = 0; for (let t = 0; t <= hours + 1e-6; t += 0.25) { s += trafficAt(new Date(new Date(depart).getTime() + t * 36e5), st); n++; }
    return s / Math.max(n, 1);
  }
  // نسبة المسار الذي يمر بمناطق الازدحام (نأخذ عينة كل ~300م على كل مقطع)
  function congestion(depot, stops, st) {
    const pts = [depot, ...stops, depot]; let tot = 0, hit = 0, addSum = 0; const names = new Set();
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], d = haversine(a, b), n = Math.max(1, Math.ceil(d / 0.3)); tot += d;
      for (let k = 0; k < n; k++) {
        const t = (k + .5) / n, p = { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
        const hs = HOTSPOTS.find(h => haversine(p, h) < h.r); if (hs) { hit += d / n; addSum += hs.add * d / n; names.add(hs.n); }
      }
    }
    const share = tot ? hit / tot : 0;
    return { share, km: share * tot * ((st && st.roadFactor) || 1.3), names: [...names] };
  }
  // ازدحام الرحلة: يعتمد على وقت الانطلاق وعلى مرور المسار بمناطق الازدحام
  function tripTraffic(depart, km, stops, congShare, st) {
    const vFree = st.freeSpeed || 38; let hrs = km / (vFree * 0.6) + stops * 0.15, lvl = 0;
    for (let k = 0; k < 3; k++) { lvl = avgTraffic(depart, hrs, st); hrs = km / (vFree * (1 - 0.68 * lvl)) + stops * 0.15; }
    const level = clamp(lvl + congShare * 0.25 * (0.5 + lvl), 0, 1);
    return { level, hours: km / (vFree * (1 - 0.68 * level)) + stops * 0.15 };
  }
  const LEGACY_TRAFFIC = { low: 0.15, medium: 0.4, high: 0.8 };
  const trafficLevelOf = t => typeof t === 'number' ? t : (LEGACY_TRAFFIC[t] ?? 0.4);
  const trafficLabel = l => l < 0.25 ? 'انسيابي' : l < 0.5 ? 'متوسط' : l < 0.75 ? 'مزدحم' : 'خانق';
  const trafficColor = l => l < 0.25 ? 'b-ok' : l < 0.5 ? 'b-info' : l < 0.75 ? 'b-warn' : 'b-danger';

  /* ---------- نموذج استهلاك الوقود ---------- */
  function expectedFuel(v, p, st) {
    const km = Number(p.km) || 0, stops = Number(p.stops) || 0, lvl = trafficLevelOf(p.trafficLevel ?? p.traffic);
    const vFree = st.freeSpeed || 38, vAvg = vFree * (1 - 0.68 * lvl);               // السرعة الفعلية بالازدحام
    const hours = p.hours != null && p.hours !== '' ? Number(p.hours) : km / vAvg + stops * 0.15;
    const base = km * v.baseL100 / 100;
    const loadRatio = Math.min((Number(p.loadKg) || 0) / (v.maxLoadKg || 1), 1.3);
    const load = base * st.loadPenalty * loadRatio;
    const idleHours = km * (1 / vAvg - 1 / vFree) * 0.5;                              // نصف الوقت الضائع وقوف بمحرك شغّال
    const traffic = (base + load) * (st.trafficFuel ?? 0.38) * lvl + idleHours * (st.idleLph ?? 1.6);
    const fridge = (p.fridgeOn && v.hasFridge) ? hours * st.fridgeLph : 0;
    const stopsL = stops * st.stopLiters;
    const total = base + load + traffic + fridge + stopsL;
    return { base, load, traffic, fridge, stops: stopsL, total, hours, speed: vAvg, level: lvl, l100: km ? total / km * 100 : 0 };
  }
  /* تخطيط رحلة: المسافة + وقت الانطلاق + ازدحام بغداد → وقود ومخصص */
  function planTrip(v, p, st) {
    const tt = tripTraffic(p.depart, p.km, p.stops || 0, p.congShare || 0, st);
    const ex = expectedFuel(v, { km: p.km, stops: p.stops || 0, loadKg: p.loadKg || 0, fridgeOn: !!p.fridgeOn, trafficLevel: tt.level }, st);
    return { level: tt.level, hours: ex.hours, ex, allowance: allowance(ex.total, priceOf(v, st), st) };
  }
  const priceOf = (v, st) => st.prices[v.fuelType] || 0;
  function allowance(liters, price, st) {
    const raw = liters * price * (1 + st.safetyMargin);
    return Math.ceil(raw / st.roundTo) * st.roundTo;
  }

  /* ---------- جغرافيا وتحسين المسار ---------- */
  function haversine(a, b) {
    const R = 6371, toR = x => x * Math.PI / 180;
    const dLat = toR(b.lat - a.lat), dLng = toR(b.lng - a.lng);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(toR(a.lat)) * Math.cos(toR(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function tourKm(depot, stops, st, closed = true) {
    if (!stops.length) return 0;
    let d = haversine(depot, stops[0]);
    for (let i = 1; i < stops.length; i++) d += haversine(stops[i - 1], stops[i]);
    if (closed) d += haversine(stops[stops.length - 1], depot);
    return d * st.roadFactor;
  }
  function optimizeRoute(depot, stops, st) {
    const before = tourKm(depot, stops, st);
    if (stops.length < 3) return { order: stops.slice(), before, after: before };
    // أقرب جار
    const left = stops.slice(), order = []; let cur = depot;
    while (left.length) {
      let bi = 0, bd = Infinity;
      left.forEach((s, i) => { const d = haversine(cur, s); if (d < bd) { bd = d; bi = i; } });
      cur = left.splice(bi, 1)[0]; order.push(cur);
    }
    // تحسين 2-opt
    let improved = true, guard = 0;
    while (improved && guard++ < 60) {
      improved = false;
      for (let i = 0; i < order.length - 1; i++) {
        for (let j = i + 1; j < order.length; j++) {
          const cand = order.slice(0, i).concat(order.slice(i, j + 1).reverse(), order.slice(j + 1));
          if (tourKm(depot, cand, st) + 1e-9 < tourKm(depot, order, st)) { order.splice(0, order.length, ...cand); improved = true; }
        }
      }
    }
    return { order, before, after: tourKm(depot, order, st) };
  }

  /* ---------- كشف التلاعب وسرقة الوقود (قواعد) ---------- */
  const SEV = { high: 'عالٍ', medium: 'متوسط', low: 'منخفض' };
  function analyze(db) {
    const st = db.settings, findings = [], intervals = [];
    db.vehicles.forEach(v => {
      const fills = db.fillings.filter(f => f.vehicleId === v.id).sort((a, b) => new Date(a.date) - new Date(b.date));
      const trips = db.trips.filter(t => t.vehicleId === v.id && t.status === 'done');
      let prevFull = null;
      fills.forEach((f, i) => {
        const add = (type, severity, message, score, extra = {}) => findings.push({ id: f.id + ':' + type, fillId: f.id, vehicleId: v.id, driverId: f.driverId, date: f.date, type, severity, message, score, ...extra });
        if (f.liters > v.tankCap * 1.03) add('overfill', 'high', `تعبئة ${num(f.liters, 1)} لتر أكبر من سعة الخزان (${v.tankCap} لتر) — مستحيل فيزيائياً`, 40, { lossL: f.liters - v.tankCap });
        if (i > 0 && f.odometer <= fills[i - 1].odometer) add('odo', 'high', `قراءة العداد (${num(f.odometer)}) لا تزيد عن التعبئة السابقة (${num(fills[i - 1].odometer)})`, 35);
        const official = priceOf(v, st);
        if (f.receiptAmount != null && f.receiptAmount !== '' && official) {
          const exp = f.liters * official, diff = f.receiptAmount - exp;
          if (Math.abs(diff) > Math.max(exp * 0.03, 1000)) add('receipt', 'medium', `مبلغ الإيصال ${money(f.receiptAmount)} لا يطابق ${num(f.liters, 1)} لتر × ${num(official)} = ${money(exp)} (فرق ${money(Math.abs(diff))})`, 20, { lossMoney: Math.max(0, diff) });
        }
        if (f.stationDistM != null && f.stationDistM > (st.stationM || 300)) add('location', 'high', `سُجّلت التعبئة وموقع المركبة (GPS) يبعد ${num(f.stationDistM / 1000, 1)} كم عن أقرب محطة معتمدة — لم تكن بالمحطة`, 32, { lossL: f.liters });
        const h = new Date(f.date).getHours();
        if (h >= 23 || h < 5) add('night', 'low', `تعبئة في وقت غير اعتيادي (${pad(h)}:${pad(new Date(f.date).getMinutes())})`, 8);
        if (i > 0) {
          const dt = (new Date(f.date) - new Date(fills[i - 1].date)) / 36e5;
          if (dt < 8 && f.liters + fills[i - 1].liters > v.tankCap * 0.85) add('rapid', 'medium', `تعبئتان خلال ${num(dt, 1)} ساعة بمجموع ${num(f.liters + fills[i - 1].liters, 1)} لتر`, 22);
        }
        if (f.full && prevFull) {
          const km = f.odometer - prevFull.odometer;
          if (km >= 60) {
            const k0 = dayKey(prevFull.date), k1 = dayKey(f.date);
            const tr = trips.filter(t => t.date > k0 && t.date <= k1);
            const tripKm = sum(tr, t => t.actualKm), expTrips = sum(tr, t => t.expectedL);
            const unacc = Math.max(0, km - tripKm);
            const expected = expTrips + unacc * v.baseL100 / 100;
            const ratio = expected ? f.liters / expected : 1;
            intervals.push({ fillId: f.id, vehicleId: v.id, date: f.date, km, liters: f.liters, expected, l100: f.liters / km * 100, expL100: expected / km * 100, ratio, unacc });
            if (ratio > 1.30) add('consumption', 'high', `الاستهلاك الفعلي ${num(f.liters / km * 100, 1)} ل/100كم مقابل المتوقع ${num(expected / km * 100, 1)} (زيادة ${num((ratio - 1) * 100)}%) — اشتباه تسريب/سرقة`, 45, { lossL: f.liters - expected, ratio });
            else if (ratio > 1.18) add('consumption', 'medium', `استهلاك أعلى من المتوقع بنسبة ${num((ratio - 1) * 100)}% (${num(f.liters / km * 100, 1)} مقابل ${num(expected / km * 100, 1)} ل/100كم)`, 26, { lossL: f.liters - expected, ratio });
            if (unacc > 40 && unacc / km > 0.2) add('private', 'medium', `مسافة غير موثقة بالرحلات ${num(unacc)} كم (${num(unacc / km * 100)}% من المسافة) — استخدام شخصي محتمل`, 24, { lossL: unacc * v.baseL100 / 100 });
          }
        }
        if (f.full) prevFull = f;
      });
    });
    findings.sort((a, b) => new Date(b.date) - new Date(a.date));
    return { findings, intervals };
  }
  /* أحداث المراقبة (GPS وحساس الوقود): النقاط حسب النوع */
  const EVT = {
    unauthorized_stop: { t: 'توقف غير مصرّح', score: 9, ic: 'pin' }, deviation: { t: 'خروج عن المسار', score: 7, ic: 'route' }, speeding: { t: 'تجاوز السرعة', score: 5, ic: 'gauge' },
    offhours: { t: 'حركة خارج الدوام', score: 14, ic: 'clock' }, fuel_drop: { t: 'انخفاض مفاجئ بالوقود (سحب)', score: 38, ic: 'fuel' }, delivery_unverified: { t: 'تسليم غير موثق بالموقع', score: 7, ic: 'check' }
  };
  function riskScores(db, an, days = 90) {
    const since = Date.now() - days * 864e5, out = {};
    db.vehicles.forEach(v => {
      const fs = an.findings.filter(f => f.vehicleId === v.id && new Date(f.date) >= since && db.reviews[f.id] !== 'dismissed');
      const ev = (db.events || []).filter(e => e.vehicleId === v.id && new Date(e.date) >= since && db.reviews[e.id] !== 'dismissed');
      const raw = sum(fs, f => f.score) + sum(ev, e => (EVT[e.type] || { score: 5 }).score);
      out[v.id] = { score: clamp(Math.round(raw / 9), 0, 100), count: fs.length + ev.length, lossL: sum(fs, f => f.lossL || 0) + sum(ev, e => e.liters || 0), lossMoney: sum(fs, f => f.lossMoney || 0) };
    });
    return out;
  }
  /* التزام المندوبين بالمراقبة */
  function monitorStats(db, days = 30) {
    const since = Date.now() - days * 864e5;
    return db.users.filter(u => u.role === 'driver').map(u => {
      const ev = (db.events || []).filter(e => e.driverId === u.id && new Date(e.date) >= since && db.reviews[e.id] !== 'dismissed');
      const by = t => ev.filter(e => e.type === t);
      const stops = db.trips.filter(t => t.driverId === u.id && new Date(t.date) >= since).flatMap(t => t.stops.filter(s => s.done));
      const verified = stops.filter(s => s.verified !== false).length;
      const pen = sum(ev, e => (EVT[e.type] || { score: 5 }).score * (e.severity === 'high' ? 1.4 : 1));
      return { user: u, events: ev, high: ev.filter(e => e.severity === 'high').length, speeding: by('speeding').length, stopMin: sum(by('unauthorized_stop'), e => e.minutes || 0), deviationKm: sum(by('deviation'), e => e.km || 0),
        fuelDropL: sum(by('fuel_drop'), e => e.liters || 0), offhours: by('offhours').length, unverified: by('delivery_unverified').length, stopsTotal: stops.length, verifiedPct: stops.length ? verified / stops.length * 100 : 100,
        score: clamp(Math.round(100 - pen * 0.25), 0, 100) };
    }).sort((a, b) => b.score - a.score);
  }
  const riskLevel = s => s >= 60 ? ['high', 'خطر مرتفع', 'b-danger'] : s >= 30 ? ['medium', 'يحتاج مراقبة', 'b-warn'] : ['low', 'طبيعي', 'b-ok'];

  /* ---------- السلاسل الشهرية والتنبؤ (انحدار خطي) ---------- */
  function monthlySeries(db) {
    const m = {};
    const get = k => m[k] || (m[k] = { key: k, label: monthLabel(k), liters: 0, cost: 0, km: 0, fills: 0, trips: 0, byVehicle: {} });
    db.fillings.forEach(f => { const o = get(monthKey(f.date)); o.liters += f.liters; o.cost += f.liters * f.pricePerL; o.fills++; o.byVehicle[f.vehicleId] = (o.byVehicle[f.vehicleId] || 0) + f.liters * f.pricePerL; });
    db.trips.filter(t => t.status === 'done').forEach(t => { const o = get(monthKey(t.date)); o.km += t.actualKm; o.trips++; });
    return Object.values(m).sort((a, b) => a.key.localeCompare(b.key));
  }
  function linreg(ys) {
    const n = ys.length, xs = ys.map((_, i) => i);
    if (n < 2) return { slope: 0, intercept: ys[0] || 0, r2: 0, se: 0, predict: () => ys[0] || 0 };
    const mx = avg(xs), my = avg(ys);
    const sxx = sum(xs, x => (x - mx) ** 2), sxy = xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0);
    const slope = sxx ? sxy / sxx : 0, intercept = my - slope * mx;
    const pred = x => intercept + slope * x;
    const ssRes = ys.reduce((s, y, i) => s + (y - pred(i)) ** 2, 0), ssTot = sum(ys, y => (y - my) ** 2);
    return { slope, intercept, r2: ssTot ? 1 - ssRes / ssTot : 0, se: Math.sqrt(ssRes / Math.max(1, n - 2)), predict: pred };
  }
  function forecast(db, horizon = 3, window = 6) {
    const cur = monthKey(new Date());
    const full = monthlySeries(db).filter(s => s.key < cur).slice(-window);
    const reg = linreg(full.map(s => s.cost));
    const regKm = linreg(full.map(s => s.km));
    const regL = linreg(full.map(s => s.liters));
    const last = full[full.length - 1];
    const preds = [];
    let [y, mo] = last ? last.key.split('-').map(Number) : [new Date().getFullYear(), new Date().getMonth()];
    for (let i = 1; i <= horizon; i++) {
      mo++; if (mo > 12) { mo = 1; y++; }
      const k = `${y}-${pad(mo)}`, x = full.length - 1 + i;
      const v = Math.max(0, reg.predict(x));
      preds.push({ key: k, label: monthLabel(k), value: v, lo: Math.max(0, v - 1.5 * reg.se), hi: v + 1.5 * reg.se, liters: Math.max(0, regL.predict(x)), km: Math.max(0, regKm.predict(x)) });
    }
    // توقع كل مركبة
    const perVehicle = db.vehicles.map(v => {
      const ys = full.map(s => s.byVehicle[v.id] || 0);
      const r = linreg(ys);
      return { vehicle: v, last: ys[ys.length - 1] || 0, next: Math.max(0, r.predict(ys.length)), slope: r.slope };
    });
    // الشهر الحالي
    const now = new Date(), dim = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const curS = monthlySeries(db).find(s => s.key === cur);
    const projected = curS ? curS.cost / Math.max(now.getDate(), 1) * dim : 0;
    return { history: full, reg, preds, perVehicle, current: curS, projected, budget: db.settings.monthlyBudget,
      trendPct: full.length && reg.predict(0) ? reg.slope / avg(full, s => s.cost) * 100 : 0 };
  }

  /* ---------- الصيانة الوقائية ---------- */
  const MAINT_TASKS = [
    { key: 'oil', name: 'تغيير زيت المحرك والفلتر', km: 7000, months: 6, cost: 65000 },
    { key: 'air', name: 'فلتر الهواء', km: 15000, months: 12, cost: 25000 },
    { key: 'fuelf', name: 'فلتر الوقود', km: 20000, months: 12, cost: 35000 },
    { key: 'tire', name: 'فحص وتدوير الإطارات', km: 10000, months: 6, cost: 30000 },
    { key: 'brake', name: 'فحص الفرامل', km: 30000, months: 18, cost: 120000 },
    { key: 'coolant', name: 'سائل تبريد المحرك', km: 40000, months: 24, cost: 45000 },
    { key: 'battery', name: 'فحص البطارية', km: 0, months: 12, cost: 20000 },
    { key: 'fridge', name: 'صيانة وحدة التبريد (البراد)', km: 15000, months: 6, cost: 150000, onlyFridge: true },
    { key: 'insp', name: 'الفحص الدوري', km: 0, months: 12, cost: 40000 }
  ];
  function maintenance(db) {
    const out = [];
    db.vehicles.forEach(v => {
      MAINT_TASKS.filter(t => !t.onlyFridge || v.hasFridge).forEach(t => {
        const recs = db.maintenance.filter(r => r.vehicleId === v.id && r.taskKey === t.key).sort((a, b) => new Date(b.date) - new Date(a.date));
        const last = recs[0] || { date: v.createdAt, km: v.startOdometer };
        const usedKm = v.odometer - last.km, usedDays = daysBetween(last.date, new Date());
        const pK = t.km ? usedKm / t.km : 0, pD = t.months ? usedDays / (t.months * 30.4) : 0;
        const pct = Math.max(pK, pD);
        out.push({ vehicle: v, task: t, last, usedKm, usedDays, pct, leftKm: t.km ? t.km - usedKm : null, leftDays: Math.round(t.months * 30.4 - usedDays),
          state: pct >= 1 ? 'overdue' : pct >= 0.85 ? 'soon' : 'ok' });
      });
    });
    return out;
  }
  function smartHints(db, an) {
    const hints = [];
    db.vehicles.forEach(v => {
      const iv = an.intervals.filter(i => i.vehicleId === v.id).slice(-3);
      if (iv.length < 2) return;
      const r = avg(iv, i => i.ratio);
      if (r > 1.10 && r < 1.4) {
        const air = db.maintenance.filter(m => m.vehicleId === v.id && m.taskKey === 'air').sort((a, b) => new Date(b.date) - new Date(a.date))[0];
        hints.push({ vehicle: v, text: `استهلاك ${v.plate} أعلى من المتوقع بنحو ${num((r - 1) * 100)}% في آخر تعبئات — افحص ضغط الإطارات وفلتر الهواء${air ? '' : ' (لا يوجد سجل صيانة له)'} والبواجي/البخاخات.` });
      }
    });
    return hints;
  }

  /* ---------- أداء السائقين ---------- */
  function driverStats(db, an, days = 30) {
    const since = dayKey(Date.now() - days * 864e5);
    return db.users.filter(u => u.role === 'driver').map(u => {
      const tr = db.trips.filter(t => t.driverId === u.id && t.status === 'done' && t.date >= since);
      const km = sum(tr, t => t.actualKm), planned = sum(tr, t => t.plannedKm);
      const exp = sum(tr, t => t.expectedL), act = sum(tr, t => t.actualL);
      const ratio = exp ? act / exp : 1, dev = planned ? Math.max(0, km / planned - 1) : 0;
      const fnd = an.findings.filter(f => f.driverId === u.id && f.date >= since && db.reviews[f.id] !== 'dismissed');
      const score = clamp(Math.round(100 - clamp((ratio - 1) * 160, 0, 40) - clamp(dev * 120, 0, 25) - Math.min(fnd.length * 6, 30)), 0, 100);
      return { user: u, trips: tr.length, km, planned, ratio, dev, findings: fnd.length, score, cost: sum(tr, t => t.actualL * (t.price || 0)), wasteKm: Math.max(0, km - planned) };
    }).sort((a, b) => b.score - a.score);
  }

  /* ---------- التقارير ---------- */
  function report(db, from, to) {
    const inR = d => { const k = dayKey(d); return k >= from && k <= to; };
    const fills = db.fillings.filter(f => inR(f.date)).sort((a, b) => new Date(a.date) - new Date(b.date));
    const trips = db.trips.filter(t => inR(t.date) && t.status === 'done');
    const an = analyze(db);
    const fnd = an.findings.filter(f => inR(f.date));
    const liters = sum(fills, f => f.liters), cost = sum(fills, f => f.liters * f.pricePerL), km = sum(trips, t => t.actualKm);
    const byVehicle = db.vehicles.map(v => {
      const fv = fills.filter(f => f.vehicleId === v.id), tv = trips.filter(t => t.vehicleId === v.id);
      const l = sum(fv, f => f.liters), c = sum(fv, f => f.liters * f.pricePerL), k = sum(tv, t => t.actualKm);
      return { vehicle: v, liters: l, cost: c, km: k, trips: tv.length, l100: k ? sum(tv, t => t.expectedL) / k * 100 : 0, expected: sum(tv, t => t.expectedL), allowance: sum(tv, t => t.allowance), actualCost: sum(tv, t => t.actualL * (t.price || 0)) };
    }).filter(r => r.liters || r.km);
    const byDriver = db.users.filter(u => u.role === 'driver').map(u => {
      const fd = fills.filter(f => f.driverId === u.id), td = trips.filter(t => t.driverId === u.id);
      return { user: u, liters: sum(fd, f => f.liters), cost: sum(fd, f => f.liters * f.pricePerL), km: sum(td, t => t.actualKm), trips: td.length, allowance: sum(td, t => t.allowance), actualCost: sum(td, t => t.actualL * (t.price || 0)) };
    }).filter(r => r.liters || r.km);
    const maintCost = sum(db.maintenance.filter(m => inR(m.date)), m => m.cost);
    return { from, to, fills, trips, findings: fnd, liters, cost, km, tripCount: trips.length, l100: km ? sum(trips, t => t.expectedL) / km * 100 : 0,
      costPerKm: km ? cost / km : 0, allowance: sum(trips, t => t.allowance), actualCost: sum(trips, t => t.actualL * (t.price || 0)),
      plannedKm: sum(trips, t => t.plannedKm), wasteKm: Math.max(0, km - sum(trips, t => t.plannedKm)), byVehicle, byDriver, maintCost };
  }

  /* ---------- المساعد الذكي (محرك قواعد محلي) ---------- */
  const norm = s => String(s).toLowerCase().replace(/[ً-ْـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي');
  const has = (q, ...ws) => ws.some(w => q.includes(norm(w)));
  function table(head, rows) { return `<table><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`; }

  function assistant(raw, db) {
    const q = norm(raw), today = dayKey(new Date()), month0 = today.slice(0, 7) + '-01';
    const an = analyze(db), risks = riskScores(db, an);
    // مركبة محددة
    const digits = (q.match(/\d{4,5}/) || [])[0];
    const veh = digits && db.vehicles.find(v => v.plate.includes(digits));
    if (veh) {
      const r = report(db, dayKey(Date.now() - 30 * 864e5), today).byVehicle.find(x => x.vehicle.id === veh.id);
      const rk = risks[veh.id], lv = riskLevel(rk.score);
      return `<b>${esc(veh.plate)}</b> — ${esc(veh.brand)} ${esc(veh.model)} (${veh.fuelType})<ul><li>العداد: <b>${num(veh.odometer)}</b> كم</li><li>آخر 30 يوم: <b>${num(r?.liters || 0)}</b> لتر بكلفة <b>${money(r?.cost || 0)}</b> وقطعت <b>${num(r?.km || 0)}</b> كم</li><li>مؤشر المخاطر: <b>${rk.score}/100</b> (${lv[1]})</li><li>${veh.hasFridge ? 'مزوّدة ببراد ❄️' : 'بدون براد'}</li></ul>`;
    }
    if (has(q, 'مرحبا', 'هلا', 'السلام', 'اهلا', 'شلونك', 'هاي')) return 'هلا بيك! 👋 أني مساعد FuelGuard. اسألني عن تقرير اليوم أو الشهر، أكثر مركبة تصرف، التلاعب بالوقود، ميزانية الشهر الجاي، الصيانة، أو أفضل سائق.';
    if (has(q, 'سعر', 'بنزين', 'كم لتر بالف', '400')) return `⛽ سعر اللتر المعتمد <b>${num(db.settings.prices.بنزين || 400)} د.ع</b> لكل أنواع الوقود، وتحدده الإدارة فقط؛ السائق لا يستطيع تغييره، وأي إيصال لا يطابق (اللترات × السعر) يُسجَّل كمخالفة.`;
    if (has(q, 'مراقب', 'مندوب', 'توقف', 'سرعه', 'انحراف', 'gps', 'موقع')) {
      const st = monitorStats(db, 7), evs = (db.events || []).filter(e => Date.now() - new Date(e.date) < 7 * 864e5 && db.reviews[e.id] !== 'dismissed');
      if (!st.length) return 'ما كو بيانات مراقبة بعد.';
      return `📡 خلال آخر 7 أيام سُجلت <b>${evs.length}</b> مخالفة سلوكية (توقف غير مصرّح، انحراف، سرعة، سحب وقود، خارج الدوام).` + table(['المندوب', 'الالتزام', 'مخالفات'], st.slice().sort((a, b) => a.score - b.score).map(x => [esc(x.user.name), x.score + '/100', x.events.length])) + '<small>التفاصيل والخريطة في صفحة «مراقبة المندوبين».</small>';
    }
    if (has(q, 'تلاعب', 'سرق', 'مشبوه', 'شبهه', 'هدر', 'تسريب', 'احتيال')) {
      const list = an.findings.filter(f => db.reviews[f.id] !== 'dismissed' && f.severity !== 'low').slice(0, 5);
      const loss = sum(Object.values(risks), r => r.lossL);
      const rows = Object.entries(risks).filter(([, r]) => r.score >= 30).sort((a, b) => b[1].score - a[1].score);
      if (!rows.length) return '✅ ما كو مركبات بمستوى خطر مرتفع حالياً. كل المؤشرات ضمن الطبيعي.';
      return `🔎 رصدت <b>${an.findings.filter(f => db.reviews[f.id] !== 'dismissed').length}</b> حالة، والفاقد المحتمل بآخر 90 يوم حوالي <b>${num(loss)}</b> لتر.<br>المركبات الأخطر:` +
        table(['المركبة', 'الخطر', 'حالات'], rows.map(([id, r]) => [esc(db.vehicles.find(v => v.id === id).plate), `${r.score}/100`, r.count])) +
        `أبرز حالة: ${list[0] ? esc(list[0].message) : '—'}<br><small>افتح صفحة «كشف التلاعب» للتفاصيل.</small>`;
    }
    if (has(q, 'ميزاني', 'توقع', 'تنبا', 'تنبؤ', 'القادم', 'الجاي', 'المستقبل')) {
      const f = forecast(db);
      const n = f.preds[0], over = f.budget && n.value > f.budget;
      return `📈 حسب الانحدار الخطي لآخر ${f.history.length} أشهر، التوقع لشهر <b>${n.label}</b>: <b>${money(n.value)}</b> (المدى ${money(n.lo)} – ${money(n.hi)}).<br>الاتجاه: ${f.reg.slope >= 0 ? 'ارتفاع' : 'انخفاض'} بمعدل <b>${money(Math.abs(f.reg.slope))}</b> شهرياً — دقة النموذج R² = ${num(f.reg.r2, 2)}.<br>${over ? `⚠️ يتجاوز الميزانية المحددة (${money(f.budget)}) بمقدار ${money(n.value - f.budget)}.` : `✅ ضمن الميزانية المحددة (${money(f.budget)}).`}`;
    }
    if (has(q, 'صيانه', 'زيت', 'فحص', 'تصليح', 'صيانة')) {
      const m = maintenance(db).filter(x => x.state !== 'ok').sort((a, b) => b.pct - a.pct).slice(0, 6);
      if (!m.length) return '✅ كل المركبات ضمن مواعيد الصيانة.';
      return `🛠️ مهام صيانة تحتاج انتباه (${m.length}):` + table(['المركبة', 'المهمة', 'الحالة'], m.map(x => [esc(x.vehicle.plate), esc(x.task.name), x.state === 'overdue' ? '🔴 متأخرة' : '🟠 قريبة']));
    }
    if (has(q, 'براد', 'تبريد', 'ثلاجه', 'لحوم')) {
      const fr = db.vehicles.filter(v => v.hasFridge), st = db.settings;
      const ex = fr[0] ? expectedFuel(fr[0], { km: 80, loadKg: fr[0].maxLoadKg * 0.7, fridgeOn: true, stops: 10, traffic: 'medium' }, st) : null;
      return `❄️ عندك <b>${fr.length}</b> مركبات ببراد. تشغيل البراد يستهلك تقريباً <b>${num(st.fridgeLph, 1)}</b> لتر/ساعة.${ex ? `<br>مثال: رحلة 80 كم و10 توقفات تكلف إضافة <b>${num(ex.fridge, 1)}</b> لتر (≈ ${money(ex.fridge * priceOf(fr[0], st))}) عند تشغيل البراد.` : ''}<br>💡 أطفئ البراد في الرحلات الجافة أو عند التوقف الطويل لتوفير الوقود، وشغّله فقط للمواد المبرّدة (لحوم، ألبان). جرّب «حاسبة الوقود».`;
    }
    if (has(q, 'سائق', 'سواق', 'افضل', 'ترتيب', 'مندوب')) {
      const d = driverStats(db, an);
      return '🏆 ترتيب السائقين آخر 30 يوم (كفاءة القيادة):' + table(['السائق', 'النقاط', 'رحلات', 'كم'], d.slice(0, 6).map((x, i) => [`${['🥇', '🥈', '🥉'][i] || ''} ${esc(x.user.name)}`, `<b>${x.score}</b>`, x.trips, num(x.km)]));
    }
    if (has(q, 'اكثر', 'اعلى', 'اغلى') && has(q, 'استهلاك', 'صرف', 'مركب', 'وقود', 'سياره', 'تكلف')) {
      const r = report(db, month0, today).byVehicle.sort((a, b) => b.cost - a.cost);
      return `⛽ أعلى المركبات كلفة هذا الشهر:` + table(['المركبة', 'لتر', 'الكلفة'], r.slice(0, 5).map(x => [esc(x.vehicle.plate), num(x.liters), money(x.cost)]));
    }
    if (has(q, 'نصيح', 'وفر', 'توفير', 'تقليل', 'اقلل')) {
      const w = report(db, month0, today);
      return `💡 نصائح مبنية على بياناتك:<ul><li>هدر المسافة هذا الشهر: <b>${num(w.wasteKm)}</b> كم ≈ ${money(w.wasteKm * w.costPerKm)} — استخدم «تحسين المسار» قبل خروج السائق.</li><li>أطفئ البراد بالتوقفات الطويلة والمواد غير المبردة.</li><li>وزّع الحمولة بذكاء: كل زيادة بالوزن ترفع الاستهلاك حتى ${num(db.settings.loadPenalty * 100)}% عند الحمل الكامل.</li><li>راجع المركبات ذات الخطر المرتفع في «كشف التلاعب».</li><li>التزم بجدول الصيانة؛ المحرك المهمل يصرف أكثر.</li></ul>`;
    }
    if (has(q, 'سعر', 'اسعار')) {
      return '💰 أسعار الوقود المعتمدة:' + table(['النوع', 'السعر/لتر'], Object.entries(db.settings.prices).map(([k, v]) => [k, money(v)]));
    }
    if (has(q, 'اليوم', 'يومي', 'يوميه')) {
      const r = report(db, today, today);
      return `📅 <b>تقرير اليوم (${fmtDate(new Date())})</b><ul><li>الرحلات المنجزة: <b>${r.tripCount}</b> — المسافة: <b>${num(r.km)}</b> كم</li><li>الوقود المعبأ: <b>${num(r.liters, 1)}</b> لتر بكلفة <b>${money(r.cost)}</b></li><li>مخصصات صُرفت: <b>${money(r.allowance)}</b></li><li>تنبيهات اليوم: <b>${r.findings.length}</b></li></ul>${db.trips.filter(t => t.date === today && t.status !== 'done').length ? `🚚 توجد <b>${db.trips.filter(t => t.date === today && t.status !== 'done').length}</b> رحلات قيد التنفيذ.` : ''}`;
    }
    if (has(q, 'شهر', 'شهري', 'شهريه', 'تقرير')) {
      const nw = new Date(), r = report(db, month0, today), prev = report(db, dayKey(new Date(nw.getFullYear(), nw.getMonth() - 1, 1)), dayKey(new Date(nw.getFullYear(), nw.getMonth() - 1, Math.min(nw.getDate(), 28))));
      const ch = prev.cost ? (r.cost / prev.cost - 1) * 100 : 0;
      return `🗓️ <b>تقرير الشهر الحالي (حتى اليوم)</b><ul><li>إجمالي الوقود: <b>${num(r.liters)}</b> لتر — <b>${money(r.cost)}</b></li><li>المسافة: <b>${num(r.km)}</b> كم — كلفة الكم: <b>${num(r.costPerKm)}</b> د.ع</li><li>الرحلات: <b>${r.tripCount}</b></li><li>مخصصات مقابل فعلي: <b>${money(r.allowance)}</b> / <b>${money(r.actualCost)}</b></li><li>هدر المسافة: <b>${num(r.wasteKm)}</b> كم</li><li>مقارنة بنفس الفترة من الشهر السابق: ${prev.cost ? `<b>${ch >= 0 ? '+' : ''}${num(ch)}%</b>` : '—'}</li></ul>`;
    }
    return 'ما فهمت سؤالك 100% 🤔 جرّب مثلاً: «تقرير اليوم»، «تقرير الشهر»، «أكثر مركبة تصرف»، «في تلاعب؟»، «ميزانية الشهر القادم»، «الصيانة»، «أفضل سائق»، أو اكتب رقم لوحة مركبة.';
  }

  return { planTrip, EVT, monitorStats, MONTHS, HOTSPOTS, trafficAt, avgTraffic, congestion, tripTraffic, trafficLevelOf, trafficLabel, trafficColor, TRAFFIC_AR, SEV, MAINT_TASKS, num, money, pad, dayKey, monthKey, monthLabel, fmtDate, fmtDT, sum, avg, clamp, esc, daysBetween,
    expectedFuel, priceOf, allowance, haversine, tourKm, optimizeRoute, analyze, riskScores, riskLevel, monthlySeries, linreg, forecast, maintenance, smartHints, driverStats, report, assistant };
})();
