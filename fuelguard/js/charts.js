/* رسوم بيانية SVG خفيفة بدون مكتبات */
const Charts = (() => {
  const PAL = ['#14b8a6', '#6366f1', '#f59e0b', '#ef4444', '#38bdf8', '#a855f7', '#22c55e', '#ec4899'];
  let gid = 0;
  const short = n => n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(n >= 1e4 ? 0 : 1) + 'K' : String(Math.round(n));
  function niceMax(v) { if (v <= 0) return 1; const p = 10 ** Math.floor(Math.log10(v)), f = v / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p; }

  /* خط + منطقة + توقع + ميزانية */
  function line({ points, budget, w = 640, h = 280, color = '#14b8a6', fmt = short, tipFmt }) {
    const id = 'g' + (++gid), L = 54, R = 18, T = 18, B = 34, iw = w - L - R, ih = h - T - B;
    const all = points.flatMap(p => [p.value, p.hi || 0, p.lo || 0]).concat(budget ? [budget] : []);
    const max = niceMax(Math.max(...all) * 1.05), n = points.length;
    const X = i => L + (n === 1 ? iw / 2 : i * iw / (n - 1)), Y = v => T + ih - v / max * ih;
    const hist = points.filter(p => !p.forecast), fc = points.filter(p => p.forecast);
    const hi = points.indexOf(hist[hist.length - 1]);
    let svg = `<svg class="chart" viewBox="0 0 ${w} ${h}"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".35"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>`;
    for (let i = 0; i <= 4; i++) { const v = max / 4 * i, y = Y(v); svg += `<line class="grid" x1="${L}" x2="${w - R}" y1="${y}" y2="${y}"/><text x="${L - 8}" y="${y + 4}" text-anchor="end">${fmt(v)}</text>`; }
    points.forEach((p, i) => svg += `<text x="${X(i)}" y="${h - 10}" text-anchor="middle">${p.label}</text>`);
    if (budget) svg += `<line x1="${L}" x2="${w - R}" y1="${Y(budget)}" y2="${Y(budget)}" stroke="#ef4444" stroke-width="1.5" stroke-dasharray="6 5"/><text x="${L + 8}" y="${Y(budget) - 6}" text-anchor="end" style="fill:#ef4444;font-weight:700">الميزانية</text>`;
    if (fc.length) {
      const seg = [points[hi], ...fc].filter(Boolean), idx = seg.map(p => points.indexOf(p));
      const up = seg.map((p, k) => `${X(idx[k])},${Y(p.hi ?? p.value)}`), lo = seg.map((p, k) => `${X(idx[k])},${Y(p.lo ?? p.value)}`).reverse();
      svg += `<polygon points="${up.concat(lo).join(' ')}" fill="${color}" opacity=".12"/>`;
      svg += `<polyline fill="none" stroke="${color}" stroke-width="2.5" stroke-dasharray="7 6" points="${seg.map((p, k) => `${X(idx[k])},${Y(p.value)}`).join(' ')}"/>`;
    }
    if (hist.length) {
      const pts = hist.map(p => `${X(points.indexOf(p))},${Y(p.value)}`);
      svg += `<polygon points="${X(0)},${T + ih} ${pts.join(' ')} ${X(hi)},${T + ih}" fill="url(#${id})"/><polyline class="draw" fill="none" stroke="${color}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" points="${pts.join(' ')}"/>`;
    }
    points.forEach((p, i) => {
      const t = (tipFmt ? tipFmt(p) : `${p.label}: ${fmt(p.value)}`);
      svg += `<circle class="bar-r" data-tip="${t}" cx="${X(i)}" cy="${Y(p.value)}" r="${p.forecast ? 5.5 : 5}" fill="${p.forecast ? '#fff' : color}" stroke="${color}" stroke-width="3"/>`;
    });
    return svg + '</svg>';
  }

  /* أعمدة */
  function bars({ items, w = 640, h = 260, fmt = short, color = '#14b8a6', line: ln }) {
    const L = 50, R = 12, T = 14, B = 36, iw = w - L - R, ih = h - T - B, n = items.length;
    const max = niceMax(Math.max(...items.map(i => i.value), ...(ln ? [ln] : [0])) * 1.05), bw = Math.min(46, iw / n * 0.58), step = iw / n;
    let svg = `<svg class="chart" viewBox="0 0 ${w} ${h}">`;
    for (let i = 0; i <= 4; i++) { const v = max / 4 * i, y = T + ih - v / max * ih; svg += `<line class="grid" x1="${L}" x2="${w - R}" y1="${y}" y2="${y}"/><text x="${L - 8}" y="${y + 4}" text-anchor="end">${fmt(v)}</text>`; }
    items.forEach((it, i) => {
      const bh = it.value / max * ih, x = L + step * i + (step - bw) / 2, y = T + ih - bh;
      svg += `<rect class="bar-r" data-tip="${it.tip || it.label + ': ' + fmt(it.value)}" x="${x}" y="${y}" width="${bw}" height="${bh}" rx="7" fill="${it.color || color}"><animate attributeName="height" from="0" to="${bh}" dur=".7s" fill="freeze"/><animate attributeName="y" from="${T + ih}" to="${y}" dur=".7s" fill="freeze"/></rect>`;
      svg += `<text x="${x + bw / 2}" y="${h - 14}" text-anchor="middle">${it.label}</text>`;
    });
    if (ln) { const y = T + ih - ln / max * ih; svg += `<line x1="${L}" x2="${w - R}" y1="${y}" y2="${y}" stroke="#ef4444" stroke-width="1.5" stroke-dasharray="6 5"/>`; }
    return svg + '</svg>';
  }

  /* دونات */
  function donut({ items, size = 190, center }) {
    const tot = items.reduce((s, i) => s + i.value, 0) || 1, r = 70, c = 2 * Math.PI * r;
    let off = 0, arcs = '';
    items.forEach((it, i) => {
      const len = it.value / tot * c, col = it.color || PAL[i % PAL.length];
      arcs += `<circle class="bar-r" data-tip="${it.label}: ${it.tipVal ?? short(it.value)} (${Math.round(it.value / tot * 100)}%)" cx="100" cy="100" r="${r}" fill="none" stroke="${col}" stroke-width="26" stroke-dasharray="${Math.max(len - 2, 0)} ${c - Math.max(len - 2, 0)}" stroke-dashoffset="${-off}" transform="rotate(-90 100 100)"/>`;
      off += len;
    });
    const leg = items.map((it, i) => `<div><i style="background:${it.color || PAL[i % PAL.length]}"></i>${it.label} <span style="color:var(--muted)">${Math.round(it.value / tot * 100)}%</span></div>`).join('');
    return `<div class="donut-wrap"><svg viewBox="0 0 200 200" width="${size}" height="${size}">${arcs}<text x="100" y="96" text-anchor="middle" style="font-size:22px;font-weight:800;fill:var(--text)">${center?.[0] ?? ''}</text><text x="100" y="116" text-anchor="middle" style="font-size:11px">${center?.[1] ?? ''}</text></svg><div class="donut-leg">${leg}</div></div>`;
  }

  /* أشرطة أفقية HTML */
  function hbars(items, fmt = short) {
    const max = Math.max(...items.map(i => i.value), 1);
    return items.map(i => `<div style="margin-bottom:13px"><div class="meter"><span>${i.label}</span><span>${i.text ?? fmt(i.value)}</span></div><div class="bar ${i.cls || ''}"><i style="width:${i.value / max * 100}%;${i.color ? 'background:' + i.color : ''}"></i></div></div>`).join('');
  }

  function spark(vals, color = '#14b8a6', w = 110, h = 34) {
    if (vals.length < 2) return '';
    const max = Math.max(...vals), min = Math.min(...vals), rg = max - min || 1;
    const pts = vals.map((v, i) => `${i * w / (vals.length - 1)},${h - 4 - (v - min) / rg * (h - 8)}`).join(' ');
    return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }

  /* تلميح عام */
  function initTip() {
    const tip = document.getElementById('tip');
    document.addEventListener('mousemove', e => {
      const t = e.target.closest && e.target.closest('[data-tip]');
      if (t) { tip.textContent = t.getAttribute('data-tip'); tip.style.opacity = 1; tip.style.left = (e.clientX + 14) + 'px'; tip.style.top = (e.clientY - 38) + 'px'; }
      else tip.style.opacity = 0;
    });
  }
  return { PAL, line, bars, donut, hbars, spark, initTip, short };
})();
