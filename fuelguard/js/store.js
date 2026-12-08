/* ============================================================
   Store — التخزين المحلي (localStorage) + بيانات تجريبية واقعية
   ملاحظة: هذا نموذج أولي يعمل بالمتصفح. بالإنتاج تُستبدل هذه الطبقة
   بخادم وقاعدة بيانات وتشفير كلمات المرور (bcrypt) من جهة الخادم.
   ============================================================ */
const Store = (() => {
  const KEY = 'fuelguard_db_v1', SESSION = 'fuelguard_session_v1';
  const E = Engine;
  let db = null;

  /* تجزئة بسيطة لكلمات المرور (للعرض التجريبي فقط) */
  function hashPw(pw, salt = '') {
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57; const s = salt + '|' + pw + '|fg';
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  }
  const uid = p => p + Math.random().toString(36).slice(2, 8);

  const DEPOT = { name: 'مستودع الشركة — الزعفرانية', lat: 33.2528, lng: 44.5042 };
  const ROUTES = [
    { name: 'خط الكرخ', stops: [['سوبرماركت النور — المنصور', 33.3150, 44.3480], ['مطعم دجلة — اليرموك', 33.3050, 44.3330], ['مخبز السلام — الحرية', 33.3750, 44.3250], ['بقالة الرافدين — الكاظمية', 33.3800, 44.3400], ['كافتيريا الجسر — العامرية', 33.3000, 44.2900], ['مجمع الخير — البياع', 33.2750, 44.3000], ['ملحمة بغداد — الشعلة', 33.3880, 44.3050]] },
    { name: 'خط الرصافة', stops: [['هايبر المدينة — الكرادة', 33.3000, 44.4300], ['مطعم الفرات — زيونة', 33.3300, 44.4550], ['فندق الرشيد — الغدير', 33.3350, 44.4800], ['سوق الصدر المركزي', 33.3850, 44.4650], ['مخبز الأعظمية', 33.3680, 44.3750], ['بقالة الشعب', 33.3900, 44.4350], ['ملحمة الكرادة داخل', 33.3020, 44.4180], ['مجمع الأمين', 33.3100, 44.4900]] },
    { name: 'خط الجنوب', stops: [['سوبرماركت الدورة', 33.2400, 44.4000], ['مخزن الحي — السيدية', 33.2570, 44.3350], ['مطعم الزعفرانية', 33.2500, 44.5100], ['بقالة المعالف', 33.2900, 44.3800], ['مول الجادرية', 33.2800, 44.3750], ['مخبز بغداد الجديدة', 33.3250, 44.5000]] },
    { name: 'خط الشمال', stops: [['مخبز الكاظمية', 33.3810, 44.3390], ['كافتيريا الأعظمية', 33.3700, 44.3700], ['بقالة الشعب', 33.3900, 44.4350], ['سوق الصدر المركزي', 33.3850, 44.4650], ['سوبرماركت الحرية', 33.3720, 44.3200], ['ملحمة الشعلة', 33.3880, 44.3050]] }
  ];

  function seed() {
    let s = 20261208; const rnd = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    const rr = (a, b) => a + rnd() * (b - a), ri = (a, b) => Math.floor(rr(a, b + 1)), pick = a => a[Math.floor(rnd() * a.length)], gauss = () => (rnd() + rnd() + rnd() - 1.5) / 0.5;
    const settings = {
      company: 'شركة الأمل للمواد الغذائية', depot: DEPOT, monthlyBudget: 0,
      prices: { 'بنزين عادي': 450, 'بنزين محسن': 650, 'بنزين سوبر': 850, 'ديزل': 450, 'غاز': 300 },
      loadPenalty: 0.30, fridgeLph: 0.9, stopLiters: 0.12, safetyMargin: 0.05, roundTo: 250, roadFactor: 1.3
    };
    const mkUser = (name, email, role) => ({ id: uid('u'), name, email, role, active: true, passHash: hashPw('123456', email), createdAt: new Date().toISOString() });
    const users = [mkUser('أحمد الربيعي', 'admin@demo.com', 'admin'), mkUser('سارة الجبوري', 'manager@demo.com', 'manager')];
    ['علي حسين', 'حيدر كريم', 'مصطفى جاسم', 'عمر سعدون', 'كرار فاضل', 'يوسف نبيل'].forEach((n, i) => users.push(mkUser(n, `driver${i + 1}@demo.com`, 'driver')));
    const drivers = users.filter(u => u.role === 'driver');

    const vdefs = [
      ['بغداد 41253 أ', 'هيونداي', 'HD78', 2019, 'ديزل', 100, 14.0, 3500, true],
      ['بغداد 38840 ب', 'كيا', 'بونغو K2700', 2020, 'ديزل', 65, 11.0, 1200, true],
      ['بغداد 22917 ج', 'ايسوزو', 'NPR', 2018, 'ديزل', 100, 15.0, 4000, false],
      ['بغداد 55102 د', 'تويوتا', 'هايلكس', 2021, 'بنزين محسن', 80, 12.0, 1000, false],
      ['بغداد 60311 هـ', 'ميتسوبيشي', 'L300', 2017, 'بنزين عادي', 60, 11.5, 1000, true],
      ['بغداد 71488 و', 'هيونداي', 'H100', 2022, 'ديزل', 65, 9.5, 1100, true]
    ];
    const DAYS = 185, now = new Date(), todayKey = E.dayKey(now);
    const vehicles = vdefs.map((d, i) => ({
      id: 'v' + (i + 1), plate: d[0], brand: d[1], model: d[2], year: d[3], fuelType: d[4], tankCap: d[5], baseL100: d[6], maxLoadKg: d[7], hasFridge: d[8],
      driverId: drivers[i].id, startOdometer: ri(48000, 150000), odometer: 0, fuelLevel: 0, status: 'active', createdAt: new Date(now - (DAYS + 15) * 864e5).toISOString(), gps: ''
    }));
    const eff = [1.0, 1.02, 0.99, 1.03, 1.0, 0.98], devMax = [0.06, 0.05, 0.22, 0.07, 0.15, 0.05];
    const stations = ['محطة الأمل', 'محطة الرافدين', 'محطة النصر', 'محطة الزعفرانية', 'محطة دجلة'];
    const fillings = [], trips = [];
    const at = (daysAgo, h, m) => { const d = new Date(now); d.setDate(d.getDate() - daysAgo); d.setHours(h, m, 0, 0); return d; };
    const today = { active: { v1: 3, v2: 2, v5: 4 }, planned: ['v4'], done: ['v3', 'v6'] };

    vehicles.forEach((v, vi) => {
      let odo = v.startOdometer, level = v.tankCap * rr(0.5, 0.9), lastFillIdx = -1, prevFillOdo = odo;
      const price = settings.prices[v.fuelType];
      for (let d = DAYS; d >= 0; d--) {
        const date = at(d, 12, 0), key = E.dayKey(date);
        if (d === 0 && (today.active[v.id] || today.planned.includes(v.id))) continue;
        const prog = (DAYS - d) / DAYS, fri = date.getDay() === 5;
        const doTrip = !fri && (d === 0 ? true : rnd() < 0.68 + 0.18 * prog);
        if (doTrip) {
          const stopsN = ri(6, 14), km = Math.round(ri(40, 125) * (1 + 0.08 * prog) * (v.maxLoadKg > 3000 ? 1.15 : 1));
          const loadKg = Math.round(v.maxLoadKg * rr(0.35, 0.95)), fridgeOn = v.hasFridge && rnd() < 0.6, traffic = pick(['low', 'medium', 'medium', 'high']);
          const hours = +(km / 28 + stopsN * 0.2).toFixed(1);
          const exp = E.expectedFuel(v, { km, loadKg, fridgeOn, hours, stops: stopsN, traffic }, settings).total;
          const actualL = +(exp * eff[vi] * (1 + gauss() * 0.035)).toFixed(1);
          const plannedKm = Math.round(km / (1 + rr(0, devMax[vi])));
          const allow = E.allowance(E.expectedFuel(v, { km: plannedKm, loadKg, fridgeOn, hours, stops: stopsN, traffic }, settings).total, price, settings);
          trips.push({ id: uid('t'), date: key, vehicleId: v.id, driverId: v.driverId, routeName: pick(ROUTES).name, stopCount: stopsN, stops: [], plannedKm, actualKm: km, loadKg, fridgeOn, traffic, hours,
            expectedL: +exp.toFixed(1), actualL, price, allowance: allow, status: 'done' });
          odo += km; level -= actualL;
        }
        if (vi === 1 && rnd() < 0.2) { const pk = ri(25, 70); odo += pk; level -= pk * v.baseL100 / 100 * 1.1; }
        if (level < v.tankCap * 0.3) {
          let pump = v.tankCap - level, liters = pump, pr = price, when = d === 0 ? new Date(now - 36e5) : at(d, ri(16, 19), ri(0, 59));
          if (vi === 2 && d < 110 && rnd() < 0.85) liters = pump * rr(1.2, 1.32);
          if (vi === 4 && rnd() < 0.4) pr = Math.round(price * rr(1.2, 1.3) / 5) * 5;
          if (vi === 5 && d >= 24 && d <= 28 && !fillings.some(f => f.flag === 'ov')) { liters = v.tankCap * 1.22; when = at(d, 23, 40); }
          fillings.push({ id: uid('f'), vehicleId: v.id, driverId: v.driverId, date: when.toISOString(), liters: +liters.toFixed(1), pricePerL: pr, odometer: odo, full: true, station: pick(stations), note: '', flag: (vi === 5 && liters > v.tankCap) ? 'ov' : undefined });
          level = v.tankCap;
          if (vi === 3 && d >= 10 && d <= 14 && !fillings.some(f => f.flag === 'dbl')) {
            fillings.push({ id: uid('f'), vehicleId: v.id, driverId: v.driverId, date: new Date(when.getTime() + 2.5 * 36e5).toISOString(), liters: 38, pricePerL: price, odometer: odo + 3, full: false, station: pick(stations), note: '', flag: 'dbl' });
          }
        }
      }
      v.odometer = odo; v.fuelLevel = Math.max(level, v.tankCap * 0.15);
    });
    fillings.forEach(f => delete f.flag);

    /* رحلات اليوم الجارية والمخططة */
    const routeObjs = ROUTES.map((r, i) => ({ id: 'r' + (i + 1), name: r.name, depot: DEPOT, stops: r.stops.map((s, j) => ({ id: `r${i + 1}s${j}`, name: s[0], lat: s[1], lng: s[2] })), vehicleId: '' }));
    const mkToday = (v, route, doneN, status) => {
      const ordered = E.optimizeRoute(DEPOT, route.stops, settings).order;
      const stops = ordered.map((s, j) => ({ ...s, done: j < doneN, doneAt: j < doneN ? new Date(now - (doneN - j) * 40 * 6e4).toISOString() : null }));
      const loadKg = Math.round(v.maxLoadKg * rr(0.6, 0.9)), fridgeOn = v.hasFridge, traffic = 'medium';
      const plannedKm = Math.round(E.tourKm(DEPOT, stops, settings));
      const ex = E.expectedFuel(v, { km: plannedKm, loadKg, fridgeOn, stops: stops.length, traffic }, settings);
      const doneKm = stops.slice(0, doneN).length ? Math.round(E.tourKm(DEPOT, stops.slice(0, doneN), settings, false) * 1.04) : 0;
      return { id: uid('t'), date: todayKey, vehicleId: v.id, driverId: v.driverId, routeName: route.name, routeId: route.id, stopCount: stops.length, stops, plannedKm, actualKm: doneKm, loadKg, fridgeOn, traffic, hours: +ex.hours.toFixed(1),
        expectedL: +ex.total.toFixed(1), actualL: +(doneKm * v.baseL100 / 100 * 1.1).toFixed(1), price: settings.prices[v.fuelType], allowance: E.allowance(ex.total, settings.prices[v.fuelType], settings), status };
    };
    Object.entries(today.active).forEach(([vid, n], i) => { const v = vehicles.find(x => x.id === vid); trips.push(mkToday(v, routeObjs[i % 4], n, 'active')); routeObjs[i % 4].vehicleId = vid; });
    today.planned.forEach(vid => { const v = vehicles.find(x => x.id === vid); trips.push(mkToday(v, routeObjs[3], 0, 'planned')); routeObjs[3].vehicleId = vid; });

    /* الصيانة */
    const maintenance = [], over = { 'v1:oil': 1.12, 'v2:tire': 0.92, 'v3:air': 1.06, 'v4:brake': 0.9, 'v5:fridge': 1.08, 'v6:oil': 0.95, 'v1:battery': 0.9 };
    vehicles.forEach(v => E.MAINT_TASKS.filter(t => !t.onlyFridge || v.hasFridge).forEach(t => {
      const frac = over[v.id + ':' + t.key] ?? rr(0.15, 0.72);
      const km = t.km ? Math.round(v.odometer - frac * t.km) : Math.round(v.odometer - rr(2000, 9000));
      const date = new Date(now - frac * t.months * 30.4 * 864e5);
      maintenance.push({ id: uid('m'), vehicleId: v.id, taskKey: t.key, date: E.dayKey(date), km, cost: t.cost, note: '' });
    }));

    const out = { version: 1, settings, users, vehicles, fillings, trips, routes: routeObjs, maintenance, reviews: {}, notifications: [] };
    const ms = E.monthlySeries(out).filter(m => m.key < E.monthKey(now));
    settings.monthlyBudget = Math.round(E.avg(ms.slice(-3), m => m.cost) * 1.12 / 50000) * 50000;
    return out;
  }

  function load() {
    try { const raw = localStorage.getItem(KEY); if (raw) { db = JSON.parse(raw); return db; } } catch (e) { /* ignore */ }
    db = seed(); save(); return db;
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { console.warn('save failed', e); } }
  function reset() { localStorage.removeItem(KEY); db = seed(); save(); return db; }

  /* ---------- الجلسة والمصادقة ---------- */
  const session = {
    get() { try { return JSON.parse(localStorage.getItem(SESSION)); } catch (e) { return null; } },
    set(userId) { localStorage.setItem(SESSION, JSON.stringify({ userId, at: Date.now() })); },
    clear() { localStorage.removeItem(SESSION); }
  };
  function login(email, pw) {
    const u = db.users.find(x => x.email.toLowerCase() === String(email).trim().toLowerCase());
    if (!u || u.passHash !== hashPw(pw, u.email)) return { error: 'البريد الإلكتروني أو كلمة المرور غير صحيحة' };
    if (!u.active) return { error: 'هذا الحساب معطّل. راجع المدير' };
    session.set(u.id); return { user: u };
  }
  function register({ name, email, password, role }) {
    email = String(email).trim().toLowerCase();
    if (!name || name.trim().length < 3) return { error: 'اكتب الاسم الكامل (3 أحرف على الأقل)' };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'صيغة البريد الإلكتروني غير صحيحة' };
    if (!password || password.length < 6) return { error: 'كلمة المرور لازم 6 أحرف أو أكثر' };
    if (db.users.some(u => u.email === email)) return { error: 'هذا البريد مسجّل مسبقاً' };
    const u = { id: uid('u'), name: name.trim(), email, role: role || 'driver', active: true, passHash: hashPw(password, email), createdAt: new Date().toISOString() };
    db.users.push(u); save(); session.set(u.id); return { user: u };
  }
  const currentUser = () => { const s = session.get(); return s ? db.users.find(u => u.id === s.userId && u.active) : null; };

  return { load, save, reset, uid, hashPw, login, register, session, currentUser, get db() { return db; }, DEPOT, ROUTES };
})();
