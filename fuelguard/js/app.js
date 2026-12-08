/* ============ التطبيق: الغلاف، المصادقة، التوجيه، المساعد الذكي ============ */
const NAV = [
  { g: 'الرئيسية', items: [{ k: 'dashboard', t: 'لوحة التحكم', i: 'dashboard' }] },
  { g: 'العمليات', items: [{ k: 'trips', t: 'الخطة اليومية', i: 'truck' }, { k: 'routes', t: 'خطوط السير', i: 'route', staff: 1 }, { k: 'gps', t: 'التتبع GPS', i: 'nav' }, { k: 'fillings', t: 'سجلات التعبئة', i: 'fuel' }, { k: 'calculator', t: 'حاسبة الوقود', i: 'calc' }] },
  { g: 'التحليل والرقابة', items: [{ k: 'monitor', t: 'مراقبة المندوبين', i: 'eye', staff: 1 }, { k: 'security', t: 'كشف التلاعب', i: 'shield', staff: 1, badge: 1 }, { k: 'forecast', t: 'التنبؤ بالميزانية', i: 'trend', staff: 1 }, { k: 'reports', t: 'التقارير', i: 'file' }, { k: 'maintenance', t: 'الصيانة الوقائية', i: 'tool' }] },
  { g: 'الإدارة', items: [{ k: 'vehicles', t: 'المركبات', i: 'truck' }, { k: 'users', t: 'المستخدمون', i: 'users', admin: 1 }, { k: 'settings', t: 'الإعدادات', i: 'sliders', staff: 1 }] }
];

const App = {
  user: null, tripDate: null, selRoute: null, rep: null, _leave: [], _last: null,
  isStaff() { return this.user && this.user.role !== 'driver'; },
  isAdmin() { return this.user && this.user.role === 'admin'; },
  can(k) { const it = NAV.flatMap(g => g.items).find(x => x.k === k); return !!it && !(it.admin && !this.isAdmin()) && !(it.staff && !this.isStaff()); },
  onLeave(fn) { this._leave.push(fn); },
  scope() {
    const db = Store.db; if (!this.user || this.user.role !== 'driver') return db;
    const ids = db.vehicles.filter(v => v.driverId === this.user.id).map(v => v.id), has = x => ids.includes(x.vehicleId);
    return { ...db, vehicles: db.vehicles.filter(v => ids.includes(v.id)), fillings: db.fillings.filter(has), trips: db.trips.filter(has), maintenance: db.maintenance.filter(has), events: (db.events || []).filter(has) };
  },
  alerts() {
    const db = this.scope(), an = E.analyze(db), out = [], staff = this.isStaff();
    an.findings.filter(f => f.severity === 'high' && db.reviews[f.id] == null && Date.now() - new Date(f.date) < 30 * 864e5).slice(0, 4)
      .forEach(f => out.push({ sev: 'high', ic: 'shield', title: `${vById(f.vehicleId)?.plate} — ${TYPE_AR[f.type]}`, text: f.message, link: staff ? '#/security' : '#/fillings' }));
    (db.events || []).filter(e => e.severity === 'high' && db.reviews[e.id] == null && Date.now() - new Date(e.date) < 3 * 864e5).slice(0, 3)
      .forEach(e => out.push({ sev: 'high', ic: (E.EVT[e.type] || {}).ic || 'eye', title: `${vById(e.vehicleId)?.plate} — ${(E.EVT[e.type] || {}).t || e.type}`, text: e.text || '', link: staff ? '#/monitor' : '#/gps' }));
    E.maintenance(db).filter(m => m.state === 'overdue').slice(0, 4).forEach(m => out.push({ sev: 'medium', ic: 'tool', title: `${m.vehicle.plate} — صيانة متأخرة`, text: m.task.name, link: '#/maintenance' }));
    E.maintenance(db).filter(m => m.state === 'soon').slice(0, 2).forEach(m => out.push({ sev: 'low', ic: 'clock', title: `${m.vehicle.plate} — صيانة قريبة`, text: m.task.name, link: '#/maintenance' }));
    if (staff) { const fc = E.forecast(db); if (fc.preds[0] && db.settings.monthlyBudget && fc.preds[0].value > db.settings.monthlyBudget) out.push({ sev: 'medium', ic: 'trend', title: 'توقع تجاوز الميزانية', text: `الشهر القادم ${money(fc.preds[0].value)} مقابل ميزانية ${money(db.settings.monthlyBudget)}`, link: '#/forecast' }); }
    db.vehicles.filter(v => v.fuelLevel / v.tankCap < 0.2).forEach(v => out.push({ sev: 'low', ic: 'fuel', title: `${v.plate} — وقود منخفض`, text: `المتبقي التقديري ${num(v.fuelLevel)} لتر`, link: '#/fillings' }));
    return out.sort((a, b) => ({ high: 0, medium: 1, low: 2 }[a.sev] - { high: 0, medium: 1, low: 2 }[b.sev]));
  },
  render() {
    const name = (location.hash.replace(/^#\/?/, '') || 'dashboard').split('?')[0];
    const key = Pages[name] && this.can(name) || name === 'dashboard' || name === 'trips' ? name : 'dashboard';
    this._leave.forEach(f => { try { f(); } catch (e) { /* ignore */ } }); this._leave = [];
    let p;
    try { p = Pages[key](); } catch (e) { console.error(e); p = { title: 'خطأ', html: UI.card('حدث خطأ', `<p style="color:var(--danger)">${esc(e.message)}</p>`) }; }
    $('#content').innerHTML = p.html; $('#ptitle').textContent = p.title; document.title = `${p.title} — شكد لتر`;
    $$('.nav a').forEach(a => a.classList.toggle('active', a.dataset.k === key));
    if (this._last !== key) window.scrollTo(0, 0); this._last = key;
    try { p.mount && p.mount(); } catch (e) { console.error(e); UI.toast('خطأ بالصفحة: ' + e.message, 'err'); }
    try { Sim.sync(); } catch (e) { /* ignore */ }
    this.refreshBadges(); $('.sidebar')?.classList.remove('open');
  },
  refreshBadges() {
    const n = this.alerts().length; const b = $('#bellN'); if (b) { b.textContent = n; b.style.display = n ? '' : 'none'; }
    const sb = $('#navSec'); if (sb) { const c = E.analyze(this.scope()).findings.filter(f => f.severity === 'high' && Store.db.reviews[f.id] == null && Date.now() - new Date(f.date) < 30 * 864e5).length; sb.textContent = c; sb.style.display = c ? '' : 'none'; }
  }
};

/* ---------- الثيم ---------- */
function applyTheme(t) { document.documentElement.setAttribute('data-theme', t); localStorage.setItem('fg_theme', t); const b = $('#themeBtn'); if (b) b.innerHTML = icon(t === 'dark' ? 'sun' : 'moon', 19); }

/* ---------- الدخول والتسجيل ---------- */
function showAuth() {
  App.user = null; $('#chatWrap')?.remove();
  $('#app').innerHTML = `<div class="auth"><div class="auth-hero"><div class="brand"><div class="logo">${icon('fuel', 26)}</div><div>شكد لتر<small>وين راح البنزين؟ نعرفلك</small></div></div>
    <div><div class="hero-title">شكد صرفت؟ <span>وين راح كل لتر؟</span></div><p class="hero-sub">برنامج بسيط يحسبلك البنزين المطلوب لكل مندوب، يراقب الطريق، وينبهك إذا صار شي مو طبيعي. سعر اللتر 400 دينار وتحدده الإدارة بس.</p>
    <div class="hero-mini"><span>⛽ حساب دقيق</span><span>📍 تتبع حي</span><span>🛡️ منع التلاعب</span></div></div>
    <div class="scene"><div class="float-drops"><span style="left:12%;bottom:120px;animation-delay:0s">●</span><span style="left:55%;bottom:130px;animation-delay:2s">●</span><span style="left:80%;bottom:110px;animation-delay:4s">●</span></div><div class="hills"></div><div class="city"></div><div class="road"></div>
      <div class="pole"><div class="sign">⛽ 400<small>دينار / لتر</small></div><i></i></div>
      <div class="truck"><svg viewBox="0 0 150 76" width="150"><rect x="44" y="8" width="100" height="42" rx="5" fill="#fdfcf9"/><rect x="44" y="30" width="100" height="8" fill="#6bb8ad"/><text x="94" y="25" font-size="13" font-weight="800" fill="#2f766f" text-anchor="middle" font-family="Cairo,sans-serif">شكد لتر</text><path d="M44 18H22q-6 0-9 5L4 38q-2 4-2 8v6q0 3 3 3h39z" fill="#d9a441"/><path d="M21 22h-6l-8 15h20V22z" fill="#cfe7ee"/><rect x="2" y="50" width="142" height="7" rx="3" fill="#2f4a4e"/><g class="w"><circle cx="30" cy="58" r="11" fill="#243438"/><circle cx="30" cy="58" r="5" fill="#b4c2c3"/><rect x="29" y="49" width="2" height="18" fill="#243438"/></g><g class="w"><circle cx="106" cy="58" r="11" fill="#243438"/><circle cx="106" cy="58" r="5" fill="#b4c2c3"/><rect x="105" y="49" width="2" height="18" fill="#243438"/></g><g class="w"><circle cx="128" cy="58" r="11" fill="#243438"/><circle cx="128" cy="58" r="5" fill="#b4c2c3"/><rect x="127" y="49" width="2" height="18" fill="#243438"/></g><circle cx="3" cy="44" r="3" fill="#fff3b0"/></svg></div></div></div>
    <div class="auth-panel"><div class="auth-card"><h2 id="atitle">أهلاً بعودتك 👋</h2><div class="sub" id="asub">سجّل الدخول للمتابعة</div>
    <div class="tabs-sm"><button class="active" data-t="login">تسجيل الدخول</button><button data-t="reg">حساب جديد</button></div>
    <form id="aform" novalidate><div id="regf" style="display:none"><div class="field"><label>الاسم الكامل</label><div class="input-wrap">${icon('user', 18)}<input id="an" placeholder="مثال: علي حسين"></div></div></div>
      <div class="field"><label>البريد الإلكتروني</label><div class="input-wrap">${icon('mail', 18)}<input id="ae" type="email" dir="ltr" style="text-align:right" placeholder="name@company.com" autocomplete="username"></div></div>
      <div class="field"><label>كلمة المرور</label><div class="input-wrap">${icon('lock', 18)}<input id="ap" type="password" dir="ltr" style="text-align:right" placeholder="••••••" autocomplete="current-password"></div></div>
      <div class="err" id="aerr"></div><button class="btn btn-primary btn-block" id="asub2" type="submit">دخول</button></form>
    <div class="demo-box"><b>🚀 تجربة سريعة بحسابات جاهزة (كلمة المرور 123456)</b><div class="demo-chips"><button class="btn btn-sm" data-demo="admin@demo.com">مدير النظام</button><button class="btn btn-sm" data-demo="manager@demo.com">مدير عمليات</button><button class="btn btn-sm" data-demo="driver1@demo.com">سائق</button></div></div></div></div></div>`;
  let mode = 'login';
  const setMode = m => { mode = m; $$('.tabs-sm button').forEach(b => b.classList.toggle('active', b.dataset.t === m)); $('#regf').style.display = m === 'reg' ? '' : 'none'; $('#atitle').textContent = m === 'reg' ? 'إنشاء حساب جديد' : 'أهلاً بعودتك 👋'; $('#asub').textContent = m === 'reg' ? 'يُنشأ الحساب بصلاحية «سائق»، والمدير يرقّيه' : 'سجّل الدخول للمتابعة'; $('#asub2').textContent = m === 'reg' ? 'إنشاء الحساب' : 'دخول'; $('#aerr').textContent = ''; };
  $$('.tabs-sm button').forEach(b => b.onclick = () => setMode(b.dataset.t));
  $('#aform').onsubmit = e => { e.preventDefault(); const r = mode === 'login' ? Store.login($('#ae').value, $('#ap').value) : Store.register({ name: $('#an').value, email: $('#ae').value, password: $('#ap').value, role: 'driver' }); if (r.error) { $('#aerr').textContent = r.error; return; } boot(); };
  $$('[data-demo]').forEach(b => b.onclick = () => { setMode('login'); $('#ae').value = b.dataset.demo; $('#ap').value = '123456'; $('#aform').requestSubmit(); });
}

/* ---------- الغلاف ---------- */
function buildShell() {
  const u = App.user;
  $('#app').innerHTML = `<div class="shell"><aside class="sidebar"><div class="brand"><div class="logo">${icon('fuel', 24)}</div><div>شكد لتر<small>إدارة الوقود الذكية</small></div></div>
    <nav class="nav">${NAV.map(g => { const its = g.items.filter(i => App.can(i.k)); return its.length ? `<div class="nav-group">${g.g}</div>${its.map(i => `<a data-k="${i.k}" href="#/${i.k}">${icon(i.i, 20)}<span>${i.t}</span>${i.badge ? '<span class="badge-n" id="navSec" style="display:none"></span>' : ''}</a>`).join('')}` : ''; }).join('')}
      <div class="nav-group">الذكاء</div><a id="navAI">${icon('sparkle', 20)}<span>المساعد الذكي</span></a></nav>
    <div class="side-user"><div class="avatar">${esc(u.name[0])}</div><div style="flex:1;min-width:0"><div class="nm">${esc(u.name)}</div><div class="rl">${ROLE_AR[u.role]}</div></div><button class="icon-btn" id="logout" title="تسجيل الخروج" style="background:transparent;border-color:rgba(255,255,255,.12);color:#a9b7cc">${icon('logout', 18)}</button></div></aside>
    <div class="main"><header class="topbar"><button class="icon-btn menu-btn" id="menuBtn">${icon('menu', 20)}</button><div><h1 id="ptitle"></h1><div class="crumb">${esc(Store.db.settings.company)}</div></div>
      <div class="top-actions"><button class="btn btn-sm btn-primary" id="quickFill">${icon('fuel', 16)} تعبئة جديدة</button><button class="icon-btn" id="bell" title="التنبيهات">${icon('bell', 19)}<span class="dot" id="bellN"></span></button><button class="icon-btn" id="themeBtn" title="الوضع الليلي"></button></div></header>
      <main class="content" id="content"></main></div></div>
    <div id="chatWrap"><button class="fab" id="fab" title="المساعد الذكي">${icon('sparkle', 28)}</button>
    <div class="chat" id="chat"><div class="chat-h"><div class="avatar">${icon('sparkle', 22)}</div><div style="flex:1"><b>مساعد شكد لتر</b><small>يحلل بياناتك ويجاوب فوراً</small></div><button class="icon-btn" id="chatX" style="background:rgba(255,255,255,.15);border:0;color:#fff">${icon('x', 18)}</button></div>
      <div class="chat-body" id="cb"></div><div class="chips" id="cchips"></div><form class="chat-in" id="cform"><input id="cin" placeholder="اسألني: تقرير اليوم، في تلاعب؟…" autocomplete="off"><button class="btn btn-primary" style="padding:10px 14px" type="submit">${icon('send', 18)}</button></form></div></div>`;
  applyTheme(localStorage.getItem('fg_theme') || 'light');
  $('#themeBtn').onclick = () => applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  $('#logout').onclick = () => { Store.session.clear(); location.hash = ''; showAuth(); };
  $('#menuBtn').onclick = () => $('.sidebar').classList.toggle('open');
  $('#quickFill').onclick = () => addFilling();
  $('#bell').onclick = () => { const a = App.alerts(); const m = UI.modal({ title: `التنبيهات (${a.length})`, body: a.length ? a.map(x => `<a class="alert ${x.sev}" href="${x.link}" data-close style="display:flex"><div class="ai ${x.sev === 'high' ? 'g-rose' : x.sev === 'medium' ? 'g-amber' : 'g-blue'}">${icon(x.ic, 18)}</div><div><b>${esc(x.title)}</b><span>${esc(x.text)}</span></div></a>`).join('') : UI.empty('لا توجد تنبيهات 🎉') }); $$('[data-close]', m.el).forEach(l => l.addEventListener('click', m.close)); };
  initChat();
}

/* ---------- المساعد الذكي ---------- */
function initChat() {
  const body = $('#cb'), chat = $('#chat'), CH = ['تقرير اليوم', 'تقرير الشهر', 'في تلاعب؟', 'ميزانية الشهر القادم', 'الصيانة', 'أفضل سائق', 'أكثر مركبة تصرف', 'نصائح توفير', 'البراد'];
  const add = (h, who) => { const d = document.createElement('div'); d.className = 'msg ' + who; d.innerHTML = h; body.appendChild(d); body.scrollTop = body.scrollHeight; return d; };
  const ask = q => { q = q.trim(); if (!q) return; add(esc(q), 'user'); const t = add('<span class="typing"><i></i><i></i><i></i></span>', 'bot');
    setTimeout(() => { let h; try { h = Engine.assistant(q, App.scope()); } catch (e) { h = 'صار خطأ أثناء التحليل: ' + esc(e.message); } t.innerHTML = h; body.scrollTop = body.scrollHeight; }, 550 + Math.random() * 400); };
  add(`هلا <b>${esc(App.user.name.split(' ')[0])}</b> 👋<br>أني مساعد شكد لتر. أحلل بياناتك وأجاوبك: تقارير يومية وشهرية، التلاعب، الميزانية، الصيانة والسائقين. اختار من الأسفل أو اكتب سؤالك.`, 'bot');
  $('#cchips').innerHTML = CH.map(c => `<button class="chip" type="button">${c}</button>`).join('');
  $('#cchips').addEventListener('click', e => { const c = e.target.closest('.chip'); if (c) ask(c.textContent); });
  $('#cform').onsubmit = e => { e.preventDefault(); const i = $('#cin'); ask(i.value); i.value = ''; };
  const toggle = () => { chat.classList.toggle('open'); if (chat.classList.contains('open')) setTimeout(() => $('#cin').focus(), 100); };
  $('#fab').onclick = toggle; $('#chatX').onclick = toggle; $('#navAI').onclick = () => { $('.sidebar').classList.remove('open'); chat.classList.add('open'); };
}

/* ---------- التشغيل ---------- */
function boot() {
  Store.load(); const u = Store.currentUser();
  if (!u) { showAuth(); return; }
  App.user = u; buildShell(); App.render();
  if (!App._evt) { App._evt = Sim.onEvent(e => { if (!App.user || (App.user.role === 'driver' && !Store.db.vehicles.some(v => v.id === e.vehicleId && v.driverId === App.user.id))) return; UI.toast(`🚨 ${vById(e.vehicleId)?.plate || ''}: ${(E.EVT[e.type] || {}).t || e.type}`, e.severity === 'high' ? 'err' : undefined); App.refreshBadges(); }); }
  Sim.start();
}
window.addEventListener('hashchange', () => { if (App.user) App.render(); });
document.addEventListener('DOMContentLoaded', () => {
  applyTheme(localStorage.getItem('fg_theme') || 'light'); Charts.initTip(); boot();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => { });
});
App.render = App.render.bind(App);
