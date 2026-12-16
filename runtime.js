// 독립 실행용 런타임: 구글 시트(링크 공개)에서 데이터를 직접 읽고, 대시보드 그리기 함수를 실행합니다.
(function () {
  const SHEET_ID = '1XJqVnXJBT1wrOXEC-rO26VXr5JHEJyAgA4Y5F45BeJg';

  // 시트에 없는 값 (직접 입력·정리한 자료)
  const STATIC = {
    timeline: [
      { month: '2025-07', date: '2025-07', label: '기업후원 홈페이지 리뉴얼', detail: '리뉴얼 시점. 이 대시보드의 GA4 데이터도 2025.7.1부터입니다.' },
      { month: '2025-12', date: '2025-12-09', label: '문의 제출 완료 집계 시작', detail: "이 날부터 문의 제출 완료가 GA4에 기록됩니다. 그 전 달은 기존 성과 시트 값으로 채웠습니다." },
      { month: '2026-03', date: '2026-03', label: '언론보도·뉴스레터 아카이빙 시작', detail: '기존 성과 시트 비고 기준.' },
      { month: '2026-06', date: '2026-06-16', label: '문의하기 고정 버튼·뉴스레터 구독 버튼 도입', detail: "6.16 문의하기 고정 버튼, 6.17 뉴스레터 구독하기 버튼 집계 시작. 문의하기 클릭은 그 전까지 '후원문의' 링크 클릭으로 셉니다.", mark: 'visitors', chartLabel: '뉴스레터 버튼 추가' },
      { month: '2026-07', date: '2026-07', label: 'UX 개편·후원문의 페이지 삭제', detail: '뉴스레터 메뉴 개편, 후원문의 고정 배너로 대체 (기존 성과 시트 비고 기준).' },
      { month: '2026-09', date: '2026-09', label: '추석 연휴', detail: '방문자 감소 요인 (기존 성과 시트 비고 기준).' },
      { month: '2026-11', date: '2026-11-02', label: '사업제안서 다운로드 기능 추가', detail: '기업후원 소개 페이지. 기존 PDF 보기 버튼을 파트너십 소개서 보기·사업제안서 보기 버튼으로 개편.', mark: 'visitors', chartLabel: '제안서 다운로드 추가' },
    ],
    // CSR 뉴스레터 실제 신청 건수 (관리자 신청 목록, 테스트·내부 제외). 새 신청이 생기면 여기에 월별로 추가
    nl_manual: [
      { month: '2026-06', count: 0 }, { month: '2026-07', count: 1 }, { month: '2026-08', count: 0 },
      { month: '2026-09', count: 0 }, { month: '2026-10', count: 0 }, { month: '2026-11', count: 0 },
    ],
    // 문의 제출 완료 2025.7~11 (GA4 기록 전, 기존 성과 시트 값)
    inq_manual: [
      { month: '2025-07', count: 6 }, { month: '2025-08', count: 5 }, { month: '2025-09', count: 3 },
      { month: '2025-10', count: 5 }, { month: '2025-11', count: 0 },
    ],
  };

  const D = {
    sources: {}, calcs: {}, draws: {}, onData: [], cache: null,
    params: { start: '', end: '', vm: 'activeUsers', ntype: '', cmp: 'off', cstart: '', cend: '' },
  };
  for (const [k, v] of Object.entries(STATIC)) D.sources[k] = { status: 'ok', data: v };

  function runDraw(name) {
    const fn = D.draws[name];
    if (!fn) return;
    document.querySelectorAll('[data-draw="' + name + '"]').forEach((el) => {
      if (el.closest('[hidden]')) return;
      try { fn(el); } catch (e) { console.error(name, e); }
    });
  }

  window.dash = {
    colors: ['#2563eb', '#0d9488', '#9333ea', '#db2777'],
    data(id) {
      if (id in D.calcs) {
        if (!D.cache) D.cache = {};
        if (!(id in D.cache)) {
          const c = D.calcs[id];
          const ins = c.inputs.map((i) => window.dash.data(i));
          if (ins.some((x) => x.status === 'error')) D.cache[id] = { status: 'error', data: null };
          else if (ins.some((x) => x.status !== 'ok')) D.cache[id] = { status: 'loading', data: null };
          else {
            try { D.cache[id] = { status: 'ok', data: c.fn(...ins.map((x) => x.data)) }; }
            catch (e) { console.error(id, e); D.cache[id] = { status: 'error', data: null }; }
          }
        }
        return D.cache[id];
      }
      return D.sources[id] || { status: 'loading', data: [] };
    },
    calc(id, def) { D.calcs[id] = def; },
    draw(name, fn) { if (fn) D.draws[name] = fn; else runDraw(name); },
    onData(fn) { D.onData.push(fn); },
    params() { return { ...D.params }; },
    setParams(o) { Object.assign(D.params, o); window.dash.render(); },
    refresh() {},
    render() {
      D.cache = null;
      for (const f of D.onData) { try { f(); } catch (e) { console.error(e); } }
      for (const name of Object.keys(D.draws)) runDraw(name);
    },
  };

  // 구글 시트 읽기 (gviz, JSONP 방식)
  function gviz(sheet, tq) {
    return new Promise((resolve, reject) => {
      const cb = '__gv' + Math.random().toString(36).slice(2);
      const s = document.createElement('script');
      const done = () => { delete window[cb]; s.remove(); };
      window[cb] = (r) => {
        done();
        if (r.status === 'error') reject(new Error((r.errors && r.errors[0] && r.errors[0].detailed_message) || '시트를 읽지 못했습니다'));
        else resolve(r.table);
      };
      s.onerror = () => { done(); reject(new Error('시트에 연결하지 못했습니다')); };
      s.src = 'https://docs.google.com/spreadsheets/d/' + SHEET_ID + '/gviz/tq?headers=1&tqx=responseHandler:' + cb +
        '&sheet=' + encodeURIComponent(sheet) + '&tq=' + encodeURIComponent(tq);
      document.head.appendChild(s);
    });
  }
  const rowsOf = (t) => t.rows.map((r) => Object.fromEntries(t.cols.map((c, i) => [c.label || c.id, r.c[i] ? r.c[i].v : null])));
  const ym = (n) => { const s = String(Math.trunc(Number(n))); return s.slice(0, 4) + '-' + s.slice(4, 6); };
  const ymd = (n) => { const s = String(Math.trunc(Number(n))); return s.slice(0, 4) + '-' + s.slice(4, 6) + '-' + s.slice(6, 8); };
  const str = (v) => (v == null ? '' : String(v));

  async function loadVisitors() {
    const rows = rowsOf(await gviz('visitors', 'select *')).filter((r) => r.date);
    const last = Math.max(...rows.map((r) => Number(r.date)));
    const by = new Map();
    for (const r of rows) {
      const k = ym(r.date) + '|' + r.page;
      const o = by.get(k) || { month: ym(r.date), page: r.page, activeUsers: 0, sessions: 0, lastDate: ymd(last) };
      o.activeUsers += Number(r.activeUsers) || 0;
      o.sessions += Number(r.sessions) || 0;
      by.set(k, o);
    }
    return [...by.values()];
  }
  async function loadLeadEvents() {
    // 리드 항목 규칙에 쓰이는 행만 받아 옴
    const tq = "select A, C, D, E, F, G, H, I, J where D = 'generate_lead' or D = 'file_download' or F = 'flt-btn-donation' or F = 'support-btn-proposal'" +
      " or H contains 'issuu' or H contains 'enterpriseSupportInquiry' or G = '뉴스레터 구독하기'";
    return rowsOf(await gviz('lead_events', tq)).filter((r) => r.date).map((r) => ({
      month: ym(r.date), pagePath: str(r.pagePath), eventName: str(r.eventName), linkUrl: str(r.linkUrl),
      link_click_id: str(r.link_click_id), link_click_text: str(r.link_click_text), link_click_url: str(r.link_click_url),
      lead_moti: str(r.lead_moti), eventCount: Number(r.eventCount) || 0,
    }));
  }
  async function loadNews() {
    return rowsOf(await gviz('news', 'select *')).filter((r) => r.yearMonth).map((r) => ({
      month: ym(r.yearMonth), newsIdx: r.newsIdx, status: str(r.status), type: str(r.type), category: str(r.category),
      title: str(r.title), postDate: r.postDate ? ymd(r.postDate) : '', views: Number(r.views) || 0, url: str(r.url),
    }));
  }

  function setStatus(text, bad) {
    const el = document.getElementById('lx-status');
    if (!el) return;
    el.textContent = text || '';
    el.hidden = !text;
    el.classList.toggle('bad', !!bad);
  }

  window.addEventListener('DOMContentLoaded', () => {
    window.dash.render();
    setStatus('구글 시트에서 최신 데이터를 불러오는 중입니다…');
    const jobs = { visitors: loadVisitors, lead_events: loadLeadEvents, news: loadNews };
    let left = 3, failed = 0;
    for (const [id, fn] of Object.entries(jobs)) {
      fn().then((data) => { D.sources[id] = { status: 'ok', data }; })
        .catch((e) => { console.error(id, e); failed++; D.sources[id] = { status: 'error', data: [] }; })
        .finally(() => {
          left--;
          if (!left) setStatus(failed ? '일부 데이터를 불러오지 못했습니다. 잠시 후 새로고침해 주세요.' : '', failed > 0);
          window.dash.render();
        });
    }
    let t;
    window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => window.dash.render(), 150); });
  });
})();
