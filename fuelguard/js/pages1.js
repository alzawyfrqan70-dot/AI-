/* الصفحات (1): لوحة التحكم، المركبات، التعبئة، حاسبة الوقود */
const E = Engine;
const Pages = {};
const MS = { 'تشرين الأول': 'ت1', 'تشرين الثاني': 'ت2', 'كانون الأول': 'ك1', 'كانون الثاني': 'ك2' };
const mshort = l => MS[l] || l;
const FUELS = () => Object.keys(Store.db.settings.prices);
const driverOptions = (none = true) => (none ? [{ v: '', t: '— بدون سائق —' }] : []).concat(Store.db.users.filter(u => u.role === 'driver' && u.active).map(u => ({ v: u.id, t: u.name })));
const uName = id => (Store.db.users.find(u => u.id === id) || { name: '—' }).name;
const vById = id => Store.db.vehicles.find(v => v.id === id);
const FUEL_CLR = { 'ديزل': 'b-info', 'بنزين عادي': 'b-warn', 'بنزين محسن': 'b-warn', 'بنزين سوبر': 'b-danger', 'غاز': 'b-violet' };

/* ================= لوحة التحكم ================= */
Pages.dashboard = () => {
  const db = App.scope(), now = new Date(), today = dayKey(now), m0 = today.slice(0, 7) + '-01';
  const cur = E.report(db, m0, today);
  const prev = E.report(db, dayKey(new Date(now.getFullYear(), now.getMonth() - 1, 1)), dayKey(new Date(now.getFullYear(), now.getMonth() - 1, Math.min(now.getDate(), 28))));
  const an = E.analyze(db), risks = E.riskScores(db, an), fc = E.forecast(db), alerts = App.alerts();
  const openHigh = an.findings.filter(f => f.severity === 'high' && db.reviews[f.id] == null && (Date.now() - new Date(f.date)) < 60 * 864e5).length + (db.events || []).filter(e => e.severity === 'high' && db.reviews[e.id] == null && (Date.now() - new Date(e.date)) < 30 * 864e5).length;
  const todays = db.trips.filter(t => t.date === today);
  const due = E.maintenance(db).filter(m => m.state !== 'ok').length;
  const tr = UI.trend(cur.cost, prev.cost);
  const pts = fc.history.map(h => ({ label: mshort(h.label), value: h.cost })).concat(fc.preds.slice(0, 1).map(p => ({ label: mshort(p.label), value: p.value, lo: p.lo, hi: p.hi, forecast: true })));
  const byV = cur.byVehicle.slice().sort((a, b) => b.cost - a.cost);
  const effRows = db.vehicles.map(v => { const iv = an.intervals.filter(i => i.vehicleId === v.id).slice(-3); return { v, a: avg(iv, i => i.l100), e: avg(iv, i => i.expL100), r: avg(iv, i => i.ratio) }; }).filter(x => x.a);
  const lb = E.driverStats(db, an).slice(0, 4);
  const doneT = todays.filter(t => t.status === 'done').length, hour = now.getHours(), greet = hour < 12 ? 'صباح الخير' : hour < 17 ? 'نهارك سعيد' : 'مساء الخير';
  const issues = openHigh + due, good = issues === 0, over = cur.allowance && cur.actualCost > cur.allowance;
  const html = `
  <div class="stack">
    <div class="hello ${good ? 'ok' : 'warn'}"><div class="hello-ic">${icon(good ? 'check' : 'bell', 30)}</div><div style="flex:1"><h2>${greet} ${esc(App.user.name.split(' ')[0])} 👋</h2>
      <p>${good ? 'كل شي ماشي زين اليوم، ما كو شي يحتاج تدخل.' : `كو <b>${issues}</b> شي يحتاج تشوفه${openHigh ? ` (منها <b>${openHigh}</b> مشبوهة بالوقود)` : ''}.`}</p>
      <p class="hello-sub">هذا الشهر صرفنا <b>${num(cur.cost / 1000)} ألف دينار</b> على البنزين (${num(cur.liters)} لتر)${prev.cost ? ` — ${cur.cost > prev.cost * 1.04 ? 'أكثر من الشهر الماضي' : cur.cost < prev.cost * 0.96 ? 'أقل من الشهر الماضي 👍' : 'تقريباً مثل الشهر الماضي'}` : ''}.</p></div>
      ${alerts.length ? `<a class="btn btn-primary" href="${alerts[0].link}">شوف الأهم</a>` : ''}</div>
    <div class="kpis">
      ${UI.kpi({ ic: 'wallet', grad: 'g-teal', label: 'صرفنا هذا الشهر', value: num(cur.cost / 1000), unit: 'ألف دينار', ...tr })}
      ${UI.kpi({ ic: 'truck', grad: 'g-amber', label: 'رحلات اليوم', value: `${doneT} من ${todays.length}`, unit: 'خلصت', trend: todays.length - doneT ? `${todays.length - doneT} باقية` : (todays.length ? 'كلها خلصت ✓' : 'ما كو رحلات'), dir: '' })}
      ${UI.kpi({ ic: 'shield', grad: openHigh ? 'g-rose' : 'g-green', label: 'شبهات تلاعب', value: openHigh || 'ما كو', unit: openHigh ? 'حالة' : '', trend: openHigh ? 'تحتاج مراجعة' : 'كل شي طبيعي', dir: openHigh ? 'up' : 'down' })}
      ${UI.kpi({ ic: 'tool', grad: due ? 'g-amber' : 'g-green', label: 'صيانة تحتاج انتباه', value: due || 'ما كو', unit: due ? 'مهمة' : '', trend: due ? 'راجع الصيانة' : 'كل شي بموعده', dir: due ? 'up' : 'down' })}
    </div>
    <details class="more"><summary>${icon('trend', 16)} تفاصيل أكثر (المسافة، الوفر، هدر الطريق…)</summary>
    <div class="kpis" style="margin-top:14px">
      ${UI.kpi({ ic: 'route', grad: 'g-violet', label: 'المسافة المقطوعة', value: num(cur.km), unit: 'كم', trend: `كل كيلو يكلف ${num(cur.costPerKm)} دينار` })}
      ${UI.kpi({ ic: 'calc', grad: 'g-teal', label: 'المخصص مقابل الفعلي', value: cur.allowance >= cur.actualCost ? 'وفرنا' : 'تجاوزنا', unit: money(Math.abs(cur.allowance - cur.actualCost)), dir: over ? 'up' : 'down', trend: over ? 'الصرف أكثر من المخصص' : 'الصرف ضمن المخصص' })}
      ${UI.kpi({ ic: 'nav', grad: 'g-rose', label: 'كم كيلو راحت هدر؟', value: num(cur.wasteKm), unit: 'كم', trend: `يعني حوالي ${money(cur.wasteKm * cur.costPerKm)}`, dir: cur.wasteKm > 20 ? 'up' : '' })}
      ${UI.kpi({ ic: 'fuel', grad: 'g-blue', label: 'المركبات تصرف بالمعدل', value: num(cur.l100, 1), unit: 'لتر لكل 100 كم' })}
    </div></details>
    <div class="row r-2-1">
      ${UI.card('اتجاه صرف الوقود والتنبؤ', E.monthlySeries(db).length > 2 ? Charts.line({ points: pts, budget: App.isStaff() ? db.settings.monthlyBudget : 0, fmt: Charts.short, tipFmt: p => `${p.label}: ${money(p.value)}${p.forecast ? ' (توقع)' : ''}` }) + `<div class="legend"><span><i style="background:#4f9d94"></i>الفعلي</span><span><i style="background:#4f9d94;opacity:.4"></i>توقع الشهر القادم (انحدار خطي)</span><span><i style="background:#d4675a"></i>الميزانية</span><span>أول نقطة متقطعة = توقع الشهر الحالي</span></div>` : UI.empty(), { ic: 'trend', sub: 'آخر 6 أشهر', right: `<a class="btn btn-sm" href="#/forecast">التفاصيل</a>` })}
      ${UI.card('توزيع الكلفة بالمركبات', byV.length ? Charts.donut({ items: byV.map(r => ({ label: r.vehicle.plate.replace('بغداد ', ''), value: r.cost, tipVal: money(r.cost) })), center: [num(cur.cost / 1000) + 'K', 'د.ع هذا الشهر'] }) : UI.empty(), { ic: 'fuel' })}
    </div>
    <div class="row r-1-1">
      ${UI.card('رحلات اليوم', todays.length ? todays.map(t => { const v = vById(t.vehicleId), done = t.stops.filter(s => s.done).length, pct = t.stops.length ? done / t.stops.length * 100 : (t.status === 'done' ? 100 : 0);
        return `<div style="margin-bottom:14px"><div class="meter"><span><b style="color:var(--text)">${esc(v.plate)}</b> · ${esc(t.routeName)} · ${esc(uName(t.driverId))}</span><span>${t.status === 'done' ? 'منتهية' : t.status === 'active' ? `${done}/${t.stops.length} نقاط` : 'لم تبدأ'}</span></div><div class="bar ${t.status === 'planned' ? 'warn' : ''}"><i style="width:${pct}%"></i></div></div>`; }).join('') : UI.empty('لا توجد رحلات لليوم'), { ic: 'truck', right: `<a class="btn btn-sm" href="#/trips">الخطة اليومية</a>` })}
      ${UI.card('كفاءة الاستهلاك الفعلي', effRows.length ? Charts.hbars(effRows.map(x => ({ label: `${x.v.plate} <span style="opacity:.7">(متوقع ${num(x.e, 1)})</span>`, value: x.a, text: `${num(x.a, 1)} ل/100كم`, cls: x.r > 1.3 ? 'danger' : x.r > 1.15 ? 'warn' : '' }))) : UI.empty(), { ic: 'gauge', sub: 'آخر 3 تعبئات' })}
    </div>
    <div class="row r-1-1">
      ${UI.card('تنبيهات ذكية', alerts.length ? alerts.slice(0, 6).map(a => `<a class="alert ${a.sev}" href="${a.link}" style="display:flex"><div class="ai ${a.sev === 'high' ? 'g-rose' : a.sev === 'medium' ? 'g-amber' : 'g-blue'}">${icon(a.ic, 18)}</div><div><b>${esc(a.title)}</b><span>${esc(a.text)}</span></div></a>`).join('') : UI.empty('لا توجد تنبيهات 🎉'), { ic: 'bell' })}
      ${UI.card('أفضل السائقين (30 يوم)', lb.length ? lb.map((d, i) => `<div style="display:flex;gap:14px;align-items:center;margin-bottom:12px">${UI.ring(d.score, { size: 58 })}<div style="flex:1"><b>${['🥇', '🥈', '🥉', ''][i]} ${esc(d.user.name)}</b><div style="color:var(--muted);font-size:12.5px">${d.trips} رحلة · ${num(d.km)} كم · هدر ${num(d.wasteKm)} كم</div></div></div>`).join('') : UI.empty(), { ic: 'users' })}
    </div>
  </div>`;
  return { title: 'لوحة التحكم', html };
};

/* ================= المركبات ================= */
Pages.vehicles = () => {
  const db = App.scope(), an = E.analyze(db), risks = E.riskScores(db, an), canEdit = App.isStaff();
  const card = v => {
    const lvl = v.fuelLevel / v.tankCap * 100, rk = risks[v.id] || { score: 0 }, rl = E.riskLevel(rk.score);
    return `<div class="card veh-card" data-id="${v.id}">
      <div style="display:flex;gap:12px;align-items:center;margin-bottom:14px"><div class="ic g-teal" style="margin:0;width:50px;height:50px">${icon('truck', 26)}</div>
      <div style="flex:1"><b style="font-size:16px">${esc(v.plate)}</b><div style="color:var(--muted);font-size:13px">${esc(v.brand)} ${esc(v.model)} · ${v.year}</div></div>
      ${v.status === 'active' ? UI.badge('نشطة', 'b-ok') : UI.badge('بالصيانة', 'b-warn')}</div>
      <div class="pill-row" style="margin-bottom:14px">${UI.badge(v.fuelType, FUEL_CLR[v.fuelType] || 'b-info', 'fuel')}${v.hasFridge ? UI.badge('براد', 'b-info', 'snow') : ''}${UI.badge(rl[1], rl[2], 'shield')}</div>
      <div class="meter"><span>مستوى الوقود التقديري</span><span>${num(v.fuelLevel)} / ${v.tankCap} لتر</span></div>
      <div class="bar ${lvl < 25 ? 'danger' : lvl < 45 ? 'warn' : ''}" style="margin-bottom:14px"><i style="width:${lvl}%"></i></div>
      <dl class="kv"><dt>العداد</dt><dd>${num(v.odometer)} كم</dd><dt>الاستهلاك الأساسي</dt><dd>${v.baseL100} ل/100كم</dd><dt>الحمولة القصوى</dt><dd>${num(v.maxLoadKg)} كغم</dd><dt>السائق</dt><dd>${esc(uName(v.driverId))}</dd></dl>
      <div class="divider"></div>
      <div style="display:flex;gap:8px"><button class="btn btn-sm btn-primary" data-act="info">${icon('eye', 15)} تفاصيل</button>${canEdit ? `<button class="btn btn-sm" data-act="edit">${icon('edit', 15)} تعديل</button><button class="btn btn-sm btn-danger" data-act="del">${icon('trash', 15)}</button>` : ''}</div></div>`;
  };
  const html = `<div class="toolbar"><div class="input-wrap grow" style="max-width:340px">${icon('search', 18)}<input id="vq" placeholder="بحث برقم اللوحة أو الموديل…"></div><span class="grow"></span>${canEdit ? `<button class="btn btn-primary" id="addV">${icon('plus', 18)} إضافة مركبة</button>` : ''}</div>
    <div class="row r-3" id="vgrid">${db.vehicles.map(card).join('') || UI.empty('لا توجد مركبات')}</div>`;
  const fields = (v = {}) => [
    { name: 'plate', label: 'رقم اللوحة', value: v.plate, placeholder: 'بغداد 12345 أ' }, { name: 'brand', label: 'الشركة المصنعة', value: v.brand, placeholder: 'تويوتا' },
    { name: 'model', label: 'الموديل', value: v.model }, { name: 'year', label: 'سنة الصنع', type: 'number', value: v.year || new Date().getFullYear(), min: 1990, max: 2035 },
    { name: 'fuelType', label: 'نوع الوقود', type: 'select', value: v.fuelType || 'ديزل', options: FUELS().map(f => ({ v: f, t: f })) }, { name: 'tankCap', label: 'سعة الخزان (لتر)', type: 'number', value: v.tankCap, min: 10, step: 1 },
    { name: 'baseL100', label: 'الاستهلاك الأساسي (ل/100كم، فارغة)', type: 'number', value: v.baseL100, min: 3, step: 0.1 }, { name: 'maxLoadKg', label: 'الحمولة القصوى (كغم)', type: 'number', value: v.maxLoadKg, min: 100, step: 50 },
    { name: 'odometer', label: 'قراءة العداد الحالية (كم)', type: 'number', value: v.odometer || 0, min: 0 }, { name: 'driverId', label: 'السائق المسؤول', type: 'select', value: v.driverId || '', options: driverOptions() },
    { name: 'status', label: 'الحالة', type: 'select', value: v.status || 'active', options: [{ v: 'active', t: 'نشطة' }, { v: 'maintenance', t: 'بالصيانة' }] },
    { name: 'hasFridge', label: '❄️ المركبة مزوّدة ببراد (وحدة تبريد)', type: 'checkbox', value: v.hasFridge }
  ];
  const validate = f => !f.plate?.trim() ? 'أدخل رقم اللوحة' : !f.brand?.trim() ? 'أدخل الشركة المصنعة' : !(f.tankCap > 0) ? 'سعة الخزان غير صحيحة' : !(f.baseL100 > 0) ? 'أدخل الاستهلاك الأساسي' : !(f.maxLoadKg > 0) ? 'أدخل الحمولة القصوى' : !(f.odometer >= 0) ? 'قراءة العداد غير صحيحة' : '';
  const mount = () => {
    $('#vq')?.addEventListener('input', e => { const q = e.target.value.trim(); $$('.veh-card').forEach(c => { const v = vById(c.dataset.id); c.style.display = (v.plate + v.brand + v.model).includes(q) ? '' : 'none'; }); });
    $('#addV')?.addEventListener('click', () => UI.form({ title: 'إضافة مركبة جديدة', size: 'lg', fields: fields(), onSubmit: f => {
      const er = validate(f); if (er) return er; if (Store.db.vehicles.some(v => v.plate === f.plate.trim())) return 'رقم اللوحة موجود مسبقاً';
      Store.db.vehicles.push({ id: Store.uid('v'), ...f, plate: f.plate.trim(), fuelLevel: f.tankCap * 0.5, startOdometer: f.odometer, createdAt: new Date().toISOString(), gps: '' }); Store.save(); UI.toast('تمت إضافة المركبة ✓'); App.render(); } }));
    $('#vgrid')?.addEventListener('click', e => {
      const b = e.target.closest('[data-act]'); if (!b) return; const v = vById(b.closest('.veh-card').dataset.id);
      if (b.dataset.act === 'edit') UI.form({ title: 'تعديل المركبة', size: 'lg', fields: fields(v), onSubmit: f => { const er = validate(f); if (er) return er; Object.assign(v, f, { plate: f.plate.trim() }); Store.save(); UI.toast('تم الحفظ ✓'); App.render(); } });
      if (b.dataset.act === 'del') UI.confirm(`حذف المركبة <b>${esc(v.plate)}</b> وكل سجلاتها (تعبئة، رحلات، صيانة)؟`, 'حذف').then(ok => { if (!ok) return; const d = Store.db; d.vehicles = d.vehicles.filter(x => x.id !== v.id); d.fillings = d.fillings.filter(x => x.vehicleId !== v.id); d.trips = d.trips.filter(x => x.vehicleId !== v.id); d.maintenance = d.maintenance.filter(x => x.vehicleId !== v.id); Store.save(); UI.toast('تم الحذف'); App.render(); });
      if (b.dataset.act === 'info') showVehicle(v);
    });
  };
  return { title: 'المركبات', html, mount };
};
function showVehicle(v) {
  const db = Store.db, ms = E.monthlySeries({ ...db, fillings: db.fillings.filter(f => f.vehicleId === v.id), trips: db.trips.filter(t => t.vehicleId === v.id) }).slice(-6);
  const mt = E.maintenance({ ...db, vehicles: [v] });
  const an = E.analyze(db), iv = an.intervals.filter(i => i.vehicleId === v.id), fn = an.findings.filter(f => f.vehicleId === v.id && db.reviews[f.id] !== 'dismissed');
  UI.modal({ title: `${esc(v.plate)} — ${esc(v.brand)} ${esc(v.model)}`, size: 'lg', body: `
    <div class="grid3" style="margin-bottom:16px"><div class="tag">العداد: ${num(v.odometer)} كم</div><div class="tag">الخزان: ${v.tankCap} لتر</div><div class="tag">${v.hasFridge ? '❄️ ببراد' : 'بدون براد'}</div></div>
    ${ms.length > 1 ? `<h4 style="margin:6px 0">كلفة الوقود الشهرية</h4>${Charts.bars({ items: ms.map(m => ({ label: mshort(m.label), value: m.cost, tip: `${m.label}: ${money(m.cost)}` })), h: 200, w: 560 })}` : ''}
    <div class="grid2" style="margin-top:12px"><div><h4 style="margin-bottom:8px">حالة الصيانة</h4>${mt.map(m => `<div class="meter"><span>${esc(m.task.name)}</span><span>${m.state === 'overdue' ? '🔴 متأخرة' : m.state === 'soon' ? '🟠 قريبة' : '🟢 جيدة'}</span></div><div class="bar ${m.state === 'overdue' ? 'danger' : m.state === 'soon' ? 'warn' : ''}" style="margin-bottom:9px"><i style="width:${clamp(m.pct * 100, 3, 100)}%"></i></div>`).join('')}</div>
    <div><h4 style="margin-bottom:8px">آخر حالات الاشتباه</h4>${fn.slice(0, 5).map(f => `<div class="alert ${f.severity}"><div class="ai ${f.severity === 'high' ? 'g-rose' : 'g-amber'}">${icon('alert', 16)}</div><div><b>${fmtDate(f.date)}</b><span>${esc(f.message)}</span></div></div>`).join('') || UI.empty('لا توجد حالات 👌')}</div></div>` });
}

/* ================= سجلات التعبئة ================= */
Pages.fillings = () => {
  const db = App.scope(), an = E.analyze(db), byFill = {}; an.intervals.forEach(i => byFill[i.fillId] = i);
  const flagged = {}; an.findings.forEach(f => { if (db.reviews[f.id] !== 'dismissed') (flagged[f.fillId] = flagged[f.fillId] || []).push(f); });
  const months = [...new Set(db.fillings.map(f => E.monthKey(f.date)))].sort().reverse();
  const html = `<div class="toolbar"><select id="fv"><option value="">كل المركبات</option>${db.vehicles.map(v => `<option value="${v.id}">${esc(v.plate)}</option>`).join('')}</select>
    <select id="fm"><option value="">كل الأشهر</option>${months.map(m => `<option value="${m}">${E.monthLabel(m)} ${m.slice(0, 4)}</option>`).join('')}</select>
    <select id="ff"><option value="">كل السجلات</option><option value="1">المشبوهة فقط</option></select><span class="grow"></span>
    <button class="btn" id="expF">${icon('download', 17)} تصدير CSV</button><button class="btn btn-primary" id="addF">${icon('plus', 18)} تسجيل تعبئة</button></div>
    <div class="card"><div class="tbl-wrap"><table><thead><tr><th>التاريخ</th><th>المركبة</th><th>السائق</th><th>اللترات</th><th>سعر اللتر</th><th>الإجمالي</th><th>العداد</th><th>ل/100كم</th><th>المحطة</th><th>الحالة</th>${App.isStaff() ? '<th></th>' : ''}</tr></thead><tbody id="ftb"></tbody></table></div><div id="fcount" style="margin-top:10px;color:var(--muted);font-size:13px"></div></div>`;
  const rows = () => {
    const vq = $('#fv').value, mq = $('#fm').value, fq = $('#ff').value;
    const list = db.fillings.filter(f => (!vq || f.vehicleId === vq) && (!mq || E.monthKey(f.date) === mq) && (!fq || flagged[f.id])).sort((a, b) => new Date(b.date) - new Date(a.date));
    $('#ftb').innerHTML = list.slice(0, 120).map(f => { const v = vById(f.vehicleId) || { plate: '—' }, iv = byFill[f.id], fl = flagged[f.id] || [], worst = fl.find(x => x.severity === 'high') ? 'high' : fl.length ? 'medium' : '';
      return `<tr><td>${fmtDT(f.date)}</td><td><b>${esc(v.plate)}</b></td><td>${esc(uName(f.driverId))}</td><td>${num(f.liters, 1)}${f.full ? '' : ' <small style="color:var(--muted)">(جزئية)</small>'}</td><td>${num(f.pricePerL)}</td><td>${money(f.liters * f.pricePerL)}</td><td>${num(f.odometer)}</td><td>${iv ? num(iv.l100, 1) : '—'}</td><td>${esc(f.station || '—')}</td>
      <td>${worst ? UI.badge(`${fl.length} ملاحظة`, worst === 'high' ? 'b-danger' : 'b-warn', 'alert') : UI.badge('سليمة', 'b-ok', 'check')}</td>${App.isStaff() ? `<td><button class="btn btn-sm btn-danger" data-del="${f.id}" title="حذف">${icon('trash', 14)}</button></td>` : ''}</tr>`; }).join('') || `<tr><td colspan="11">${UI.empty()}</td></tr>`;
    $('#fcount').textContent = `عرض ${Math.min(list.length, 120)} من ${list.length} سجل`;
    return list;
  };
  const mount = () => {
    rows(); ['#fv', '#fm', '#ff'].forEach(s => $(s).addEventListener('change', rows));
    $('#expF').onclick = () => { const l = rows(); UI.download('fuel-fillings.csv', UI.csv([['التاريخ', 'المركبة', 'السائق', 'اللترات', 'سعر اللتر', 'الإجمالي', 'العداد', 'المحطة']].concat(l.map(f => [fmtDT(f.date), vById(f.vehicleId)?.plate, uName(f.driverId), f.liters, f.pricePerL, Math.round(f.liters * f.pricePerL), f.odometer, f.station])))); };
    $('#ftb').addEventListener('click', e => { const b = e.target.closest('[data-del]'); if (!b) return; UI.confirm('حذف سجل التعبئة؟', 'حذف').then(ok => { if (ok) { Store.db.fillings = Store.db.fillings.filter(f => f.id !== b.dataset.del); Store.save(); UI.toast('تم الحذف'); App.render(); } }); });
    $('#addF').onclick = () => addFilling();
  };
  return { title: 'سجلات التعبئة', html, mount };
};
/* بناء رحلة من خط سير (مسافة فعلية + ازدحام بغداد + مخصص) */
function makeTrip({ v, route, stops, date, km, approx, depart, loadKg, fridgeOn, manualLevel }) {
  const st = Store.db.settings, list = (stops || route.stops).map(s => ({ ...s, done: false, doneAt: null })), cong = E.congestion(st.depot, list, st);
  let level, hours, ex;
  if (manualLevel != null) { ex = E.expectedFuel(v, { km, stops: list.length, loadKg, fridgeOn, trafficLevel: manualLevel }, st); level = manualLevel; hours = ex.hours; }
  else { const pl = E.planTrip(v, { km, stops: list.length, loadKg, fridgeOn, depart, congShare: cong.share }, st); level = pl.level; hours = pl.hours; ex = pl.ex; }
  const price = E.priceOf(v, st), d = new Date(depart);
  return { id: Store.uid('t'), date: date || dayKey(d), vehicleId: v.id, driverId: v.driverId, routeName: route.name, routeId: route.id, stopCount: list.length, stops: list, plannedKm: Math.round(km), kmSource: approx ? 'estimate' : 'road', actualKm: 0, loadKg, fridgeOn: !!(fridgeOn && v.hasFridge),
    traffic: +level.toFixed(2), departHour: d.getHours() + d.getMinutes() / 60, congKm: Math.round(cong.km), congNames: cong.names, hours: +hours.toFixed(1), expectedL: +ex.total.toFixed(1), actualL: 0, price, allowance: E.allowance(ex.total, price, st), status: 'planned' };
}
const orderedStops = (route, st) => E.optimizeRoute(st.depot, route.stops, st).order;
const roadPoints = (route, st) => [st.depot, ...orderedStops(route, st), st.depot];

/* ================= تسجيل تعبئة (السعر والعداد والموقع من النظام لا من السائق) ================= */
function addFilling(vehicleId) {
  const db = Store.db, vs = App.scope().vehicles, st = db.settings, staff = App.isStaff();
  if (!vs.length) return UI.toast('لا توجد مركبات متاحة', 'err');
  const v0 = vs.find(v => v.id === vehicleId) || vs[0], now = new Date(), loc = new Date(now - now.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
  let token = 0, lastLoc = null;
  UI.form({ title: 'تسجيل تعبئة وقود', size: 'lg', submit: 'حفظ التعبئة',
    fields: [{ name: 'vehicleId', label: 'المركبة', type: 'select', value: v0.id, options: vs.map(v => ({ v: v.id, t: `${v.plate} — ${v.brand} ${v.model}` })) },
      { name: 'date', label: staff ? 'التاريخ والوقت' : 'التاريخ والوقت (تلقائي من النظام)', type: 'datetime-local', value: loc, readonly: !staff },
      { name: 'liters', label: 'الكمية (لتر)', type: 'number', min: 1, step: 0.1 },
      { name: 'receiptAmount', label: 'مبلغ الإيصال (د.ع) — اختياري للمطابقة', type: 'number', min: 0, step: 250 },
      { name: 'station', label: 'المحطة', type: 'select', value: st.stations[0]?.id, options: st.stations.map(s => ({ v: s.id, t: s.name })).concat([{ v: '', t: 'محطة أخرى (غير معتمدة)' }]) },
      { name: 'odometer', label: staff ? 'قراءة العداد (كم)' : 'قراءة العداد (تلقائية من تتبع GPS)', type: 'number', min: 0, value: v0.odometer, readonly: !staff },
      { name: 'full', label: '⛽ تعبئة كاملة للخزان (مهم لدقة كشف التلاعب)', type: 'checkbox', value: true, span: 2 }, { name: 'note', label: 'ملاحظات', type: 'textarea', span: 2 }],
    onInput: (n, api) => {
      const v = vById(api.get('vehicleId')); if (!v) return;
      if (n === 'vehicleId') api.set('odometer', v.odometer);
      const price = E.priceOf(v, st), l = parseFloat(api.get('liters')) || 0, w = [];
      if (l > v.tankCap * 1.03) w.push(`⚠️ الكمية أكبر من سعة الخزان (${v.tankCap} لتر)`);
      if (l > v.tankCap - v.fuelLevel + 8 && l <= v.tankCap * 1.03) w.push(`⚠️ الكمية أكبر مما يتسع (المتبقي بالخزان ≈ ${num(v.fuelLevel)} لتر)`);
      const draw = loc => api.hint(`<div class="alert"><div class="ai g-teal">${icon('lock', 18)}</div><div><b>سعر اللتر المعتمد: ${num(price)} د.ع · الإجمالي: ${money(l * price)}</b><span>السعر يحدده المدير فقط. السائق: ${esc(uName(v.driverId))}</span></div></div>${loc || ''}${w.map(x => `<div class="badge b-warn" style="margin-top:6px;display:flex">${x}</div>`).join('')}`);
      draw('<div style="color:var(--muted);font-size:13px">📍 جاري تحديد موقع المركبة…</div>');
      const my = ++token;
      Geo.where(v.id, st).then(p => { if (my !== token) return; const s = st.stations.find(x => x.id === api.get('station')), d = s ? E.haversine(p, s) * 1000 : (Geo.nearestStation(p.lat, p.lng, st) || {}).distM, ok = d <= st.monitor.stationM; lastLoc = { ...p, distM: Math.round(d || 0) };
        draw(`<div class="badge ${ok ? 'b-ok' : 'b-danger'}" style="display:flex;margin-top:6px">📍 ${ok ? 'موقع المركبة داخل نطاق المحطة' : 'موقع المركبة بعيد عن المحطة'} (${num(d)} م) — ${p.source === 'device' ? 'GPS الجهاز' : 'GPS المركبة'}</div>`); });
    },
    onSubmit: async f => {
      if (!(f.liters > 0)) return 'أدخل كمية الوقود'; if (!f.date) return 'حدد التاريخ';
      const v = vById(f.vehicleId), pos = await Geo.where(v.id, st), s = st.stations.find(x => x.id === f.station), d = s ? E.haversine(pos, s) * 1000 : (Geo.nearestStation(pos.lat, pos.lng, st) || {}).distM;
      const odo = staff ? f.odometer : v.odometer; if (!(odo > 0)) return 'قراءة العداد غير صحيحة';
      const rec = Number.isFinite(f.receiptAmount) && f.receiptAmount > 0 ? f.receiptAmount : null;
      const fill = { id: Store.uid('f'), vehicleId: v.id, driverId: App.user.role === 'driver' ? App.user.id : v.driverId, date: staff ? new Date(f.date).toISOString() : new Date().toISOString(), liters: f.liters, pricePerL: E.priceOf(v, st), receiptAmount: rec, odometer: odo, full: f.full,
        station: s ? s.name : 'محطة غير معتمدة', lat: +pos.lat.toFixed(5), lng: +pos.lng.toFixed(5), stationDistM: Math.round(d || 0), note: f.note.trim() };
      db.fillings.push(fill); if (odo > v.odometer) v.odometer = odo; v.fuelLevel = f.full ? v.tankCap : Math.min(v.tankCap, v.fuelLevel + f.liters);
      Store.save(); UI.toast('تم تسجيل التعبئة ✓'); const hit = E.analyze(db).findings.filter(x => x.fillId === fill.id);
      if (hit.length) setTimeout(() => UI.toast(`⚠️ رصد النظام ${hit.length} ملاحظة على هذه التعبئة`, 'warn'), 600); App.render(); } });
}

/* ================= حاسبة الوقود والمخصصات ================= */
Pages.calculator = () => {
  const db = App.scope(), st = db.settings, vs = db.vehicles, staff = App.isStaff();
  if (!vs.length) return { title: 'حاسبة الوقود', html: UI.empty('لا توجد مركبات') };
  if (!db.routes.length) return { title: 'حاسبة الوقود', html: UI.card('لا توجد خطوط سير', UI.empty('أنشئ خط سير أولاً من صفحة «خطوط السير» ليُحسب الوقود على مسافة الطرق الفعلية')) };
  const now = new Date(), loc = new Date(now - now.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
  const html = `<div class="row" style="grid-template-columns:minmax(0,1fr) minmax(0,1.1fr)">
    <div class="card"><div class="card-h"><span style="color:var(--primary)">${icon('calc', 20)}</span><h3>بيانات الرحلة</h3></div>
      <div class="field"><label>المركبة</label><select id="cv">${vs.map(v => `<option value="${v.id}">${esc(v.plate)} — ${esc(v.brand)} ${esc(v.model)}${v.hasFridge ? ' ❄️' : ''}</option>`).join('')}</select></div>
      <div class="field"><label>خط السير (المسافة تُحسب من الطرق الفعلية، لا تُدخل يدوياً)</label><select id="cr">${db.routes.map(r => `<option value="${r.id}">${esc(r.name)} (${r.stops.length} نقاط)</option>`).join('')}</select></div>
      <div class="grid2"><div class="field"><label>المسافة على الطرق (كم)</label><input id="ckm" type="number" readonly style="opacity:.75;cursor:not-allowed"><small id="kmsrc" style="color:var(--muted)">…</small></div><div class="field"><label>عدد نقاط التوقف</label><input id="cst" type="number" readonly style="opacity:.75;cursor:not-allowed"></div></div>
      ${staff ? `<label class="check" style="margin-bottom:14px"><input type="checkbox" id="kmov"> تعديل المسافة يدوياً (صلاحية المدير فقط)</label>` : ''}
      <div class="field"><label>وقت الانطلاق (يحدد ازدحام بغداد تلقائياً)</label><input id="cdt" type="datetime-local" value="${loc}"></div>
      <div class="field"><label>وزن الحمولة: <b id="cldv"></b></label><input id="cld" type="range" min="0" step="50"></div>
      <div class="grid2"><div class="field"><label>الازدحام</label><select id="ctr"><option value="auto">تلقائي (وقت الانطلاق + مناطق بغداد)</option><option value="0.15">انسيابي</option><option value="0.4">متوسط</option><option value="0.65">مزدحم</option><option value="0.9">خانق</option></select></div><div class="field"><label>سعر اللتر (يحدده المدير)</label><input id="cpr" readonly style="opacity:.75;cursor:not-allowed"></div></div>
      <div class="fridge-toggle" id="frow"><div style="display:flex;gap:12px;align-items:center"><span style="color:#5b8bb5">${icon('snow', 26)}</span><div><b>تشغيل البراد (وحدة التبريد)</b><div style="font-size:12.5px;color:var(--muted)">للحوم والألبان والمواد المبردة. إطفاؤه يوفر وقود</div></div></div><label class="switch"><input type="checkbox" id="cfr"><span></span></label></div>
    </div>
    <div class="stack" id="cres"><div class="card">${UI.empty('جاري حساب المسافة على الطرق…')}</div></div></div>`;
  const mount = () => {
    const g = id => $(id), V = () => vById(g('#cv').value), R = () => Store.db.routes.find(r => r.id === g('#cr').value);
    let road = null, token = 0;
    const loadRoute = async () => {
      const r = R(), my = ++token; g('#kmsrc').textContent = 'جاري حساب المسافة على الطرق الفعلية…';
      const res = await Geo.route(roadPoints(r, st), st); if (my !== token) return; road = res;
      g('#ckm').value = Math.round(res.km); g('#cst').value = r.stops.length;
      g('#kmsrc').textContent = res.approx ? '⚠️ تقدير (بدون إنترنت): مسافة مباشرة × معامل الطريق' : '✓ مسافة الطرق الفعلية (ذهاب وعودة للمستودع)'; calc();
    };
    const sync = () => { const v = V(); g('#cld').max = v.maxLoadKg; g('#cld').value = Math.round(v.maxLoadKg * 0.6 / 50) * 50; g('#cpr').value = num(E.priceOf(v, st)) + ' د.ع'; g('#cfr').disabled = !v.hasFridge; if (!v.hasFridge) g('#cfr').checked = false; g('#frow').style.opacity = v.hasFridge ? 1 : .5; calc(); };
    const calc = () => {
      if (!road) return; const v = V(), r = R(), stops = orderedStops(r, st);
      if (g('#kmov')) g('#ckm').readOnly = !g('#kmov').checked, g('#ckm').style.cursor = g('#kmov').checked ? '' : 'not-allowed', g('#ckm').style.opacity = g('#kmov').checked ? 1 : .75;
      const km = +g('#ckm').value || 0, loadKg = +g('#cld').value || 0, fridgeOn = g('#cfr').checked, depart = new Date(g('#cdt').value || Date.now());
      g('#cldv').textContent = `${num(loadKg)} كغم من أصل ${num(v.maxLoadKg)}`;
      const cong = E.congestion(st.depot, stops, st), manual = g('#ctr').value !== 'auto' ? +g('#ctr').value : null;
      const plan = fo => { const p = { km, stops: stops.length, loadKg, fridgeOn: fo, depart, congShare: cong.share }; if (manual != null) { const ex = E.expectedFuel(v, { km, stops: stops.length, loadKg, fridgeOn: fo, trafficLevel: manual }, st); return { level: manual, ex, hours: ex.hours }; } return E.planTrip(v, p, st); };
      const pl = plan(fridgeOn), r0 = pl.ex, price = E.priceOf(v, st), cost = r0.total * price, alw = E.allowance(r0.total, price, st);
      const on = plan(true).ex, off = plan(false).ex;
      const lighter = E.expectedFuel(v, { km, stops: stops.length, loadKg: loadKg * 0.8, fridgeOn, trafficLevel: pl.level }, st);
      const best = [5.5, 6.5, 7.5, 9.5, 10.5, 13, 15, 17.5, 19.5, 21].map(h => { const d = new Date(depart); d.setHours(Math.floor(h), (h % 1) * 60, 0, 0); const q = E.planTrip(v, { km, stops: stops.length, loadKg, fridgeOn, depart: d, congShare: cong.share }, st); return { h, l: q.ex.total, lvl: q.level, hrs: q.hours }; });
      const bmin = Math.min(...best.map(b => b.l)), bmax = Math.max(...best.map(b => b.l));
      const parts = [['الاستهلاك الأساسي', r0.base, '#8fcfc4'], ['أثر الحمولة', r0.load, '#e5c47a'], ['الازدحام والوقوف بالمحرك', r0.traffic, '#d9935a'], ['التوقفات', r0.stops, '#a99dcb'], ['تشغيل البراد', r0.fridge, '#9cc3da']];
      const mx = Math.max(...parts.map(x => x[1]), 0.01), lvC = E.trafficColor(pl.level);
      g('#cres').innerHTML = `<div class="calc-result"><div style="opacity:.75;font-weight:600">الوقود المتوقع للرحلة</div><div class="calc-big">${num(r0.total, 1)} <small>لتر</small></div>
        <div class="grid2" style="margin-top:16px"><div><div style="opacity:.7;font-size:13px">كلفة الوقود (${num(price)} د.ع/لتر)</div><div style="font-size:21px;font-weight:800">${money(cost)}</div></div><div><div style="opacity:.7;font-size:13px">المخصص المقترح للسائق (+${num(st.safetyMargin * 100)}% هامش)</div><div style="font-size:21px;font-weight:800;color:#e5c47a">${money(alw)}</div></div></div>
        <div class="break">${parts.map(x => `<div class="break-row"><span>${x[0]}</span><div class="bar"><i style="width:${x[1] / mx * 100}%;background:${x[2]}"></i></div><b>${num(x[1], 1)} ل</b></div>`).join('')}</div>
        <div style="margin-top:14px;opacity:.8;font-size:13px">المعدل: <b>${num(r0.l100, 1)}</b> ل/100كم · مدة الرحلة: <b>${num(pl.hours, 1)}</b> ساعة · متوسط السرعة: <b>${num(r0.speed)}</b> كم/س</div></div>
        ${UI.card('🚦 ازدحام بغداد', `<div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:10px">${UI.badge('مستوى الازدحام: ' + E.trafficLabel(pl.level) + ' (' + num(pl.level * 100) + '%)', lvC, 'activity')}${UI.badge('مناطق مزدحمة: ' + num(cong.km) + ' كم (' + num(cong.share * 100) + '% من المسار)', cong.share > .25 ? 'b-warn' : 'b-info', 'pin')}</div>
          ${cong.names.length ? `<div style="font-size:13px;color:var(--muted);margin-bottom:10px">يمر الخط بـ: ${cong.names.map(esc).join('، ')}</div>` : ''}
          <div style="font-weight:700;font-size:13px;margin-bottom:6px">الوقود حسب وقت الانطلاق (أفضل وقت: <span style="color:var(--ok)">${pad2(Math.floor(best.find(b => b.l === bmin).h))}:${pad2((best.find(b => b.l === bmin).h % 1) * 60)}</span>)</div>
          ${Charts.bars({ items: best.map(b => ({ label: pad2(Math.floor(b.h)) + ':' + pad2((b.h % 1) * 60), value: b.l, color: b.l === bmin ? '#5fa77e' : b.l === bmax ? '#d4675a' : '#4f9d94', tip: `${pad2(Math.floor(b.h))}:${pad2((b.h % 1) * 60)} — ${num(b.l, 1)} لتر · ازدحام ${E.trafficLabel(b.lvl)} · ${num(b.hrs, 1)} ساعة` })), w: 560, h: 200, fmt: x => num(x) })}`, {})}
        ${UI.card('💡 توصيات ذكية', `<ul style="padding-right:20px;line-height:2">
          ${v.hasFridge ? `<li>${fridgeOn ? `البراد شغّال ويضيف <b>${num(on.total - off.total, 1)}</b> لتر (≈ ${money((on.total - off.total) * price)}). إذا الحمولة غير مبردة أطفئه.` : `البراد مطفأ — وفّرت <b>${num(on.total - off.total, 1)}</b> لتر (≈ ${money((on.total - off.total) * price)}) مقارنة بتشغيله.`}</li>` : '<li>هذه المركبة بدون براد.</li>'}
          <li>الانطلاق بأفضل وقت يوفر <b>${num(r0.total - bmin, 1)}</b> لتر (≈ ${money((r0.total - bmin) * price)}) مقارنة بوقتك الحالي.</li>
          <li>تخفيف الحمولة 20% (توزيع على رحلتين مثلاً) يوفر <b>${num(r0.total - lighter.total, 1)}</b> لتر.</li></ul>
          <div style="display:flex;gap:10px;margin-top:14px;flex-wrap:wrap"><button class="btn btn-primary" id="issue">${icon('check', 18)} اعتماد وصرف المخصص</button><button class="btn" onclick="window.print()">${icon('printer', 17)} طباعة</button></div>`, {})}`;
      g('#issue').onclick = () => UI.confirm(`اعتماد مخصص <b>${money(alw)}</b> للسائق <b>${esc(uName(v.driverId))}</b> على المركبة <b>${esc(v.plate)}</b>؟`, 'اعتماد', false).then(ok => {
        if (!ok) return; const t = makeTrip({ v, route: r, stops, km, approx: road.approx, depart, loadKg, fridgeOn, manualLevel: manual }); Store.db.trips.push(t); Store.save(); Sim.sync();
        UI.toast('تم صرف المخصص وإنشاء رحلة بالخطة اليومية ✓'); });
    };
    g('#cv').addEventListener('change', sync); g('#cr').addEventListener('change', loadRoute);
    ['#cdt', '#cld', '#ctr', '#cfr', '#ckm', '#kmov'].forEach(s => g(s)?.addEventListener('input', calc));
    sync(); loadRoute();
  };
  return { title: 'حاسبة الوقود والمخصصات', html, mount };
};
const pad2 = n => String(Math.round(n)).padStart(2, '0');
