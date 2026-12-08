/* أدوات الواجهة المشتركة */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const { num, money, esc, fmtDate, fmtDT, dayKey, sum, avg, clamp } = Engine;

const UI = {
  toast(msg, type = '') {
    const t = document.createElement('div'); t.className = 'toast ' + type; t.textContent = msg;
    $('#toasts').appendChild(t); setTimeout(() => { t.style.transition = '.3s'; t.style.opacity = 0; setTimeout(() => t.remove(), 300); }, 3200);
  },
  modal({ title, body, footer = '', size = '' }) {
    const bg = document.createElement('div'); bg.className = 'modal-bg';
    bg.innerHTML = `<div class="modal ${size}" role="dialog" aria-modal="true"><div class="modal-h"><h3>${title}</h3><button class="icon-btn" data-x aria-label="إغلاق">${icon('x', 18)}</button></div><div class="modal-b">${body}</div>${footer ? `<div class="modal-f">${footer}</div>` : ''}</div>`;
    document.body.appendChild(bg);
    const close = () => { bg.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = e => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    bg.addEventListener('mousedown', e => { if (e.target === bg) close(); });
    $('[data-x]', bg).onclick = close;
    return { el: bg, close, $: s => $(s, bg), $$: s => $$(s, bg) };
  },
  confirm(msg, ok = 'تأكيد', danger = true) {
    return new Promise(res => {
      const m = UI.modal({ title: 'تأكيد الإجراء', body: `<p style="font-size:15px">${msg}</p>`, footer: `<button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="cok">${ok}</button><button class="btn" id="cno">إلغاء</button>` });
      $('#cok', m.el).onclick = () => { m.close(); res(true); }; $('#cno', m.el).onclick = () => { m.close(); res(false); };
    });
  },
  fieldHtml(f) {
    const span = f.span === 2 ? 'style="grid-column:1/-1"' : '';
    if (f.type === 'checkbox') return `<div class="field" ${span}><label class="check"><input type="checkbox" name="${f.name}" ${f.value ? 'checked' : ''}> ${f.label}</label></div>`;
    let ctl;
    if (f.type === 'select') ctl = `<select name="${f.name}">${f.options.map(o => `<option value="${esc(o.v)}" ${String(o.v) === String(f.value) ? 'selected' : ''}>${esc(o.t)}</option>`).join('')}</select>`;
    else if (f.type === 'textarea') ctl = `<textarea name="${f.name}">${esc(f.value || '')}</textarea>`;
    else ctl = `<input name="${f.name}" type="${f.type || 'text'}" value="${esc(f.value ?? '')}" ${f.min != null ? `min="${f.min}"` : ''} ${f.max != null ? `max="${f.max}"` : ''} ${f.step ? `step="${f.step}"` : ''} ${f.placeholder ? `placeholder="${esc(f.placeholder)}"` : ''} ${f.dir ? `dir="${f.dir}"` : ''} ${f.readonly ? 'readonly style="opacity:.7;cursor:not-allowed"' : ''} autocomplete="off">`;
    return `<div class="field" ${span}><label>${f.label}</label>${ctl}${f.hint ? `<small style="color:var(--muted)">${f.hint}</small>` : ''}</div>`;
  },
  /* نموذج عام: يرجع الدالة onSubmit(values) نصاً للخطأ أو undefined للنجاح */
  form({ title, fields, submit = 'حفظ', size = '', onInput, onSubmit, intro = '' }) {
    const m = UI.modal({ title, size, body: `${intro}<form id="gform" novalidate><div class="grid2">${fields.map(UI.fieldHtml).join('')}</div><div id="fhint" style="margin:4px 0 8px"></div><div class="err" id="ferr"></div></form>`,
      footer: `<button class="btn btn-primary" id="fsub">${icon('check', 18)} ${submit}</button><button class="btn" id="fcancel">إلغاء</button>` });
    const el = n => $(`[name="${n}"]`, m.el);
    const get = n => { const e = el(n); return e ? (e.type === 'checkbox' ? e.checked : e.value) : undefined; };
    const set = (n, v) => { const e = el(n); if (e) { if (e.type === 'checkbox') e.checked = !!v; else e.value = v; } };
    const values = () => Object.fromEntries(fields.map(f => { let v = get(f.name); if (f.type === 'number') v = v === '' ? NaN : parseFloat(v); return [f.name, v]; }));
    const api = { get, set, values, hint: h => { $('#fhint', m.el).innerHTML = h || ''; }, setOptions: (n, opts, val) => { el(n).innerHTML = opts.map(o => `<option value="${esc(o.v)}">${esc(o.t)}</option>`).join(''); if (val != null) el(n).value = val; } };
    $('#fcancel', m.el).onclick = m.close;
    const submitFn = async () => {
      const btn = $('#fsub', m.el); if (btn.disabled) return; btn.disabled = true; let err;
      try { err = await onSubmit(values(), api); } catch (e) { err = 'خطأ: ' + e.message; }
      btn.disabled = false;
      if (err) { $('#ferr', m.el).textContent = err; $('.modal', m.el).animate([{ transform: 'translateX(-8px)' }, { transform: 'translateX(8px)' }, { transform: 'none' }], { duration: 220 }); }
      else m.close();
    };
    $('#fsub', m.el).onclick = submitFn;
    $('#gform', m.el).addEventListener('submit', e => { e.preventDefault(); submitFn(); });
    if (onInput) { m.el.addEventListener('input', e => onInput(e.target.name, api)); m.el.addEventListener('change', e => onInput(e.target.name, api)); onInput(null, api); }
    const first = $('input,select', m.el); first && first !== $('[data-x]', m.el) && setTimeout(() => first.focus(), 60);
    return m;
  },
  badge: (t, c = 'b-mute', ic = '') => `<span class="badge ${c}">${ic ? icon(ic, 13) : ''}${t}</span>`,
  kpi({ ic, grad, label, value, unit = '', trend = '', dir = '', glow }) {
    return `<div class="kpi" ${glow ? `style="--glow:${glow}"` : ''}><div class="ic ${grad}">${icon(ic, 22)}</div><div class="lb">${label}</div><div class="vl">${value} <small>${unit}</small></div>${trend ? `<div class="tr ${dir}">${trend}</div>` : ''}</div>`;
  },
  card(title, body, { sub = '', right = '', cls = '', ic = '' } = {}) {
    return `<div class="card ${cls}"><div class="card-h">${ic ? `<span style="color:var(--primary)">${icon(ic, 20)}</span>` : ''}<h3>${title}</h3>${sub ? `<span class="sub">${sub}</span>` : ''}<div class="right">${right}</div></div>${body}</div>`;
  },
  download(name, content, type = 'text/csv;charset=utf-8') {
    const blob = new Blob(['﻿' + content], { type }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  },
  csv(rows) { return rows.map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n'); },
  rateWord(s) { return s >= 85 ? ['ممتاز', 'var(--ok)'] : s >= 70 ? ['زين', 'var(--ok)'] : s >= 50 ? ['انتبه', 'var(--warn)'] : ['خطر', 'var(--danger)']; },
  ring(score, { size = 74, invert = false } = {}) { const [w, c] = invert ? UI.riskWord(score) : UI.rateWord(score); return `<div class="score-ring" title="${Math.round(score)} من 100" style="--p:${invert ? 100 - score : score};--c:${c};width:${size}px;height:${size}px"><b style="width:${size - 16}px;height:${size - 16}px;font-size:${size > 60 ? 14 : 12}px">${w}</b></div>`; },
  riskWord(r) { return r >= 60 ? ['خطر', 'var(--danger)'] : r >= 30 ? ['انتبه', 'var(--warn)'] : ['سليمة', 'var(--ok)']; },
  empty: (t = 'لا توجد بيانات') => `<div class="empty">${icon('info', 28)}<div>${t}</div></div>`,
  trend(cur, prev, goodWhenDown = true) {
    if (!prev) return { trend: '', dir: '' };
    const p = (cur / prev - 1) * 100, up = p >= 0, a = Math.abs(p);
    if (a < 4) return { trend: '● تقريباً مثل الشهر الماضي', dir: '' };
    return { trend: `${up ? '▲ أكثر' : '▼ أقل'} ${a > 25 ? 'بكثير' : 'شوية'} من الشهر الماضي`, dir: (up === goodWhenDown) ? 'up' : 'down' };
  }
};
