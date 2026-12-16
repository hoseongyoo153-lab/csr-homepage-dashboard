// 공통 도구: 월 목록, 선택 기간(A), 비교 기간(B)
window.LX = {
  PAGES: ['기업후원 소개', '함께하는 기업', '기업후원 소식', '뉴스레터'],
  short(m) { const [y, mm] = m.split('-'); return y.slice(2) + '.' + (+mm); },
  long(m) { const [y, mm] = m.split('-'); return y + '년 ' + (+mm) + '월'; },
  dot(m) { const [y, mm] = m.split('-'); return y + '.' + (+mm); },
  span(ms) { const l = ms.filter(Boolean); return l.length ? (l.length === 1 ? LX.dot(l[0]) : LX.dot(l[0]) + '~' + LX.dot(l[l.length - 1])) : '—'; },
  months() {
    const v = dash.data('visitors');
    return v.status === 'ok' ? [...new Set(v.data.map((r) => r.month))].sort() : [];
  },
  range() {
    const all = LX.months();
    if (!all.length) return { all, sel: [] };
    const p = dash.params();
    let s = all.includes(p.start) ? p.start : all[0];
    let e = all.includes(p.end) ? p.end : all[all.length - 1];
    if (s > e) [s, e] = [e, s];
    return { all, s, e, sel: all.filter((m) => m >= s && m <= e) };
  },
  addMonth(m, k) {
    const [y, mo] = m.split('-').map(Number);
    const d = new Date(Date.UTC(y, mo - 1 + k, 1));
    return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0');
  },
  // 비교 기간 B: A의 i번째 달과 짝이 되는 달 목록 (데이터가 없는 달은 null)
  cmpCalc(all, sel, p) {
    const mode = ['prev', 'yoy', 'custom'].includes(p.cmp) ? p.cmp : 'off';
    if (mode === 'off' || !sel.length) return { on: false, mode: 'off', b: [], list: [] };
    const prevList = sel.map((m, i) => LX.addMonth(sel[0], i - sel.length));
    let list;
    if (mode === 'prev') list = prevList;
    else if (mode === 'yoy') list = sel.map((m) => LX.addMonth(m, -12));
    else {
      let cs = all.includes(p.cstart) ? p.cstart : null, ce = all.includes(p.cend) ? p.cend : null;
      const ok = prevList.filter((m) => all.includes(m));
      cs = cs || ok[0] || all[0];
      ce = ce || ok[ok.length - 1] || all[0];
      if (cs > ce) [cs, ce] = [ce, cs];
      list = all.filter((m) => m >= cs && m <= ce);
    }
    const b = sel.map((_, i) => (list[i] && all.includes(list[i]) ? list[i] : null));
    return { on: true, mode, b, list, extra: Math.max(0, list.length - sel.length) };
  },
  cmp() { const { all, sel } = LX.range(); return LX.cmpCalc(all, sel, dash.params()); },
  fmt: d3.format(','),
  hidden: new Set(),
  newsPage: 0,
  newsKey: '',
  tip(el) {
    let t = el.querySelector('.lx-tip');
    if (!t) { t = document.createElement('div'); t.className = 'lx-tip'; el.appendChild(t); }
    t.hidden = true;
    return t;
  },
  placeTip(el, t, x, y) {
    const w = el.clientWidth, tw = t.offsetWidth;
    t.style.left = Math.max(0, Math.min(w - tw, x + 12)) + 'px';
    t.style.top = Math.max(0, y - 10) + 'px';
  },
  tipLines(tip, lines) {
    tip.replaceChildren();
    for (const [txt, color, cls] of lines) {
      const q = document.createElement('div'); q.textContent = txt;
      if (color) q.style.color = color;
      if (cls) q.className = cls;
      tip.appendChild(q);
    }
  },
};

// 리드 항목 규칙 (월별)
dash.calc('leads', {
  inputs: ['lead_events', 'nl_manual', 'inq_manual'],
  fn: (events, nlManual, inqManual) => {
    const s = (v) => (v == null ? '' : String(v));
    const isLink = (r) => r.eventName === 'link_click';
    const RULES = [
      { item: '1-1', start: '2025-07', test: (r) => isLink(r) && (
          (r.link_click_id === 'flt-btn-donation' && r.link_click_url === 'javascript:void(0);') ||
          (s(r.link_click_url).includes('/supportGuide/enterpriseSupportInquiry') && r.pagePath !== '/supportGuide/enterpriseSupportInquiry')) },
      { item: '1-2', start: '2025-12', test: (r) => r.eventName === 'generate_lead' && r.lead_moti !== 'footer' },
      { item: '2-1', start: '2026-11', test: (r) => isLink(r) && r.link_click_id === 'support-btn-proposal' },
      { item: '2-2', start: '2026-11', test: (r) => r.eventName === 'file_download' && s(r.linkUrl).includes('/static/doc/') },
      { item: '3', start: '2025-07', test: (r) => isLink(r) && s(r.pagePath).startsWith('/supportGuide/enterpriseSupportInfo') && s(r.link_click_url).includes('issuu') },
      { item: '4', start: '2026-06', test: (r) => isLink(r) && s(r.pagePath).startsWith('/supportGuide/enterpriseCSRLetter') && r.link_click_text === '뉴스레터 구독하기' },
    ];
    const months = LX.months().length ? LX.months() : [...new Set(events.map((r) => r.month))].sort();
    const cell = {};
    for (const rule of RULES) for (const m of months) cell[m + '|' + rule.item] = m < rule.start ? null : 0;
    for (const r of events) for (const rule of RULES) {
      const k = r.month + '|' + rule.item;
      if (cell[k] != null && rule.test(r)) cell[k] += Number(r.eventCount) || 0;
    }
    // 문의 제출 완료: GA4 기록이 없는 2025.7~11은 기존 성과 시트 값으로 채움
    for (const r of inqManual) if (r.month + '|1-2' in cell && cell[r.month + '|1-2'] == null) cell[r.month + '|1-2'] = Number(r.count) || 0;
    // CSR 뉴스레터 신청 완료 = 관리자 신청 목록에서 테스트를 뺀 건수 (2026.6 신청 양식 도입부터)
    const nl = {};
    for (const r of nlManual) nl[r.month] = Number(r.count) || 0;
    for (const m of months) cell[m + '|nl'] = m < '2026-06' ? null : (nl[m] || 0);
    // 1차 개편 테스트 기간 제외
    const EXCLUDE = {};
    for (const [item, ms] of Object.entries(EXCLUDE)) for (const m of ms) if (m + '|' + item in cell) cell[m + '|' + item] = null;
    const out = [];
    for (const item of ['1-1', '1-2', '2-1', '2-2', '3', '4', 'nl']) for (const m of months) out.push({ month: m, item, count: cell[m + '|' + item] });
    // 리드 제출 총계 = 문의 제출 완료 + 사업제안서 다운로드 + CSR 뉴스레터 신청 완료
    for (const m of months) {
      const inq = cell[m + '|1-2'];
      out.push({ month: m, item: 'total', count: inq == null ? null : inq + (cell[m + '|2-2'] || 0) + (cell[m + '|nl'] || 0) });
    }
    return out;
  },
});

// 선택 기간(A) 합계와 비교 기간(B)
dash.calc('kpi', {
  inputs: ['visitors', 'leads'],
  fn: (visitors, leads) => {
    const p = dash.params();
    const all = [...new Set(visitors.map((r) => r.month))].sort();
    if (!all.length) return [];
    let s = all.includes(p.start) ? p.start : all[0];
    let e = all.includes(p.end) ? p.end : all[all.length - 1];
    if (s > e) [s, e] = [e, s];
    const cur = all.filter((m) => m >= s && m <= e);
    const cmp = LX.cmpCalc(all, cur, p);
    let prev;
    if (cmp.mode === 'custom') prev = cmp.list;
    else if (cmp.on) prev = cmp.b.filter(Boolean);
    else { const i0 = all.indexOf(s); prev = i0 >= cur.length ? all.slice(i0 - cur.length, i0) : []; }
    const prevFull = cmp.mode === 'custom' ? prev.length > 0 : prev.length === cur.length;
    const sumV = (ms) => d3.sum(visitors.filter((r) => ms.includes(r.month)), (r) => +r.activeUsers);
    const byItem = (item, ms) => {
      const c = leads.filter((r) => r.item === item && ms.includes(r.month) && r.count != null);
      return { sum: c.length ? d3.sum(c, (r) => r.count) : null, full: ms.length > 0 && c.length === ms.length, months: c.map((r) => r.month) };
    };
    const chg = (a, b) => (a == null || b == null || b === 0 ? null : (a - b) / b);
    const out = [];
    const v = sumV(cur), pv = prev.length && prevFull ? sumV(prev) : null;
    out.push({ metric: 'visitors', value: v, prev: pv, change: chg(v, pv) });
    for (const item of ['total', '1-1', '1-2', '2-1', '2-2', '3', '4', 'nl']) {
      const c = byItem(item, cur), pr = byItem(item, prev);
      const pval = prevFull && pr.full ? pr.sum : null;
      out.push({ metric: item, value: c.sum, prev: pval, change: chg(c.sum, pval) });
    }
    const rateOn = (ms, num, den) => {
      let use = byItem(num, ms).months;
      if (den !== 'visitors') { const dm = byItem(den, ms).months; use = use.filter((m) => dm.includes(m)); }
      const nv = d3.sum(leads.filter((r) => r.item === num && use.includes(r.month)), (r) => r.count);
      const dv = den === 'visitors' ? sumV(use) : d3.sum(leads.filter((r) => r.item === den && use.includes(r.month)), (r) => r.count);
      return { value: use.length && dv ? nv / dv : null, months: use.length, num: nv, den: dv };
    };
    for (const [metric, num, den] of [['r0', '1-2', 'visitors'], ['r4', '1-1', 'visitors'], ['r1', '1-2', '1-1'], ['r3', '2-2', 'visitors'], ['r5', '2-1', 'visitors'], ['r2', '2-2', '2-1']]) {
      const a = rateOn(cur, num, den), b = prev.length ? rateOn(prev, num, den) : { value: null };
      out.push({ metric, value: a.value, prev: b.value, change: a.value != null && b.value != null ? a.value - b.value : null, months: a.months, num: a.num, den: a.den });
    }
    return out;
  },
});

// 후원소식 순위 (선택 기간 합계, 비교 기간 조회수 함께)
dash.calc('news_rank', {
  inputs: ['news'],
  fn: (news) => {
    const p = dash.params();
    const all = [...new Set(news.map((r) => r.month))].sort();
    let s = all.includes(p.start) ? p.start : all[0], e = all.includes(p.end) ? p.end : all[all.length - 1];
    if (s > e) [s, e] = [e, s];
    const cur = all.filter((m) => m >= s && m <= e);
    const cmp = LX.cmpCalc(all, cur, p);
    const bSet = new Set(cmp.mode === 'custom' ? cmp.list : cmp.b.filter(Boolean));
    const by = new Map();
    for (const r of news) {
      const inA = r.month >= s && r.month <= e, inB = bSet.has(r.month);
      if (!inA && !inB) continue;
      if (p.ntype && r.type !== p.ntype) continue;
      const k = String(r.newsIdx);
      const o = by.get(k) || { newsIdx: k, title: r.title, type: r.type, category: r.category, status: r.status, postDate: r.postDate || '', url: r.url, views: 0, viewsB: cmp.on ? 0 : null };
      if (inA) o.views += Number(r.views) || 0;
      if (inB) o.viewsB += Number(r.views) || 0;
      by.set(k, o);
    }
    const rows = [...by.values()].filter((r) => r.views > 0).sort((a, b) => b.views - a.views || Number(b.newsIdx) - Number(a.newsIdx));
    rows.forEach((r, i) => { r.rank = i + 1; });
    return rows;
  },
});

// 기간 선택: 연도·월 따로 고르기
function lxPick(sel, part) {
  const which = sel.getAttribute('data-which');
  const { all, s, e } = LX.range();
  let cur;
  if (which === 'start') cur = s;
  else if (which === 'end') cur = e;
  else { const c = LX.cmp(); cur = c.list && c.list.length ? (which === 'cstart' ? c.list[0] : c.list[c.list.length - 1]) : null; }
  if (!cur || !all.includes(cur)) { sel.replaceChildren(); return; }
  const years = [...new Set(all.map((m) => m.slice(0, 4)))];
  const y = cur.slice(0, 4);
  const isStart = which === 'start' || which === 'cstart';
  if (part === 'y') {
    sel.replaceChildren(...years.map((v) => new Option(v + '년', v)));
    sel.value = y;
    sel.onchange = () => {
      const ms = all.filter((m) => m.startsWith(sel.value));
      const want = sel.value + cur.slice(4);
      const pick = ms.includes(want) ? want : (isStart ? ms[0] : ms[ms.length - 1]);
      dash.setParams({ [which]: pick });
    };
  } else {
    const ms = all.filter((m) => m.startsWith(y));
    sel.replaceChildren(...ms.map((m) => new Option(Number(m.slice(5)) + '월', m)));
    sel.value = cur;
    sel.onchange = () => dash.setParams({ [which]: sel.value });
  }
}
dash.draw('sel-y', (sel) => lxPick(sel, 'y'));
dash.draw('sel-m', (sel) => lxPick(sel, 'm'));

document.querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', () => {
  const all = LX.months();
  if (!all.length) return;
  const e = all[all.length - 1];
  const q = b.getAttribute('data-q');
  let s = all[0];
  if (q === 'ytd') s = all.find((m) => m.startsWith(e.slice(0, 4))) || all[0];
  else if (q !== 'all') s = all[Math.max(0, all.length - Number(q))];
  dash.setParams({ start: s, end: e });
}));
document.querySelectorAll('[data-cmp]').forEach((b) => b.addEventListener('click', () => {
  const mode = b.getAttribute('data-cmp');
  if (mode === 'custom') {
    const p = dash.params();
    const { all, sel } = LX.range();
    if (!all.includes(p.cstart) || !all.includes(p.cend)) {
      const c = LX.cmpCalc(all, sel, { cmp: 'prev' });
      const ok = c.b.filter(Boolean);
      dash.setParams({ cmp: 'custom', cstart: ok[0] || all[0], cend: ok[ok.length - 1] || all[0] });
      return;
    }
  }
  dash.setParams({ cmp: mode });
}));
document.querySelectorAll('[data-vm]').forEach((b) => b.addEventListener('click', () => dash.setParams({ vm: b.getAttribute('data-vm') })));
document.querySelectorAll('#news-type').forEach((sel) => sel.addEventListener('change', () => dash.setParams({ ntype: sel.value })));
// 후원소식 표: 한 페이지에 보이는 기사 수
document.querySelectorAll('#news-size').forEach((sel) => sel.addEventListener('change', () => {
  LX.newsSize = Number(sel.value) || 10;
  LX.newsPage = 0;
  dash.draw('news-body');
  dash.draw('news-pager');
}));

dash.onData(() => {
  const p = dash.params();
  const { all, s, e } = LX.range();
  const c = LX.cmp();
  document.querySelectorAll('[data-vm]').forEach((b) => b.setAttribute('aria-pressed', String((p.vm || 'activeUsers') === b.getAttribute('data-vm'))));
  document.querySelectorAll('[data-q]').forEach((b) => {
    const q = b.getAttribute('data-q');
    let on = false;
    if (all.length && e === all[all.length - 1]) {
      if (q === 'all') on = s === all[0];
      else if (q === 'ytd') on = s === all.find((m) => m.startsWith(e.slice(0, 4)));
      else on = s === all[Math.max(0, all.length - Number(q))];
    }
    b.setAttribute('aria-pressed', String(on));
  });
  document.querySelectorAll('[data-cmp]').forEach((b) => b.setAttribute('aria-pressed', String(c.mode === b.getAttribute('data-cmp'))));
  document.querySelectorAll('.lx-cmp-custom').forEach((x) => { x.hidden = c.mode !== 'custom'; });
  document.querySelectorAll('.lx-cmp-only').forEach((x) => { x.hidden = !c.on; });
  document.querySelectorAll('#news-type').forEach((sel) => { if (document.activeElement !== sel) sel.value = p.ntype || ''; });
});

// 머리말
dash.draw('h-range', (el) => {
  const { s, e } = LX.range();
  el.textContent = s ? (s === e ? LX.long(s) : LX.long(s) + '~' + LX.long(e)) + ' 동안' : '—';
});
function lxKpi(metric) {
  const k = dash.data('kpi');
  return k.status === 'ok' && k.data ? k.data.find((r) => r.metric === metric) : null;
}
const lxNum = (metric) => (el) => {
  const r = lxKpi(metric);
  el.textContent = r && r.value != null ? LX.fmt(r.value) : '—';
};
dash.draw('h-vis', lxNum('visitors'));
dash.draw('h-total', lxNum('total'));
dash.draw('asof', (el) => {
  const v = dash.data('visitors');
  const d = v.status === 'ok' && v.data.length ? v.data[0].lastDate : null;
  el.textContent = d ? d.replace(/-/g, '.') : '—';
});
dash.draw('prev-label', (el) => {
  const { sel } = LX.range();
  const c = LX.cmp();
  if (c.on) el.textContent = '비교 기간(' + LX.span(c.mode === 'custom' ? c.list : c.b) + ')';
  else el.textContent = sel.length ? '직전 ' + sel.length + '개월' : '직전 기간';
});
dash.draw('cmp-label', (el) => {
  const { sel } = LX.range();
  const c = LX.cmp();
  if (!c.on) { el.textContent = '비교를 켜면 그래프에 비교 기간이 연한 색으로 함께 나옵니다.'; return; }
  const missing = c.b.filter((m) => !m).length;
  let txt = 'A ' + LX.span(sel) + ' (진한 색)  vs  B ' + LX.span(c.mode === 'custom' ? c.list : c.b) + ' (연한 색)';
  if (missing) txt += ' · 짝이 없는 달 ' + missing + '개월은 비워 둡니다';
  if (c.extra) txt += ' · B가 ' + c.extra + '개월 더 길어 그래프에는 앞부분만 짝지었습니다(합계는 B 전체)';
  el.textContent = txt;
});

// 숫자 카드
dash.draw('kval', (el) => {
  const m = el.getAttribute('data-m');
  const k = dash.data('kpi');
  if (k.status === 'loading') return;
  if (k.status === 'error') { el.textContent = '불러오지 못함'; return; }
  const r = lxKpi(m);
  el.textContent = r && r.value != null ? LX.fmt(r.value) : '집계 전';
});
dash.draw('kchg', (el) => {
  const r = lxKpi(el.getAttribute('data-m'));
  el.className = 'lx-k-chg';
  if (!r || r.value == null) { el.textContent = ''; return; }
  const tag = LX.cmp().on ? 'B ' : '';
  if (r.change == null) { el.textContent = '비교 기간 데이터 없음'; el.classList.add('lx-flat'); return; }
  const pct = Math.round(r.change * 100);
  el.textContent = (pct > 0 ? '▲ ' : pct < 0 ? '▼ ' : '') + Math.abs(pct) + '% (' + tag + LX.fmt(r.prev) + ')';
  el.classList.add(pct > 0 ? 'lx-up' : pct < 0 ? 'lx-down' : 'lx-flat');
});
dash.draw('mtotal', (el) => {
  const r = lxKpi(el.getAttribute('data-m'));
  el.textContent = r && r.value != null ? LX.fmt(r.value) + '건' : (dash.data('kpi').status === 'ok' ? '집계 전' : '—');
});
const lxPct = (r, v) => (v * 100).toFixed(['r0', 'r3', 'r4', 'r5'].includes(r.metric) ? 2 : 1) + '%';
dash.draw('conv', (el) => {
  const r = lxKpi(el.getAttribute('data-m'));
  el.textContent = r && r.value != null ? lxPct(r, r.value) : (dash.data('kpi').status === 'ok' ? '집계 전' : '—');
});
dash.draw('conv-note', (el) => {
  const r = lxKpi(el.getAttribute('data-m'));
  if (dash.data('kpi').status !== 'ok') { el.textContent = '—'; return; }
  let txt = r && r.value != null ? r.months + '개월, ' + LX.fmt(r.num) + '건 / ' + LX.fmt(r.den) + (['r0', 'r3', 'r4', 'r5'].includes(r.metric) ? '명' : '건') : '선택 기간에 함께 집계된 달이 없습니다.';
  if (r && LX.cmp().on) txt += ' · B ' + (r.prev != null ? lxPct(r, r.prev) : '데이터 없음');
  el.textContent = txt;
});

// ── 그래프 공통 ──
const LX_NAME = { '1-1': '문의하기 클릭', '1-2': '문의 제출 완료', '2-1': '사업제안서 보기 클릭', '2-2': '사업제안서 다운로드 완료', '3': '파트너십 소개서 보기 클릭', '4': 'CSR 뉴스레터 구독하기 클릭', nl: 'CSR 뉴스레터 신청 완료' };
const LX_COLOR = { '1-2': 'var(--lx-c1)', '2-2': 'var(--lx-c2)', '3': 'var(--lx-green)', nl: 'var(--lx-c3)' };
const LX_B_OPACITY = 0.35;
const LX_EXCLUDED = {};
// 기능이 생긴 달부터만 그림: 사업제안서 2026.11, CSR 뉴스레터 2026.6
const LX_FROM = { '2-1': '2026-11', '2-2': '2026-11', '4': '2026-06', nl: '2026-06' };
function lxFrom(item) {
  const { sel } = LX.range();
  const c = LX.cmp();
  const f = LX_FROM[item];
  if (!f) return { sel, c };
  const keep = sel.map((m, i) => i).filter((i) => sel[i] >= f);
  return { sel: keep.map((i) => sel[i]), c: { ...c, b: keep.map((i) => (c.b[i] == null ? null : c.b[i])) } };
}
function lxEvents(sel) {
  const t = dash.data('timeline');
  return t.status === 'ok' ? t.data.filter((r) => sel.includes(r.month)) : [];
}
function lxLead(item, m) {
  const L = dash.data('leads');
  if (!m || L.status !== 'ok' || !L.data) return null;
  const r = L.data.find((d) => d.item === item && d.month === m);
  return r ? r.count : null;
}
function lxFrame(el, H, label) {
  el.replaceChildren();
  const W = el.clientWidth || 600;
  const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('height', H).attr('role', 'img').attr('aria-label', label);
  return { W, svg };
}
function lxGridY(svg, y, W, mg, ints) {
  const yt = ints ? y.ticks(4).filter((d) => Number.isInteger(d)) : y.ticks(4);
  svg.append('g').selectAll('line').data(yt).join('line').attr('x1', mg.l).attr('x2', W - mg.r).attr('y1', y).attr('y2', y).style('stroke', 'var(--cds-chart-grid)');
  svg.append('g').selectAll('text').data(yt).join('text').attr('x', mg.l - 6).attr('y', (d) => y(d) + 5).attr('text-anchor', 'end').text(LX.fmt);
}
function lxAxisX(svg, sel, cx, W, H, mg) {
  svg.append('line').attr('x1', mg.l).attr('x2', W - mg.r).attr('y1', H - mg.b).attr('y2', H - mg.b).style('stroke', 'var(--cds-chart-axis)');
  const gap = (W - mg.l - mg.r) / Math.max(1, sel.length);
  const g = svg.append('g');
  g.selectAll('text.xl').data(sel).join('text').attr('class', 'xl')
    .attr('x', (d) => cx(d)).attr('y', H - mg.b + 20).attr('text-anchor', 'middle')
    .style('font-size', gap < 34 ? '12px' : null).text((d) => Number(d.slice(5)) + (gap < 34 ? '' : '월'));
  g.selectAll('text.yr').data(sel.filter((d, i) => i === 0 || d.endsWith('-01'))).join('text').attr('class', 'yr')
    .attr('x', (d) => cx(d)).attr('y', H - mg.b + 38).attr('text-anchor', 'middle').style('font-weight', '700').text((d) => d.slice(0, 4));
}
// 빨간 시점 표시
function lxMarkers(svg, sel, xpos, mg) {
  for (const ev of lxEvents(sel).filter((e) => e.mark === 'visitors')) {
    const cx = xpos(ev.month);
    svg.append('line').attr('x1', cx).attr('x2', cx).attr('y1', 22).attr('y2', (+svg.attr('height')) - mg.b)
      .style('stroke', 'var(--lx-mark)').style('stroke-width', 2).style('stroke-dasharray', '5 4');
    const lbl = svg.append('text').attr('x', cx - 12).attr('y', 16).attr('text-anchor', 'end')
      .style('fill', 'var(--lx-mark)').style('font-weight', '700').text(ev.chartLabel || ev.label);
    if (cx - 12 - lbl.node().getComputedTextLength() < mg.l) lbl.attr('x', cx + 12).attr('text-anchor', 'start');
    const bb = lbl.node().getBBox();
    svg.insert('rect', () => lbl.node()).attr('x', bb.x - 7).attr('y', bb.y - 4).attr('width', bb.width + 14).attr('height', bb.height + 8).attr('rx', 4)
      .style('fill', 'var(--color-bg)').style('stroke', 'var(--lx-mark)').style('stroke-width', 1.5);
  }
}
// 데이터가 없는 달 구간에 '집계 전' 띠
function lxPreBand(svg, sel, x, isNull, H, mg, labelAt) {
  let i = 0;
  while (i < sel.length) {
    if (!isNull(i)) { i++; continue; }
    let j = i;
    while (j + 1 < sel.length && isNull(j + 1)) j++;
    const a = x(sel[i]), b = x(sel[j]) + x.bandwidth();
    svg.append('rect').attr('x', a).attr('y', H - mg.b - 22).attr('width', Math.max(0, b - a)).attr('height', 22).style('fill', 'var(--cds-chart-grid)');
    if (b - a > 40) svg.append('text').attr('x', (a + b) / 2).attr('y', H - mg.b - 7).attr('text-anchor', 'middle').text(labelAt ? labelAt(i) : '집계 전');
    i = j + 1;
  }
}
function lxHits(el, svg, sel, x, W, H, linesAt) {
  const tip = LX.tip(el);
  svg.append('g').selectAll('rect.hit').data(sel.map((m, i) => i)).join('rect').attr('x', (i) => x(sel[i])).attr('width', x.bandwidth())
    .attr('y', 0).attr('height', H).attr('fill', 'transparent')
    .on('mousemove', (event, i) => {
      LX.tipLines(tip, linesAt(i));
      tip.hidden = false;
      LX.placeTip(el, tip, (x(sel[i]) + x.bandwidth() / 2) * el.clientWidth / W, 0);
    })
    .on('mouseleave', () => { tip.hidden = true; });
}
function lxHead(i, sel, c) {
  return c.on ? [['A ' + LX.dot(sel[i]) + '  vs  B ' + (c.b[i] ? LX.dot(c.b[i]) : '데이터 없음'), null, 't']] : [[LX.long(sel[i]), null, 't']];
}

// 막대 여러 개를 달마다 나란히
function lxBars(el, series, opts) {
  const sel = opts.sel || LX.range().sel;
  const c = opts.c || LX.cmp();
  const H = opts.H || 276, mg = { t: 26, r: 8, b: 46, l: 44 };
  const { W, svg } = lxFrame(el, H, opts.label);
  const x = d3.scaleBand().domain(sel).range([mg.l, W - mg.r]).padding(series.length > 1 ? 0.2 : 0.3);
  const x2 = d3.scaleBand().domain(series.map((s, k) => k)).range([0, x.bandwidth()]).padding(0.08);
  const vals = series.map((s) => sel.map((m, i) => s.get(i)));
  const max = d3.max(vals.flat(), (v) => v || 0) || 1;
  const y = d3.scaleLinear().domain([0, max * 1.1]).nice().range([H - mg.b, mg.t]);
  lxGridY(svg, y, W, mg, true);
  lxPreBand(svg, sel, x, (i) => vals.every((v) => v[i] == null), H, mg, (i) => ((LX_EXCLUDED[opts.item] || []).includes(sel[i]) ? '테스트 제외' : '집계 전'));
  series.forEach((s, k) => {
    const pts = sel.map((m, i) => ({ i, v: vals[k][i] })).filter((d) => d.v != null);
    svg.append('g').selectAll('rect').data(pts).join('rect').attr('x', (d) => x(sel[d.i]) + x2(k)).attr('width', x2.bandwidth())
      .attr('y', (d) => y(d.v)).attr('height', (d) => H - mg.b - y(d.v)).style('fill', s.color).style('opacity', s.opacity || 1);
    if (x2.bandwidth() >= 16) svg.append('g').selectAll('text.v').data(pts.filter((d) => d.v > 0)).join('text').attr('class', 'v')
      .attr('x', (d) => x(sel[d.i]) + x2(k) + x2.bandwidth() / 2).attr('y', (d) => y(d.v) - 5).attr('text-anchor', 'middle')
      .style('opacity', s.opacity ? 0.7 : 1).text((d) => LX.fmt(d.v));
  });
  lxAxisX(svg, sel, (m) => x(m) + x.bandwidth() / 2, W, H, mg);
  lxHits(el, svg, sel, x, W, H, (i) => {
    const lines = lxHead(i, sel, c);
    series.forEach((s, k) => lines.push([s.name + ': ' + (vals[k][i] == null ? ((LX_EXCLUDED[s.item] || []).includes(sel[i]) ? '테스트 기간 제외' : '집계 전') : LX.fmt(vals[k][i]) + '건'), s.color]));
    if (opts.rate) { const r = opts.rate(i); if (r) lines.push([r]); }
    for (const e2 of lxEvents([sel[i]])) lines.push(['┆ ' + e2.label, null, 't']);
    return lines;
  });
  if (!sel.length) el.textContent = '선택 기간에 데이터가 없습니다.';
}

// 누적 막대, 비교를 켜면 B 누적 막대를 연하게 옆에
function lxStacks(el, keys, getA, getB, opts) {
  const { sel } = LX.range();
  const c = LX.cmp();
  const H = opts.H || 296, mg = { t: opts.markers ? 44 : 26, r: 8, b: 46, l: 52 };
  const { W, svg } = lxFrame(el, H, opts.label);
  const x = d3.scaleBand().domain(sel).range([mg.l, W - mg.r]).padding(c.on ? 0.2 : 0.3);
  const groups = c.on ? ['a', 'b'] : ['a'];
  const x2 = d3.scaleBand().domain(groups).range([0, x.bandwidth()]).padding(c.on ? 0.08 : 0);
  const A = sel.map((m, i) => getA(i)), B = sel.map((m, i) => (c.on ? getB(i) : null));
  const max = d3.max([...A, ...B], (d) => (d ? d.total : 0)) || 1;
  const y = d3.scaleLinear().domain([0, max * 1.15]).nice().range([H - mg.b, mg.t]);
  lxGridY(svg, y, W, mg, false);
  lxPreBand(svg, sel, x, (i) => A[i] == null && B[i] == null, H, mg);
  if (opts.markers) lxMarkers(svg, sel, (m) => x(m) - x.step() * x.paddingInner() / 2, mg);
  const cum = (d, n) => keys.slice(0, n).reduce((s, q) => s + (d[q.key] || 0), 0);
  for (const [g, rows, op] of [['a', A, 1], ['b', B, LX_B_OPACITY]]) {
    if (!groups.includes(g)) continue;
    const data = sel.map((m, i) => ({ i, d: rows[i] })).filter((o) => o.d);
    keys.forEach((kk, n) => {
      svg.append('g').selectAll('rect').data(data).join('rect')
        .attr('x', (o) => x(sel[o.i]) + x2(g)).attr('width', x2.bandwidth())
        .attr('y', (o) => y(cum(o.d, n + 1)))
        .attr('height', (o) => Math.max(0, y(cum(o.d, n)) - y(cum(o.d, n + 1))))
        .style('fill', kk.color).style('opacity', op);
    });
    if (x2.bandwidth() >= 18) svg.append('g').selectAll('text.v').data(data.filter((o) => o.d.total > 0)).join('text').attr('class', 'v')
      .attr('x', (o) => x(sel[o.i]) + x2(g) + x2.bandwidth() / 2).attr('y', (o) => y(o.d.total) - 5).attr('text-anchor', 'middle')
      .style('opacity', g === 'b' ? 0.7 : 1).text((o) => LX.fmt(o.d.total));
  }
  lxAxisX(svg, sel, (m) => x(m) + x.bandwidth() / 2, W, H, mg);
  lxHits(el, svg, sel, x, W, H, (i) => {
    const lines = lxHead(i, sel, c);
    for (const [tag, d] of c.on ? [['A', A[i]], ['B', B[i]]] : [['', A[i]]]) {
      if (!d) { lines.push([(tag ? tag + ' ' : '') + '집계 전']); continue; }
      lines.push([(tag ? tag + ' ' : '') + '합계 ' + LX.fmt(d.total) + opts.unit]);
      for (const kk of keys) lines.push(['  ' + kk.name + ': ' + LX.fmt(d[kk.key] || 0), kk.color]);
    }
    return lines;
  });
  if (!sel.length) el.textContent = '선택 기간에 데이터가 없습니다.';
}

// ── 리드 제출 총계 ──
const LX_TOTAL_KEYS = [{ key: '1-2', name: '문의 제출 완료', color: 'var(--lx-c1)' }, { key: '2-2', name: '사업제안서 다운로드', color: 'var(--lx-c2)' }, { key: 'nl', name: 'CSR 뉴스레터 신청 완료', color: 'var(--lx-c3)' }];
function lxTotalAt(m) {
  const t = lxLead('total', m);
  if (t == null) return null;
  const o = { total: t };
  for (const k of LX_TOTAL_KEYS) o[k.key] = lxLead(k.key, m) || 0;
  return o;
}
dash.draw('stack', (el) => {
  const L = dash.data('leads');
  if (L.status !== 'ok' || !L.data) { el.textContent = L.status === 'error' ? '불러오지 못했습니다.' : ''; return; }
  const { sel } = LX.range();
  const c = LX.cmp();
  lxStacks(el, LX_TOTAL_KEYS, (i) => lxTotalAt(sel[i]), (i) => lxTotalAt(c.b[i]), { label: '월별 리드 제출 총계와 구성', unit: '건', markers: true });
});

// ── 4개 페이지 방문자 합계 ──
function lxVisitAt(m) {
  const v = dash.data('visitors');
  if (!m || v.status !== 'ok') return null;
  const vm = dash.params().vm === 'sessions' ? 'sessions' : 'activeUsers';
  const o = { total: 0 };
  for (const p of LX.PAGES) { const r = v.data.find((d) => d.month === m && d.page === p); o[p] = r ? +r[vm] : 0; o.total += o[p]; }
  return o;
}
dash.draw('visitors-total', (el) => {
  const v = dash.data('visitors');
  if (v.status !== 'ok') { el.textContent = v.status === 'error' ? '방문자 데이터를 불러오지 못했습니다.' : ''; return; }
  const { sel } = LX.range();
  const c = LX.cmp();
  const sess = dash.params().vm === 'sessions';
  lxStacks(el, LX.PAGES.map((p, i) => ({ key: p, name: p, color: dash.colors[i] })), (i) => lxVisitAt(sel[i]), (i) => lxVisitAt(c.b[i]),
    { label: '월별 4개 페이지 ' + (sess ? '방문 횟수' : '방문자') + ' 합계와 페이지별 구성', unit: sess ? '회' : '명' });
});

// ── 페이지별 방문자 선 그래프 (B는 점선) ──
dash.draw('visitors-chart', (el) => {
  const v = dash.data('visitors');
  if (v.status !== 'ok') { el.textContent = v.status === 'error' ? '방문자 데이터를 불러오지 못했습니다.' : ''; return; }
  const vm = dash.params().vm === 'sessions' ? 'sessions' : 'activeUsers';
  const { sel } = LX.range();
  const c = LX.cmp();
  const val = (p, m) => { if (!m) return null; const r = v.data.find((d) => d.month === m && d.page === p); return r ? +r[vm] : 0; };
  const pages = LX.PAGES.filter((p) => !LX.hidden.has(p));
  const series = pages.map((p) => ({ page: p, color: dash.colors[LX.PAGES.indexOf(p)], a: sel.map((m) => val(p, m)), b: sel.map((m, i) => (c.on ? val(p, c.b[i]) : null)) }));
  const H = 290, mg = { t: 26, r: 16, b: 46, l: 52 };
  const { W, svg } = lxFrame(el, H, '최초 유입 페이지별 월별 ' + (vm === 'sessions' ? '방문 횟수' : '방문자 수'));
  const x = d3.scalePoint().domain(sel).range([mg.l, W - mg.r]).padding(0.3);
  const max = d3.max(series, (s) => d3.max([...s.a, ...s.b], (d) => d || 0)) || 1;
  const y = d3.scaleLinear().domain([0, max]).nice().range([H - mg.b, mg.t]);
  lxGridY(svg, y, W, mg, false);
  lxAxisX(svg, sel, (m) => x(m), W, H, mg);
  for (const s of series) {
    for (const [key, dash_, op] of [['a', null, 1], ['b', '6 4', 0.6]]) {
      if (key === 'b' && !c.on) continue;
      const pts = sel.map((m, i) => ({ m, v: s[key][i] }));
      const line = d3.line().defined((d) => d.v != null).x((d) => x(d.m)).y((d) => y(d.v));
      const path = svg.append('path').attr('d', line(pts)).attr('fill', 'none').style('stroke', s.color).style('stroke-width', 2).style('opacity', op);
      if (dash_) path.style('stroke-dasharray', dash_);
      svg.append('g').selectAll('circle').data(pts.filter((d) => d.v != null)).join('circle').attr('cx', (d) => x(d.m)).attr('cy', (d) => y(d.v))
        .attr('r', sel.length > 12 ? 2 : 3).style('fill', key === 'b' ? 'var(--color-bg)' : s.color).style('stroke', s.color).style('opacity', op);
    }
  }
  const tip = LX.tip(el);
  const hover = svg.append('line').attr('y1', mg.t).attr('y2', H - mg.b).style('stroke', 'var(--cds-chart-axis)').style('opacity', 0);
  svg.append('rect').attr('x', mg.l).attr('y', 0).attr('width', W - mg.l - mg.r).attr('height', H).attr('fill', 'transparent')
    .on('mousemove', (event) => {
      const [px] = d3.pointer(event);
      let i = 0;
      sel.forEach((m, k) => { if (Math.abs(x(m) - px) < Math.abs(x(sel[i]) - px)) i = k; });
      hover.attr('x1', x(sel[i])).attr('x2', x(sel[i])).style('opacity', 1);
      const lines = lxHead(i, sel, c);
      for (const s of series) lines.push([s.page + ': ' + LX.fmt(s.a[i]) + (c.on ? '  (B ' + (s.b[i] == null ? '—' : LX.fmt(s.b[i])) + ')' : ''), s.color]);
      for (const e2 of lxEvents([sel[i]])) lines.push(['┆ ' + e2.label, null, 't']);
      LX.tipLines(tip, lines);
      tip.hidden = false;
      LX.placeTip(el, tip, x(sel[i]) * el.clientWidth / W, 20);
    })
    .on('mouseleave', () => { tip.hidden = true; hover.style('opacity', 0); });
  if (!sel.length) el.textContent = '선택 기간에 데이터가 없습니다.';
});
dash.draw('visitors-legend', (el) => {
  el.replaceChildren(...LX.PAGES.map((p, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-pressed', String(!LX.hidden.has(p)));
    const sw = document.createElement('i'); sw.style.background = dash.colors[i];
    b.append(sw, document.createTextNode(p));
    b.onclick = () => { LX.hidden.has(p) ? LX.hidden.delete(p) : LX.hidden.add(p); dash.draw('visitors-chart'); dash.draw('visitors-legend'); };
    return b;
  }));
});

// 완료 건은 막대(왼쪽 축), 클릭 수는 회색 추세선(오른쪽 축)
function lxBarLine(el, base, item, selIn) {
  const sel = selIn || LX.range().sel;
  const col = LX_COLOR[item] || 'var(--lx-c1)';
  const H = 296, mg = { t: 26, r: 52, b: 46, l: 44 };
  const { W, svg } = lxFrame(el, H, '월별 ' + LX_NAME[item] + '(막대)와 ' + LX_NAME[base] + '(선)');
  const x = d3.scaleBand().domain(sel).range([mg.l, W - mg.r]).padding(0.3);
  const bars = sel.map((m) => lxLead(item, m)), line = sel.map((m) => lxLead(base, m));
  const y = d3.scaleLinear().domain([0, (d3.max(bars, (v) => v || 0) || 1) * 1.15]).nice().range([H - mg.b, mg.t]);
  const y2 = d3.scaleLinear().domain([0, (d3.max(line, (v) => v || 0) || 1) * 1.1]).nice().range([H - mg.b, mg.t]);
  lxGridY(svg, y, W, mg, true);
  const t2 = y2.ticks(4).filter((d) => Number.isInteger(d));
  svg.append('g').selectAll('text').data(t2).join('text').attr('x', W - mg.r + 6).attr('y', (d) => y2(d) + 5).attr('text-anchor', 'start')
    .style('fill', 'var(--lx-gray)').text(LX.fmt);
  lxPreBand(svg, sel, x, (i) => bars[i] == null && line[i] == null, H, mg, (i) => ((LX_EXCLUDED[base] || []).includes(sel[i]) ? '테스트 제외' : '집계 전'));
  const pts = sel.map((m, i) => ({ i, v: bars[i] })).filter((d) => d.v != null);
  svg.append('g').selectAll('rect').data(pts).join('rect').attr('x', (d) => x(sel[d.i])).attr('width', x.bandwidth())
    .attr('y', (d) => y(d.v)).attr('height', (d) => H - mg.b - y(d.v)).style('fill', col);
  if (x.bandwidth() >= 16) svg.append('g').selectAll('text.v').data(pts.filter((d) => d.v > 0)).join('text').attr('class', 'v')
    .attr('x', (d) => x(sel[d.i]) + x.bandwidth() / 2).attr('y', (d) => y(d.v) - 5).attr('text-anchor', 'middle').text((d) => LX.fmt(d.v));
  const cx = (m) => x(m) + x.bandwidth() / 2;
  const lp = sel.map((m, i) => ({ m, v: line[i] }));
  svg.append('path').attr('d', d3.line().defined((d) => d.v != null).x((d) => cx(d.m)).y((d) => y2(d.v))(lp))
    .attr('fill', 'none').style('stroke', 'var(--lx-gray)').style('stroke-width', 2.5);
  svg.append('g').selectAll('circle').data(lp.filter((d) => d.v != null)).join('circle').attr('cx', (d) => cx(d.m)).attr('cy', (d) => y2(d.v))
    .attr('r', 4).style('fill', 'var(--color-bg)').style('stroke', 'var(--lx-gray)').style('stroke-width', 2);
  lxAxisX(svg, sel, cx, W, H, mg);
  lxHits(el, svg, sel, x, W, H, (i) => {
    const lines = [[LX.long(sel[i]), null, 't']];
    lines.push([LX_NAME[base] + ': ' + (line[i] == null ? ((LX_EXCLUDED[base] || []).includes(sel[i]) ? '테스트 기간 제외' : '집계 전') : LX.fmt(line[i]) + '건'), 'var(--cds-text-secondary)']);
    lines.push([LX_NAME[item] + ': ' + (bars[i] == null ? '집계 전' : LX.fmt(bars[i]) + '건'), col]);
    if (line[i] && bars[i] != null) lines.push(['전환율 ' + (bars[i] / line[i] * 100).toFixed(1) + '%']);
    return lines;
  });
  if (!sel.length) el.textContent = '선택 기간에 데이터가 없습니다.';
}

// ── 클릭 vs 완료 (비교를 켜면 완료 건의 A vs B) ──
dash.draw('pair', (el) => {
  const item = el.getAttribute('data-m'), base = el.getAttribute('data-pair');
  const L = dash.data('leads');
  if (L.status !== 'ok' || !L.data) { el.textContent = L.status === 'error' ? '불러오지 못했습니다.' : ''; return; }
  const { sel, c } = lxFrom(item);
  const col = LX_COLOR[item] || 'var(--lx-c1)';
  if (!c.on) { lxBarLine(el, base, item, sel); return; }
  lxBars(el, [
    { name: 'A ' + LX_NAME[item], color: col, get: (i) => lxLead(item, sel[i]) },
    { name: 'B ' + LX_NAME[item], color: col, opacity: LX_B_OPACITY, get: (i) => lxLead(item, c.b[i]) },
  ], { sel, c, H: 280, label: '월별 ' + LX_NAME[item] + ' 선택 기간과 비교 기간' });
});

// ── 항목별 월 막대 ──
dash.draw('mini', (el) => {
  const item = el.getAttribute('data-m');
  const L = dash.data('leads');
  if (L.status !== 'ok' || !L.data) { el.textContent = L.status === 'error' ? '불러오지 못했습니다.' : ''; return; }
  const { sel, c } = lxFrom(item);
  const col = LX_COLOR[item] || 'var(--lx-gray)';
  const series = [{ item, name: (c.on ? 'A ' : '') + LX_NAME[item], color: col, get: (i) => lxLead(item, sel[i]) }];
  if (c.on) series.push({ name: 'B ' + LX_NAME[item], color: col, opacity: LX_B_OPACITY, get: (i) => lxLead(item, c.b[i]) });
  lxBars(el, series, { sel, c, item, label: LX_NAME[item] + ' 월별 건수' });
});

// 후원소식 순위 표 (10개씩)
function lxNews() {
  const n = dash.data('news_rank');
  const rows = n.status === 'ok' && n.data ? n.data : [];
  const key = JSON.stringify([dash.params().start, dash.params().end, dash.params().ntype, dash.params().cmp, rows.length]);
  if (key !== LX.newsKey) { LX.newsKey = key; LX.newsPage = 0; }
  return { n, rows };
}
dash.draw('news-count', (el) => {
  const { n, rows } = lxNews();
  if (n.status === 'error') { el.textContent = '후원소식 데이터를 불러오지 못했습니다.'; return; }
  if (n.status !== 'ok') { el.textContent = '—'; return; }
  const ended = rows.filter((r) => r.status === '게시 종료').length;
  el.textContent = '조회된 기사 ' + rows.length + '개' + (ended ? ' (게시 종료 ' + ended + '개 포함)' : '');
});
dash.draw('news-body', (el) => {
  const { rows } = lxNews();
  const size = LX.newsSize || 10;
  const page = rows.slice(LX.newsPage * size, LX.newsPage * size + size);
  el.replaceChildren(...page.map((r) => {
    const tr = document.createElement('tr');
    const td = (txt, cls) => { const c = document.createElement('td'); if (cls) c.className = cls; c.textContent = txt; return c; };
    const t = document.createElement('td');
    if (/^https?:\/\//.test(r.url || '')) { const a = document.createElement('a'); a.href = r.url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = r.title; t.appendChild(a); }
    else t.textContent = r.title;
    if (r.status === '게시 종료') { const b = document.createElement('span'); b.className = 'lx-badge end'; b.textContent = '게시 종료'; t.appendChild(b); }
    tr.append(td(String(r.rank), 'n'), t, td(r.type), td(r.postDate ? r.postDate.replace(/-/g, '.') : '—'), td(LX.fmt(r.views), 'n'));
    if (LX.cmp().on) {
      const d = r.viewsB == null ? null : r.views - r.viewsB;
      const cell = td(r.viewsB == null ? '—' : LX.fmt(r.viewsB) + (d ? (d > 0 ? ' ▲' : ' ▼') + LX.fmt(Math.abs(d)) : ''), 'n');
      if (d) cell.classList.add(d > 0 ? 'lx-up' : 'lx-down');
      tr.append(cell);
    }
    return tr;
  }));
});
dash.draw('news-pager', (el) => {
  const { rows } = lxNews();
  const pages = Math.ceil(rows.length / (LX.newsSize || 10));
  el.replaceChildren();
  if (pages <= 1) return;
  const go = (p) => { LX.newsPage = p; dash.draw('news-body'); dash.draw('news-pager'); };
  const btn = (label, p, cur, dis) => {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = label;
    if (cur) b.setAttribute('aria-current', 'page');
    b.disabled = !!dis; b.onclick = () => go(p); return b;
  };
  el.appendChild(btn('‹', LX.newsPage - 1, false, LX.newsPage === 0));
  for (let i = 0; i < pages; i++) el.appendChild(btn(String(i + 1), i, i === LX.newsPage));
  el.appendChild(btn('›', LX.newsPage + 1, false, LX.newsPage >= pages - 1));
});

// 진행 경과 타임라인
dash.draw('timeline', (el) => {
  const t = dash.data('timeline');
  if (t.status !== 'ok') { el.replaceChildren(); return; }
  const { s, e } = LX.range();
  el.replaceChildren(...[...t.data].sort((a, b) => (a.date < b.date ? 1 : -1)).map((r) => {
    const li = document.createElement('li');
    if (s && r.month >= s && r.month <= e) li.className = 'in';
    const d = document.createElement('div'); d.className = 'd'; d.textContent = String(r.date).replace(/-/g, '.');
    const l = document.createElement('div'); l.className = 'l'; l.textContent = r.label;
    const x = document.createElement('div'); x.className = 'x'; x.textContent = r.detail || '';
    li.append(d, l, x);
    return li;
  }));
});
