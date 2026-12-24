// =========================================================
// 08. LEDGER — SSALMUK ANALYTICS & YIELD DASHBOARD
// Monochrome Editorial + Weekly WoW Proportional Red/Blue
// =========================================================
(function () {
  "use strict";

  const CHANNELS = [
    { key: "instagram", label: "INSTAGRAM" },
    { key: "youtube", label: "YOUTUBE" },
    { key: "public_web", label: "PUBLIC WEB" },
    { key: "naver_form", label: "NAVER FORM" },
    { key: "google_form", label: "GOOGLE FORM" },
    { key: "other", label: "OTHER" }
  ];

  const state = {
    loaded: false,
    loading: false,
    events: [],
    gifticons: [],
    points: [],
    botCommands: [],
    botPollTimer: null,
    botHadActive: false,
    subTab: "events",
    dailyRange: "7d", // "7d" | "all"
    eventLimit: 100,
    charts: {}
  };

  function getSb() {
    if (window.__bcSupabase) return window.__bcSupabase;
    if (typeof sb !== "undefined" && sb) return sb;
    return null;
  }

  function esc(str) {
    if (typeof escapeHtml === "function") return escapeHtml(str == null ? "" : str);
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function todayKST() {
    if (typeof getTodayKST === "function") return getTodayKST();
    return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
  }

  function shiftDate(ymd, deltaDays) {
    const d = new Date(ymd + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + deltaDays);
    return d.toISOString().slice(0, 10);
  }

  function fmt(n) {
    return Number(n || 0).toLocaleString("ko-KR");
  }

  // Proportional Red/Blue Delta Color (synced with 07. REPORT low-saturation tone)
  function lgDeltaTextColor(val, maxAbs) {
    const num = Number(val || 0);
    if (!Number.isFinite(num) || num === 0) return "#8c8c96";
    const denom = maxAbs > 0 ? maxAbs : Math.abs(num);
    const ratio = Math.min(1, Math.max(0, Math.abs(num) / denom));
    if (num > 0) {
      const sat = Math.round(24 + ratio * 38);
      const light = Math.round(74 - ratio * 12);
      return `hsl(2, ${sat}%, ${light}%)`;
    } else {
      const sat = Math.round(24 + ratio * 38);
      const light = Math.round(74 - ratio * 12);
      return `hsl(214, ${sat}%, ${light}%)`;
    }
  }

  function lgDeltaBarColors(val, maxAbs) {
    const num = Number(val || 0);
    if (!Number.isFinite(num) || num === 0) {
      return { bg: "rgba(180, 180, 188, 0.35)", border: "#8c8c96" };
    }
    const denom = maxAbs > 0 ? maxAbs : Math.abs(num);
    const ratio = Math.min(1, Math.max(0, Math.abs(num) / denom));
    const alpha = (0.28 + ratio * 0.58).toFixed(2);
    if (num > 0) {
      const sat = Math.round(30 + ratio * 62);
      const light = Math.round(72 - ratio * 16);
      return {
        bg: `hsla(2, ${sat}%, ${light}%, ${alpha})`,
        border: `hsl(2, ${Math.min(96, sat + 6)}%, ${Math.max(52, light - 2)}%)`
      };
    } else {
      const sat = Math.round(30 + ratio * 64);
      const light = Math.round(72 - ratio * 16);
      return {
        bg: `hsla(214, ${sat}%, ${light}%, ${alpha})`,
        border: `hsl(214, ${Math.min(96, sat + 6)}%, ${Math.max(52, light - 2)}%)`
      };
    }
  }

  function calcWowPct(curr, prev) {
    if (prev > 0) return ((curr - prev) / prev) * 100;
    if (curr > 0) return 100;
    return 0;
  }

  function formatWowBadge(curr, prev, maxAbsPct, unitSuffix) {
    const diff = curr - prev;
    const pct = calcWowPct(curr, prev);
    const color = lgDeltaTextColor(pct, maxAbsPct);
    const sign = diff > 0 ? "+" : diff < 0 ? "" : "";
    if (prev === 0 && curr === 0) {
      return `<span style="color:#8c8c96;">0${unitSuffix || ""}</span>`;
    }
    if (prev === 0) {
      return `<span style="color:${color}; font-weight:600;">${sign}${fmt(diff)}${unitSuffix || ""}</span>`;
    }
    const pctText = `${pct > 0 ? "+" : ""}${pct.toFixed(1)}%`;
    return `<span style="color:${color}; font-weight:600;">${sign}${fmt(diff)}${unitSuffix || ""} (${pctText})</span>`;
  }

  function showBanner(msg) {
    const el = document.getElementById("lg-error-banner");
    if (!el) return;
    if (!msg) {
      el.textContent = "";
      el.classList.remove("visible");
      return;
    }
    el.textContent = msg;
    el.classList.add("visible");
  }

  function destroyChart(key) {
    if (state.charts[key]) {
      state.charts[key].destroy();
      delete state.charts[key];
    }
  }

  function isAdminUser() {
    return typeof currentUser !== "undefined" && currentUser && typeof ADMIN_EMAIL !== "undefined" && currentUser.email === ADMIN_EMAIL;
  }

  // =========================================================
  // DATA LOADING (SUPABASE ADMIN ONLY)
  // =========================================================
  async function loadLedgerDashboard(forceRefresh = false) {
    if (!isAdminUser()) return;
    if (state.loading) return;
    if (state.loaded && !forceRefresh) {
      renderAll();
      return;
    }

    const client = getSb();
    const syncEl = document.getElementById("lg-sync-meta");
    if (!client) {
      showBanner("[CONFIG ERROR] Supabase 클라이언트가 초기화되지 않았습니다.");
      return;
    }

    state.loading = true;
    showBanner("");
    if (syncEl) syncEl.textContent = "SYNCING...";

    try {
      if (typeof ensureChartJs === "function") {
        await ensureChartJs();
      }

      const [ev, gf, pt] = await Promise.all([
        client
          .from("ssalmuk_events")
          .select("*")
          .order("announce_date", { ascending: true, nullsFirst: false })
          .limit(3000),
        client
          .from("ssalmuk_gifticons")
          .select("*")
          .order("won_at", { ascending: false })
          .limit(500),
        client
          .from("ssalmuk_points")
          .select("*")
          .order("log_date", { ascending: false })
          .limit(1000)
      ]);

      const errors = [];
      if (ev.error) {
        console.error("[LEDGER ssalmuk_events error]", ev.error);
        errors.push(`ssalmuk_events: ${ev.error.code || ""} ${ev.error.message}`);
      }
      if (gf.error) {
        console.error("[LEDGER ssalmuk_gifticons error]", gf.error);
        errors.push(`ssalmuk_gifticons: ${gf.error.code || ""} ${gf.error.message}`);
      }
      if (pt.error) {
        console.error("[LEDGER ssalmuk_points error]", pt.error);
        errors.push(`ssalmuk_points: ${pt.error.code || ""} ${pt.error.message}`);
      }

      if (errors.length) {
        showBanner("[SUPABASE ERROR]\n" + errors.join("\n"));
      } else if (
        (ev.data || []).length === 0 &&
        (gf.data || []).length === 0 &&
        (pt.data || []).length === 0
      ) {
        console.warn("[LEDGER RLS Hint] HTTP 200 OK with 0 rows across all 3 tables.");
        showBanner(
          "[RLS WARNING] Supabase 응답은 정상(200 OK)이나 3개 테이블 모두 0건이 반환되었습니다.\n" +
            "Row Level Security(RLS) 정책(anon SELECT)이 누락되었는지 sql/ssalmuk_rls_policies.sql을 확인해 주세요."
        );
      }

      state.events = ev.data || [];
      state.gifticons = gf.data || [];
      state.points = pt.data || [];
      state.loaded = true;

      if (syncEl) {
        const nowStr = new Date().toLocaleString("ko-KR", { hour12: false });
        syncEl.textContent = `UPDATED : ${nowStr} · ${fmt(state.events.length)} EVENTS`;
      }

      renderAll();
      await loadBotCommands();
    } catch (err) {
      console.error("[LEDGER load exception]", err);
      showBanner("[NETWORK / FETCH ERROR] " + (err.message || String(err)));
      if (syncEl) syncEl.textContent = "SYNC FAILED";
    } finally {
      state.loading = false;
    }
  }

  // =========================================================
  // WEEKLY WoW METRICS COMPUTATION
  // =========================================================
  function computeWeeklyWow() {
    // Anchor to latest available date across daily_series / events or todayKST
    const today = todayKST();
    const curStart = shiftDate(today, -6); // 7 days: [today-6 .. today]
    const prevStart = shiftDate(today, -13);
    const prevEnd = shiftDate(today, -7); // 7 days: [today-13 .. today-7]

    const inRange = (d, a, b) => Boolean(d && d >= a && d <= b);

    const dailyPts = state.points.filter(p => p.record_type === "daily_series");
    const ptsCur = dailyPts.filter(p => inRange(p.log_date, curStart, today)).reduce((s, p) => s + Number(p.points || 0), 0);
    const ptsPrev = dailyPts.filter(p => inRange(p.log_date, prevStart, prevEnd)).reduce((s, p) => s + Number(p.points || 0), 0);

    const evCurArr = state.events.filter(e => inRange(e.applied_at, curStart, today));
    const evPrevArr = state.events.filter(e => inRange(e.applied_at, prevStart, prevEnd));
    const evCur = evCurArr.length;
    const evPrev = evPrevArr.length;

    const settledGfs = state.gifticons.filter(g => g.settle_status === "settled" || g.settle_status === "sold");
    const cashCur = settledGfs
      .filter(g => inRange(g.settled_at || g.sold_at || g.won_at, curStart, today))
      .reduce((s, g) => s + Number(g.sold_price || 0), 0);
    const cashPrev = settledGfs
      .filter(g => inRange(g.settled_at || g.sold_at || g.won_at, prevStart, prevEnd))
      .reduce((s, g) => s + Number(g.sold_price || 0), 0);

    const pcts = [
      Math.abs(calcWowPct(ptsCur, ptsPrev)),
      Math.abs(calcWowPct(evCur, evPrev)),
      Math.abs(calcWowPct(cashCur, cashPrev))
    ];
    const maxAbsPct = Math.max(...pcts, 25);

    return {
      rangeLabel: `${curStart.slice(5)}~${today.slice(5)} vs ${prevStart.slice(5)}~${prevEnd.slice(5)}`,
      pts: { cur: ptsCur, prev: ptsPrev },
      events: { cur: evCur, prev: evPrev },
      cash: { cur: cashCur, prev: cashPrev },
      maxAbsPct
    };
  }

  // =========================================================
  // RENDER ALL
  // =========================================================
  function renderAll() {
    const wow = computeWeeklyWow();
    renderKPIs(wow);
    renderWowStrip(wow);
    renderCharts();
    renderInsights();
    renderEventsTable();
    renderGifticonsTable();
    renderPanelsSection();
  }

  // 1. EXECUTIVE KPI STRIP (4 COLUMNS / MOBILE 2x2 — 07. REPORT STYLE)
  function renderKPIs(wow) {
    const settled = state.gifticons.filter(g => g.settle_status === "settled" || g.settle_status === "sold");
    const realizedCash = settled.reduce((s, g) => s + Number(g.sold_price || 0), 0);
    const retailSettled = settled.reduce((s, g) => s + Number(g.retail_price || 0), 0);
    const cashEff = retailSettled > 0 ? (realizedCash / retailSettled) * 100 : 0;

    const panelBalances = state.points.filter(p => p.record_type === "panel_balance");
    const totalPoints = panelBalances.reduce((s, p) => s + Number(p.points || 0), 0);

    const wonCount = state.events.filter(e => e.status === "won").length;
    const lostCount = state.events.filter(e => e.status === "lost").length;
    const confirmed = wonCount + lostCount;
    const winRate = confirmed > 0 ? (wonCount / confirmed) * 100 : 0;

    const el = document.getElementById("lg-kpi-grid");
    if (!el) return;

    el.innerHTML = `
      <div class="lg-kpi-card">
        <div class="lg-kpi-top">REALIZED CASH (실현 현금)</div>
        <div class="lg-kpi-val">${fmt(realizedCash)}원</div>
        <div class="lg-kpi-sub">기프티콘 정산 완료 ${fmt(settled.length)}건</div>
        <div class="lg-kpi-wow">전주비 ${formatWowBadge(wow.cash.cur, wow.cash.prev, wow.maxAbsPct, "원")}</div>
      </div>

      <div class="lg-kpi-card">
        <div class="lg-kpi-top">POINTS BALANCE (보유 적립금)</div>
        <div class="lg-kpi-val">${fmt(totalPoints)}P</div>
        <div class="lg-kpi-sub">패널 ${fmt(panelBalances.length)}곳 잔액 합산</div>
        <div class="lg-kpi-wow">전주비 ${formatWowBadge(wow.pts.cur, wow.pts.prev, wow.maxAbsPct, "P")}</div>
      </div>

      <div class="lg-kpi-card">
        <div class="lg-kpi-top">WIN RATE (확정 당첨률)</div>
        <div class="lg-kpi-val">${winRate.toFixed(1)}%</div>
        <div class="lg-kpi-sub">당첨 ${fmt(wonCount)} / 확정 ${fmt(confirmed)} · 총 ${fmt(state.events.length)}건</div>
        <div class="lg-kpi-wow">전주비 ${formatWowBadge(wow.events.cur, wow.events.prev, wow.maxAbsPct, "건")}</div>
      </div>

      <div class="lg-kpi-card">
        <div class="lg-kpi-top">CASH YIELD (현금화 효율)</div>
        <div class="lg-kpi-val">${cashEff.toFixed(1)}%</div>
        <div class="lg-kpi-sub">판매 ${fmt(realizedCash)}원 / 원가 ${fmt(retailSettled)}원</div>
        <div class="lg-kpi-wow">정산 장부 총 ${fmt(state.gifticons.length)}건 등록</div>
      </div>
    `;
  }

  function renderWowStrip(wow) {
    const el = document.getElementById("lg-wow-bar");
    if (!el) return;
    el.innerHTML = `
      <div class="lg-wow-head">WEEKLY WoW DELTA // ${esc(wow.rangeLabel)}</div>
      <div class="lg-wow-chips">
        <div class="lg-wow-chip">
          <span class="lg-wow-chip-label">실현 현금</span>
          <span>${fmt(wow.cash.cur)}원</span>
          ${formatWowBadge(wow.cash.cur, wow.cash.prev, wow.maxAbsPct, "원")}
        </div>
        <div class="lg-wow-chip">
          <span class="lg-wow-chip-label">주간 적립</span>
          <span>${fmt(wow.pts.cur)}P</span>
          ${formatWowBadge(wow.pts.cur, wow.pts.prev, wow.maxAbsPct, "P")}
        </div>
        <div class="lg-wow-chip">
          <span class="lg-wow-chip-label">주간 응모</span>
          <span>${fmt(wow.events.cur)}건</span>
          ${formatWowBadge(wow.events.cur, wow.events.prev, wow.maxAbsPct, "건")}
        </div>
      </div>
    `;
  }

  // 2. 4-CHART ANALYTICS GRID
  function renderCharts() {
    if (typeof window.Chart === "undefined") return;
    renderChannelChart();
    renderSourceChart();
    renderPriceDistChart();
    renderDailyChart();
  }

  function getCommonChartScales() {
    return {
      grid: { color: "#1c1c1f" },
      ticks: { color: "#8c8c96", font: { family: "IBM Plex Mono, monospace", size: 10 } }
    };
  }

  // [Chart 1] Channel Volume & Avg Prize Price
  function renderChannelChart() {
    destroyChart("channels");
    const canvas = document.getElementById("lg-chart-channels");
    if (!canvas) return;

    const counts = [];
    const avgPrices = [];
    const labels = [];

    CHANNELS.forEach(ch => {
      const rows = state.events.filter(e => (e.channel || "other") === ch.key);
      const priced = rows.filter(e => Number(e.retail_price || 0) > 0);
      const avg = priced.length
        ? Math.round(priced.reduce((s, e) => s + Number(e.retail_price || 0), 0) / priced.length)
        : 0;
      labels.push(ch.label);
      counts.push(rows.length);
      avgPrices.push(avg);
    });

    const metaEl = document.getElementById("lg-meta-channels");
    if (metaEl) metaEl.textContent = `TOTAL ${fmt(state.events.length)} EV`;

    const common = getCommonChartScales();
    state.charts.channels = new Chart(canvas, {
      data: {
        labels,
        datasets: [
          {
            type: "bar",
            label: "응모 건수",
            data: counts,
            yAxisID: "y",
            backgroundColor: ["#ffffff", "#c4c4cc", "#8c8c96", "#63636b", "#46464d", "#323238"],
            borderColor: "#ffffff",
            borderWidth: 0,
            maxBarThickness: 28
          },
          {
            type: "line",
            label: "평균 단가(원)",
            data: avgPrices,
            yAxisID: "y1",
            borderColor: "#e4e4e7",
            backgroundColor: "#000000",
            borderWidth: 1.5,
            borderDash: [4, 3],
            pointRadius: 3.5,
            pointBackgroundColor: "#000000",
            pointBorderColor: "#ffffff",
            pointBorderWidth: 1.5,
            tension: 0.2
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: {
            labels: { color: "#b4b4bc", font: { family: "IBM Plex Mono, monospace", size: 10 }, boxWidth: 10 }
          }
        },
        scales: {
          x: { grid: { display: false }, ticks: common.ticks },
          y: {
            position: "left",
            beginAtZero: true,
            grid: common.grid,
            ticks: common.ticks
          },
          y1: {
            position: "right",
            beginAtZero: true,
            grid: { drawOnChartArea: false },
            ticks: {
              ...common.ticks,
              callback: v => (v >= 10000 ? `${(v / 10000).toFixed(0)}만` : fmt(v))
            }
          }
        }
      }
    });
  }

  // [Chart 2] Execution Source Comparison (pickle vs local_bot)
  function renderSourceChart() {
    destroyChart("sources");
    const canvas = document.getElementById("lg-chart-sources");
    if (!canvas) return;

    const groups = [
      { key: "pickle", label: "PICKLE (SNS·공공웹)" },
      { key: "local_bot", label: "LOCAL BOT (폼·슈투)" }
    ].map(g => {
      const rows = state.events.filter(e => e.source === g.key);
      const won = rows.filter(e => e.status === "won").length;
      const lost = rows.filter(e => e.status === "lost").length;
      const confirmed = won + lost;
      const priced = rows.filter(e => Number(e.retail_price || 0) > 0);
      const avgPrice = priced.length
        ? Math.round(priced.reduce((s, e) => s + Number(e.retail_price || 0), 0) / priced.length)
        : 0;
      return { ...g, total: rows.length, confirmed, won, avgPrice };
    });

    const tableEl = document.getElementById("lg-source-table");
    if (tableEl) {
      tableEl.innerHTML = `
        <thead>
          <tr><th>실행 주체</th><th>응모</th><th>확정</th><th>당첨</th><th>평균 단가</th></tr>
        </thead>
        <tbody>
          ${groups
            .map(
              g => `<tr>
              <td>${esc(g.label)}</td>
              <td>${fmt(g.total)}</td>
              <td>${fmt(g.confirmed)}</td>
              <td>${fmt(g.won)}</td>
              <td>${fmt(g.avgPrice)}원</td>
            </tr>`
            )
            .join("")}
        </tbody>
      `;
    }

    const common = getCommonChartScales();
    state.charts.sources = new Chart(canvas, {
      type: "bar",
      data: {
        labels: groups.map(g => g.key.toUpperCase()),
        datasets: [
          {
            label: "전체 응모",
            data: groups.map(g => g.total),
            backgroundColor: "#e4e4e7",
            maxBarThickness: 28
          },
          {
            label: "결과 확정",
            data: groups.map(g => g.confirmed),
            backgroundColor: "#71717a",
            maxBarThickness: 28
          },
          {
            label: "당첨",
            data: groups.map(g => g.won),
            backgroundColor: "#ffffff",
            borderColor: "#ffffff",
            borderWidth: 1,
            maxBarThickness: 28
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            labels: { color: "#b4b4bc", font: { family: "IBM Plex Mono, monospace", size: 10 }, boxWidth: 10 }
          }
        },
        scales: {
          x: { grid: { display: false }, ticks: common.ticks },
          y: { beginAtZero: true, grid: common.grid, ticks: common.ticks }
        }
      }
    });
  }

  // [Chart 3] Prize Price Tier Distribution
  function renderPriceDistChart() {
    destroyChart("prices");
    const canvas = document.getElementById("lg-chart-prices");
    if (!canvas) return;

    const buckets = [
      { label: "~5천원", count: 0 },
      { label: "1만원대", count: 0 },
      { label: "2~3만원대", count: 0 },
      { label: "5만원+", count: 0 },
      { label: "실물·미기재", count: 0 }
    ];

    state.events.forEach(e => {
      const p = Number(e.retail_price || 0);
      if (!p || p <= 0) buckets[4].count++;
      else if (p <= 5000) buckets[0].count++;
      else if (p < 20000) buckets[1].count++;
      else if (p < 50000) buckets[2].count++;
      else buckets[3].count++;
    });

    const total = Math.max(state.events.length, 1);
    const metaEl = document.getElementById("lg-meta-prices");
    if (metaEl) {
      const pricedCnt = state.events.length - buckets[4].count;
      metaEl.textContent = `PRICED ${fmt(pricedCnt)} (${Math.round((pricedCnt / total) * 100)}%)`;
    }

    const common = getCommonChartScales();
    state.charts.prices = new Chart(canvas, {
      type: "bar",
      data: {
        labels: buckets.map(b => b.label),
        datasets: [
          {
            label: "건수",
            data: buckets.map(b => b.count),
            backgroundColor: ["#71717a", "#a1a1aa", "#d4d4d8", "#ffffff", "#323238"],
            maxBarThickness: 32
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: ctx => `${fmt(ctx.parsed.y)}건 (${((ctx.parsed.y / total) * 100).toFixed(1)}%)`
            }
          }
        },
        scales: {
          x: { grid: { display: false }, ticks: common.ticks },
          y: { beginAtZero: true, grid: common.grid, ticks: common.ticks }
        }
      }
    });
  }

  // [Chart 4] Daily Points (daily_series) & Daily Applications Trend (7D / ALL + WoW Red/Blue)
  function renderDailyChart() {
    destroyChart("daily");
    const canvas = document.getElementById("lg-chart-daily");
    if (!canvas) return;

    const ptsMap = {};
    state.points
      .filter(p => p.record_type === "daily_series" && p.log_date)
      .forEach(p => {
        ptsMap[p.log_date] = (ptsMap[p.log_date] || 0) + Number(p.points || 0);
      });

    const evMap = {};
    state.events.forEach(e => {
      if (e.applied_at) {
        evMap[e.applied_at] = (evMap[e.applied_at] || 0) + 1;
      }
    });

    const allDates = Array.from(new Set([...Object.keys(ptsMap), ...Object.keys(evMap)])).sort();
    const dates = state.dailyRange === "7d" ? allDates.slice(-7) : allDates;

    const ptsData = dates.map(d => ptsMap[d] || 0);
    const evData = dates.map(d => evMap[d] || 0);
    const avgPts = ptsData.length ? ptsData.reduce((a, b) => a + b, 0) / ptsData.length : 0;

    // Proportional Red/Blue vs period average for daily points bars
    const deviations = ptsData.map(v => (avgPts > 0 ? ((v - avgPts) / avgPts) * 100 : 0));
    const maxAbsDev = Math.max(...deviations.map(Math.abs), 25);
    const barBg = deviations.map(dev => lgDeltaBarColors(dev, maxAbsDev).bg);
    const barBorder = deviations.map(dev => lgDeltaBarColors(dev, maxAbsDev).border);

    const sumPts = ptsData.reduce((a, b) => a + b, 0);
    const sumEv = evData.reduce((a, b) => a + b, 0);
    const metaEl = document.getElementById("lg-meta-daily");
    if (metaEl) {
      metaEl.textContent = `${fmt(sumPts)}P · ${fmt(sumEv)}건 (AVG ${fmt(Math.round(avgPts))}P/D)`;
    }

    const common = getCommonChartScales();
    state.charts.daily = new Chart(canvas, {
      data: {
        labels: dates.map(d => d.slice(5).replace("-", "/")),
        datasets: [
          {
            type: "bar",
            label: "일별 적립금(P)",
            data: ptsData,
            yAxisID: "y",
            backgroundColor: barBg,
            borderColor: barBorder,
            borderWidth: 1,
            maxBarThickness: 24
          },
          {
            type: "line",
            label: "일별 응모(건)",
            data: evData,
            yAxisID: "y1",
            borderColor: "#ffffff",
            backgroundColor: "#ffffff",
            borderWidth: 1.5,
            pointRadius: 2.5,
            pointBackgroundColor: "#000000",
            pointBorderColor: "#ffffff",
            tension: 0.2
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: {
            labels: { color: "#b4b4bc", font: { family: "IBM Plex Mono, monospace", size: 10 }, boxWidth: 10 }
          }
        },
        scales: {
          x: { grid: { display: false }, ticks: common.ticks },
          y: { position: "left", beginAtZero: true, grid: common.grid, ticks: common.ticks },
          y1: { position: "right", beginAtZero: true, grid: { drawOnChartArea: false }, ticks: common.ticks }
        }
      }
    });
  }

  // 3. AUTO STRATEGY INSIGHTS (RULE-BASED)
  function renderInsights() {
    const el = document.getElementById("lg-insights-grid");
    if (!el) return;

    const today = todayKST();
    const overdue = state.events.filter(
      e => e.status === "applied" && e.announce_date && e.announce_date < today
    );

    // Panel highlights
    const panels = state.points
      .filter(p => p.record_type === "panel_balance")
      .slice()
      .sort((a, b) => Number(b.points || 0) - Number(a.points || 0));

    const topPanels = panels.slice(0, 3);
    const flaggedPanels = panels.filter(p => /출금|AI 금지|직접 응답/i.test(p.memo || ""));

    // Resource allocation analysis
    const totalEv = Math.max(state.events.length, 1);
    const chStats = CHANNELS.map(ch => {
      const rows = state.events.filter(e => (e.channel || "other") === ch.key);
      const won = rows.filter(e => e.status === "won").length;
      const lost = rows.filter(e => e.status === "lost").length;
      const confirmed = won + lost;
      const lostRate = confirmed > 0 ? (lost / confirmed) * 100 : 0;
      return {
        ...ch,
        count: rows.length,
        share: (rows.length / totalEv) * 100,
        confirmed,
        won,
        lost,
        lostRate
      };
    }).sort((a, b) => b.count - a.count);

    const topCh = chStats[0];
    const secondCh = chStats[1];
    const snsShare = chStats
      .filter(c => c.key === "instagram" || c.key === "youtube")
      .reduce((s, c) => s + c.share, 0);
    const localBotCount = state.events.filter(e => e.source === "local_bot").length;
    const localBotShare = (localBotCount / totalEv) * 100;
    const targetLocalBotPct = Math.max(20, Math.min(35, Math.round(30 - localBotShare)));

    const worstLostCh = chStats
      .filter(c => c.confirmed >= 5)
      .sort((a, b) => b.lostRate - a.lostRate)[0];

    el.innerHTML = `
      <div class="lg-insight-card">
        <div>
          <div class="lg-insight-kicker">
            <span>01 // 발표일 경과 미확인 경고</span>
            <span class="lg-insight-tag ${overdue.length > 0 ? "is-alert" : ""}">${overdue.length > 0 ? "ACTION REQUIRED" : "CLEAR"}</span>
          </div>
          <div class="lg-insight-metric">${fmt(overdue.length)}건 미확인</div>
          <p class="lg-insight-body">
            발표일(${esc(today)} 이전)이 경과했으나 아직 <strong>applied</strong> 상태인 이벤트가
            <strong>${fmt(overdue.length)}건</strong> 있습니다.
            당첨·미당첨 확정 시 당첨률 지표가 정확해집니다.
          </p>
        </div>
        <div>
          <button type="button" class="btn-outline" style="width:100%;" onclick="window.ledgerApplyOverdueFilter()">
            미확인 ${fmt(overdue.length)}건 바로 필터링 →
          </button>
        </div>
      </div>

      <div class="lg-insight-card">
        <div>
          <div class="lg-insight-kicker">
            <span>02 // 출금 임박 · 주의 패널</span>
            <span class="lg-insight-tag">${fmt(flaggedPanels.length)} FLAGGED</span>
          </div>
          <div class="lg-insight-metric">TOP: ${topPanels[0] ? esc(topPanels[0].panel_name) + " (" + fmt(topPanels[0].points) + "P)" : "-"}</div>
          <ul class="lg-insight-list">
            ${(flaggedPanels.length ? flaggedPanels : topPanels)
              .slice(0, 4)
              .map(
                p => `<li>
                <span>${esc(p.panel_name)} <span style="color:#8c8c96;font-size:0.68rem;">${esc((p.memo || "").slice(0, 22))}</span></span>
                <span>${fmt(p.points)}P</span>
              </li>`
              )
              .join("")}
          </ul>
        </div>
        <div>
          <button type="button" class="btn-outline" style="width:100%;" onclick="window.ledgerSwitchSubTab('panels')">
            설문 패널 전체 현황 보기 →
          </button>
        </div>
      </div>

      <div class="lg-insight-card">
        <div>
          <div class="lg-insight-kicker">
            <span>03 // 리소스 배분 방향성</span>
            <span class="lg-insight-tag">ALLOCATION</span>
          </div>
          <div class="lg-insight-metric">SNS 편중 ${snsShare.toFixed(1)}% · 봇 ${localBotShare.toFixed(1)}%</div>
          <p class="lg-insight-body">
            상위 채널 <strong>${esc(topCh ? topCh.label : "-")}</strong>(${topCh ? topCh.share.toFixed(1) : "0"}%)·<strong>${esc(secondCh ? secondCh.label : "-")}</strong>(${secondCh ? secondCh.share.toFixed(1) : "0"}%)에 응모가 집중되어 있습니다.
            ${worstLostCh ? `확정 미당첨률이 가장 높은 채널은 <strong>${esc(worstLostCh.label)}</strong>(${worstLostCh.lostRate.toFixed(1)}%, ${worstLostCh.lost}/${worstLostCh.confirmed}건)입니다. ` : ""}
            로컬 봇(네이버·구글폼) 비중을 최소 <strong>+${targetLocalBotPct}%p</strong> 보강해 저경쟁 폼 응모 비율을 높이세요.
          </p>
        </div>
      </div>
    `;
  }

  // 4-1. EVENTS TABLE
  function renderEventsTable() {
    const tbody = document.getElementById("lg-events-tbody");
    const footEl = document.getElementById("lg-events-foot");
    if (!tbody) return;

    const today = todayKST();
    const sortVal = (document.getElementById("lg-sort-events") || {}).value || "announce_asc";
    const srcVal = (document.getElementById("lg-filter-source") || {}).value || "all";
    const chVal = (document.getElementById("lg-filter-channel") || {}).value || "all";
    const stVal = (document.getElementById("lg-filter-status") || {}).value || "all";
    const q = ((document.getElementById("lg-search-events") || {}).value || "").trim().toLowerCase();

    let rows = state.events.filter(e => {
      if (srcVal !== "all" && e.source !== srcVal) return false;
      if (chVal !== "all" && (e.channel || "other") !== chVal) return false;
      if (stVal !== "all" && e.status !== stVal) return false;
      if (sortVal === "overdue" && !(e.status === "applied" && e.announce_date && e.announce_date < today)) {
        return false;
      }
      if (q) {
        const hay = `${e.title || ""} ${e.host || ""} ${e.prize || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    rows = rows.slice().sort((a, b) => {
      if (sortVal === "price_desc") {
        return Number(b.retail_price || 0) - Number(a.retail_price || 0);
      }
      if (sortVal === "newest") {
        return String(b.applied_at || "").localeCompare(String(a.applied_at || "")) || (b.id - a.id);
      }
      if (sortVal === "overdue") {
        return String(a.announce_date || "9999-99-99").localeCompare(String(b.announce_date || "9999-99-99"));
      }
      // announce_asc (upcoming first, null last)
      const da = a.announce_date || "9999-99-99";
      const db = b.announce_date || "9999-99-99";
      return da.localeCompare(db);
    });

    const totalFiltered = rows.length;
    const visible = rows.slice(0, state.eventLimit);

    if (!visible.length) {
      tbody.innerHTML = `<tr><td colspan="9" style="text-align:center;color:var(--muted);padding:28px;">조건에 맞는 응모 내역이 없습니다.</td></tr>`;
    } else {
      tbody.innerHTML = visible
        .map(e => {
          const isOverdue = e.status === "applied" && e.announce_date && e.announce_date < today;
          const statusCls =
            e.status === "won"
              ? "is-solid"
              : isOverdue
              ? "is-overdue"
              : e.status === "lost"
              ? "is-dim"
              : "";
          const statusLabel = isOverdue ? "OVERDUE" : (e.status || "applied").toUpperCase();
          const srcLabel = e.source === "local_bot" ? "LOCAL BOT" : e.source === "pickle" ? "PICKLE" : (e.source || "manual").toUpperCase();
          const linkUrl = e.form_url || e.event_url || "";
          return `
            <tr>
              <td><span class="lg-badge ${e.source === "local_bot" ? "is-strong" : ""}">${esc(srcLabel)}</span></td>
              <td class="lg-mono">${esc(e.channel || "other")}</td>
              <td class="lg-title-cell">${
                linkUrl
                  ? `<a href="${esc(linkUrl)}" target="_blank" rel="noopener noreferrer">${esc(e.title)}</a>`
                  : esc(e.title)
              }</td>
              <td class="lg-title-cell">${esc(e.prize || "-")}</td>
              <td class="lg-num">${e.retail_price ? fmt(e.retail_price) + "원" : "-"}</td>
              <td class="lg-mono">${esc(e.deadline || "-")}</td>
              <td class="lg-mono">${esc(e.announce_date || "-")}</td>
              <td><span class="lg-badge ${statusCls}">${statusLabel}</span></td>
              <td class="lg-num">
                <button type="button" class="lg-act-btn" onclick="window.ledgerUpdateEventStatus(${e.id}, 'won')">당첨</button>
                <button type="button" class="lg-act-btn" onclick="window.ledgerUpdateEventStatus(${e.id}, 'lost')">미당첨</button>
              </td>
            </tr>
          `;
        })
        .join("");
    }

    if (footEl) {
      const moreBtn =
        totalFiltered > state.eventLimit
          ? `<button type="button" class="lg-mini-btn" onclick="window.ledgerLoadMoreEvents()">+100 더 보기 (${fmt(visible.length)} / ${fmt(totalFiltered)})</button>`
          : `<span>ALL ${fmt(totalFiltered)} SHOWN</span>`;
      footEl.innerHTML = `<span>FILTERED: ${fmt(totalFiltered)} / TOTAL: ${fmt(state.events.length)}</span>${moreBtn}`;
    }
  }

  // 4-2. GIFTICONS TABLE & ADD FORM
  function renderGifticonsTable() {
    const tbody = document.getElementById("lg-gifticons-tbody");
    if (!tbody) return;

    if (!state.gifticons.length) {
      tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;color:var(--muted);padding:24px;">등록된 기프티콘 정산 내역이 없습니다.</td></tr>`;
      return;
    }

    tbody.innerHTML = state.gifticons
      .map(g => {
        const retail = Number(g.retail_price || 0);
        const sold = Number(g.sold_price || 0);
        const eff = retail > 0 ? ((sold / retail) * 100).toFixed(1) + "%" : "-";
        const stCls = g.settle_status === "settled" || g.settle_status === "sold" ? "is-solid" : "";
        return `
          <tr>
            <td><strong>${esc(g.item_name)}</strong></td>
            <td class="lg-title-cell">${esc(g.host_event || "-")}</td>
            <td class="lg-num">${fmt(retail)}원</td>
            <td class="lg-num">${fmt(sold)}원</td>
            <td class="lg-num">${eff}</td>
            <td>${esc(g.platform || "-")} ${g.bank_note ? "· " + esc(g.bank_note) : ""}</td>
            <td class="lg-mono">${esc(g.won_at || "-")} → ${esc(g.settled_at || "-")}</td>
            <td>
              <select class="lg-select" style="padding:3px 6px;font-size:0.68rem;" onchange="window.ledgerUpdateGifticonStatus(${g.id}, this.value)">
                ${["pending", "listed", "sold", "settled"]
                  .map(st => `<option value="${st}" ${g.settle_status === st ? "selected" : ""}>${st.toUpperCase()}</option>`)
                  .join("")}
              </select>
              <span class="lg-badge ${stCls}" style="margin-left:4px;">${esc(g.settle_status)}</span>
            </td>
          </tr>
        `;
      })
      .join("");
  }

  // 4-3. SURVEY PANELS STATUS & BAR CHART
  function renderPanelsSection() {
    const barsEl = document.getElementById("lg-panel-bars");
    const tbody = document.getElementById("lg-panels-tbody");
    if (!barsEl || !tbody) return;

    const panels = state.points
      .filter(p => p.record_type === "panel_balance")
      .slice()
      .sort((a, b) => Number(b.points || 0) - Number(a.points || 0));

    const maxPt = Math.max(...panels.map(p => Number(p.points || 0)), 1);

    barsEl.innerHTML = panels.length
      ? panels
          .map((p, idx) => {
            const pct = Math.max(2, Math.round((Number(p.points || 0) / maxPt) * 100));
            const cls = idx < 2 ? "" : idx < 5 ? "is-mid" : "is-low";
            return `
              <div class="lg-pbar-row">
                <div class="lg-pbar-top">
                  <span>${esc(p.panel_name)}</span>
                  <span>${fmt(p.points)}P</span>
                </div>
                <div class="lg-pbar-track"><div class="lg-pbar-fill ${cls}" style="width:${pct}%"></div></div>
              </div>
            `;
          })
          .join("")
      : `<div style="color:var(--muted);font-size:0.76rem;">패널 잔액 데이터가 없습니다.</div>`;

    tbody.innerHTML = panels.length
      ? panels
          .map(p => {
            const memo = p.memo || "";
            let statusBadge = `<span class="lg-badge">정상</span>`;
            if (/AI 금지/i.test(memo)) {
              statusBadge = `<span class="lg-badge is-solid">AI 금지</span>`;
            } else if (/직접 응답/i.test(memo)) {
              statusBadge = `<span class="lg-badge is-strong">직접 응답 대기</span>`;
            } else if (/출금/i.test(memo)) {
              statusBadge = `<span class="lg-badge is-strong">출금 임박</span>`;
            }
            return `
              <tr>
                <td><strong>${esc(p.panel_name)}</strong></td>
                <td class="lg-num">${fmt(p.points)}P</td>
                <td>${statusBadge}</td>
                <td class="lg-mono">${esc(p.log_date || "-")}</td>
                <td style="color:#a1a1aa;white-space:normal;min-width:180px;">${esc(memo || "-")}</td>
              </tr>
            `;
          })
          .join("")
      : `<tr><td colspan="5" style="text-align:center;color:var(--muted);padding:20px;">패널 데이터가 없습니다.</td></tr>`;
  }

  // =========================================================
  // MUTATIONS (STATUS UPDATE, ADD GIFTICON, JSON IMPORT)
  // =========================================================
  async function updateEventStatus(id, newStatus) {
    const client = getSb();
    if (!client) return;
    const { error } = await client.from("ssalmuk_events").update({ status: newStatus }).eq("id", id);
    if (error) {
      console.error("[LEDGER updateEventStatus error]", error);
      showBanner(`[UPDATE ERROR] ${error.code || ""} ${error.message}`);
      return;
    }
    const target = state.events.find(e => e.id === id);
    if (target) target.status = newStatus;
    renderAll();
  }

  async function updateGifticonStatus(id, newStatus) {
    const client = getSb();
    if (!client) return;
    const patch = { settle_status: newStatus };
    if (newStatus === "settled") patch.settled_at = todayKST();
    const { error } = await client.from("ssalmuk_gifticons").update(patch).eq("id", id);
    if (error) {
      console.error("[LEDGER updateGifticonStatus error]", error);
      showBanner(`[UPDATE ERROR] ${error.code || ""} ${error.message}`);
      return;
    }
    const target = state.gifticons.find(g => g.id === id);
    if (target) Object.assign(target, patch);
    renderAll();
  }

  async function submitNewGifticon() {
    const client = getSb();
    const statusEl = document.getElementById("lg-gf-form-msg");
    if (!client) return;

    const itemName = (document.getElementById("lg-gf-item") || {}).value.trim();
    const hostEvent = (document.getElementById("lg-gf-host") || {}).value.trim();
    const retailPrice = parseInt((document.getElementById("lg-gf-retail") || {}).value || "0", 10) || 0;
    const soldPrice = parseInt((document.getElementById("lg-gf-sold") || {}).value || "0", 10) || 0;
    const platform = (document.getElementById("lg-gf-platform") || {}).value.trim();
    const bankNote = (document.getElementById("lg-gf-note") || {}).value.trim();
    const wonAt = (document.getElementById("lg-gf-wonat") || {}).value || todayKST();
    const settleStatus = (document.getElementById("lg-gf-status") || {}).value || "pending";

    if (!itemName) {
      if (statusEl) statusEl.textContent = "상품명을 입력해 주세요.";
      return;
    }

    const row = {
      item_name: itemName,
      host_event: hostEvent || null,
      retail_price: retailPrice,
      sold_price: soldPrice,
      platform: platform || null,
      bank_note: bankNote || null,
      won_at: wonAt,
      settled_at: settleStatus === "settled" ? todayKST() : null,
      settle_status: settleStatus
    };

    const { error } = await client.from("ssalmuk_gifticons").insert([row]);
    if (error) {
      console.error("[LEDGER insert gifticon error]", error);
      if (statusEl) statusEl.textContent = `저장 오류: ${error.message}`;
      return;
    }

    ["lg-gf-item", "lg-gf-host", "lg-gf-retail", "lg-gf-sold", "lg-gf-platform", "lg-gf-note"].forEach(id => {
      const inp = document.getElementById(id);
      if (inp) inp.value = "";
    });
    if (statusEl) statusEl.textContent = "신규 정산 내역이 저장되었습니다.";
    await loadLedgerDashboard(true);
  }

  // =========================================================
  // REMOTE BOT RUNNER (bot_commands)
  // =========================================================
  function isLedgerTabActive() {
    const sec = document.getElementById("sec-ledger");
    return Boolean(sec && sec.classList.contains("active"));
  }

  function stopBotPolling() {
    if (state.botPollTimer) {
      clearInterval(state.botPollTimer);
      state.botPollTimer = null;
    }
  }

  function startBotPolling() {
    if (state.botPollTimer) return;
    state.botPollTimer = setInterval(() => {
      if (!isAdminUser() || !isLedgerTabActive()) {
        stopBotPolling();
        return;
      }
      loadBotCommands();
    }, 6000);
  }

  function fmtKstShort(isoStr) {
    if (!isoStr) return "-";
    try {
      return new Date(isoStr).toLocaleString("ko-KR", {
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false
      });
    } catch {
      return String(isoStr).slice(5, 16);
    }
  }

  function renderBotCommands() {
    const panel = document.getElementById("lg-remote-panel");
    const listEl = document.getElementById("lg-bot-commands-list");
    const btn = document.getElementById("lg-btn-run-bot");
    const stopBtn = document.getElementById("lg-btn-stop-bot");
    const metaEl = document.getElementById("lg-bot-status-meta");
    if (!panel || !listEl || !btn) return;

    if (!isAdminUser()) {
      panel.style.display = "none";
      return;
    }
    panel.style.display = "flex";

    const latest = state.botCommands[0];
    const isPending = latest && latest.status === "pending";
    const isRunning = latest && latest.status === "running";

    if (isPending) {
      btn.disabled = true;
      btn.textContent = "실행 대기 중...";
      if (metaEl) metaEl.textContent = `CMD #${latest.id} PENDING · POLLING 6S`;
    } else if (isRunning) {
      btn.disabled = true;
      btn.textContent = "로컬 봇 응모 진행 중...";
      if (metaEl) metaEl.textContent = `CMD #${latest.id} RUNNING · POLLING 6S`;
    } else {
      btn.disabled = false;
      btn.textContent = "한번에 응모 실행";
      if (metaEl) metaEl.textContent = latest ? `LAST #${latest.id} ${String(latest.status).toUpperCase()}` : "READY";
    }

    if (stopBtn) {
      if (state.stopPending && (isPending || isRunning)) {
        stopBtn.disabled = true;
        stopBtn.textContent = "중단 요청 중...";
      } else if (isPending || isRunning) {
        stopBtn.disabled = false;
        stopBtn.textContent = "실행 중단";
      } else {
        stopBtn.disabled = true;
        stopBtn.textContent = "실행 중단";
      }
    }

    if (!state.botCommands.length) {
      listEl.innerHTML = `<div class="lg-bot-cmd-time">아직 원격 실행 기록이 없습니다.</div>`;
      return;
    }

    listEl.innerHTML = state.botCommands
      .map(c => {
        const p = c.params || {};
        const paramStr = `${p.max_days || 7}D / ${p.target_count || 20}건`;
        const st = String(c.status || "pending").toLowerCase();
        const badgeCls = st === "done" ? "is-solid" : st === "running" || st === "pending" ? "is-strong" : "is-dim";
        const timeText = c.finished_at
          ? `${fmtKstShort(c.started_at || c.created_at)} → ${fmtKstShort(c.finished_at)}`
          : fmtKstShort(c.started_at || c.created_at);
        const summary = c.result_summary || (st === "pending" ? "로컬 PC 리스너 대기 중..." : st === "running" ? "브라우저 자동 응모 진행 중..." : "-");
        return `
          <div class="lg-bot-cmd-row">
            <span class="lg-badge ${badgeCls}">${esc(st.toUpperCase())}</span>
            <span class="lg-mono" style="color:#a1a1aa;">#${c.id} · ${esc(paramStr)}</span>
            <span class="lg-bot-cmd-summary" title="${esc(summary)}">${esc(summary)}</span>
            <span class="lg-bot-cmd-time">${esc(timeText)}</span>
          </div>
        `;
      })
      .join("");
  }

  async function loadBotCommands() {
    if (!isAdminUser()) return;
    const client = getSb();
    if (!client) return;

    const { data, error } = await client
      .from("bot_commands")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(12);

    if (error) {
      console.warn("[LEDGER loadBotCommands error]", error);
      return;
    }

    const allRows = data || [];
    state.stopPending = allRows.some(c => c.command === "stop_hunter" && c.status === "pending");
    state.botCommands = allRows.filter(c => c.command === "run_hunter").slice(0, 5);

    const hasActive = state.botCommands.some(c => c.status === "pending" || c.status === "running");
    const latestDone = state.botCommands[0] && state.botCommands[0].status === "done";

    if (state.botHadActive && !hasActive && latestDone) {
      state.botHadActive = false;
      state.stopPending = false;
      stopBotPolling();
      renderBotCommands();
      await loadLedgerDashboard(true);
      return;
    }

    if (!hasActive) state.stopPending = false;
    state.botHadActive = hasActive;
    renderBotCommands();

    if (hasActive && isLedgerTabActive()) {
      startBotPolling();
    } else {
      stopBotPolling();
    }
  }

  async function stopRemoteBot() {
    if (!isAdminUser()) return;
    const client = getSb();
    if (!client) return;

    const activeRow = state.botCommands.find(c => c.status === "pending" || c.status === "running");
    if (!activeRow) return;
    if (!window.confirm("진행 중인 자동 응모를 즉시 중단할까요?")) return;

    const stopBtn = document.getElementById("lg-btn-stop-bot");
    if (stopBtn) {
      stopBtn.disabled = true;
      stopBtn.textContent = "중단 요청 중...";
    }

    if (activeRow.status === "pending") {
      const { error } = await client
        .from("bot_commands")
        .update({
          status: "failed",
          finished_at: new Date().toISOString(),
          result_summary: "시작 전 사용자 취소"
        })
        .eq("id", activeRow.id);
      if (error) {
        console.error("[LEDGER cancel pending error]", error);
        showBanner(`[CANCEL ERROR] ${error.code || ""} ${error.message}`);
      }
      await loadBotCommands();
      return;
    }

    state.stopPending = true;
    const { error } = await client.from("bot_commands").insert([{
      command: "stop_hunter",
      params: { target_command_id: activeRow.id },
      status: "pending"
    }]);
    if (error) {
      state.stopPending = false;
      console.error("[LEDGER stopRemoteBot error]", error);
      showBanner(`[STOP COMMAND ERROR] ${error.code || ""} ${error.message}`);
      renderBotCommands();
      return;
    }
    await loadBotCommands();
  }

  async function triggerRemoteBot() {
    if (!isAdminUser()) return;
    const client = getSb();
    if (!client) return;

    if (state.botCommands.some(c => c.status === "pending" || c.status === "running")) {
      return;
    }

    const maxDays = parseInt((document.getElementById("lg-bot-max-days") || {}).value || "7", 10) || 7;
    const targetCount = parseInt((document.getElementById("lg-bot-target-count") || {}).value || "20", 10) || 20;

    const btn = document.getElementById("lg-btn-run-bot");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "명령 전송 중...";
    }

    const { error } = await client.from("bot_commands").insert([{
      command: "run_hunter",
      params: { max_days: maxDays, target_count: targetCount },
      status: "pending"
    }]);

    if (error) {
      console.error("[LEDGER triggerRemoteBot error]", error);
      showBanner(`[BOT COMMAND ERROR] ${error.code || ""} ${error.message}`);
      renderBotCommands();
      return;
    }

    state.botHadActive = true;
    await loadBotCommands();
  }

  // =========================================================
  // PICKLE JSON NORMALIZATION & CHUNKED UPSERT (200/CHUNK)
  // =========================================================
  const FORM_URL_RE = /https?:\/\/(?:docs\.google\.com\/forms|forms\.gle|form\.naver\.com|naver\.me)[^\s<>"'()\],]+/i;

  function normUrlJS(u) {
    if (!u) return null;
    const cleaned = String(u).trim().split("#")[0].replace(/[.,);\]/]+$/, "");
    return cleaned.startsWith("http") ? cleaned : null;
  }

  function extractFormUrlJS(urlVal, notesText) {
    for (const cand of [notesText || "", urlVal || ""]) {
      const m = FORM_URL_RE.exec(cand);
      if (m) return normUrlJS(m[0]);
    }
    return null;
  }

  function normalizeChannelJS(raw, formUrl, urlVal) {
    const s = String(raw || "").trim().toLowerCase();
    if (s.includes("네이버폼") || s.includes("naver_form") || s.includes("naver")) return "naver_form";
    if (s.includes("구글폼") || s.includes("google_form") || s.includes("google")) return "google_form";
    if (s.includes("인스타") || s.includes("instagram")) return "instagram";
    if (s.includes("유튜브") || s.includes("youtube")) return "youtube";
    if (["웹", "홈페이지", "스모어", "왈라", "ms폼", "microsoft forms", "public_web"].some(k => s.includes(k))) return "public_web";

    const u = String(formUrl || urlVal || "").toLowerCase();
    if (u.includes("form.naver.com") || u.includes("naver.me")) return "naver_form";
    if (u.includes("docs.google.com/forms") || u.includes("forms.gle")) return "google_form";
    if (u.includes("instagram.com")) return "instagram";
    if (u.includes("youtube.com") || u.includes("youtu.be")) return "youtube";
    if (u.startsWith("http")) return "public_web";
    return "other";
  }

  function normalizeStatusJS(raw) {
    const s = String(raw || "").trim().toLowerCase();
    if (s === "won" || s === "당첨") return "won";
    if (s === "lost" || s === "미당첨") return "lost";
    if (s === "candidate" || s.includes("보류") || s.includes("확인불가")) return "candidate";
    return "applied";
  }

  function normalizeDateJS(raw, defaultYear = 2026) {
    if (!raw) return null;
    const s = String(raw).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const m = /^(\d{1,2})\/(\d{1,2})$/.exec(s);
    if (m) {
      const mm = String(parseInt(m[1], 10)).padStart(2, "0");
      const dd = String(parseInt(m[2], 10)).padStart(2, "0");
      return `${defaultYear}-${mm}-${dd}`;
    }
    return null;
  }

  async function sha1ShortJS(text) {
    const buf = new TextEncoder().encode(text);
    const hashBuf = await crypto.subtle.digest("SHA-1", buf);
    const hex = Array.from(new Uint8Array(hashBuf))
      .map(b => b.toString(16).padStart(2, "0"))
      .join("");
    return hex.slice(0, 16);
  }

  async function normalizePickleEntriesJS(rawEntries) {
    const dedupMap = new Map();
    let dupSkipped = 0;

    for (let i = 0; i < rawEntries.length; i++) {
      const entry = rawEntries[i] || {};
      const title = String(entry.title || entry.name || "").trim() || "(제목 미기재 이벤트)";
      const org = String(entry.org || entry.host || "").trim();
      const rawUrl = normUrlJS(entry.url || entry.event_url);
      const notesText = [entry.notes, entry.note].filter(Boolean).join("\n");
      const formUrl = normUrlJS(entry.form_url) || extractFormUrlJS(rawUrl, notesText);
      const channel = normalizeChannelJS(entry.channel || entry.platform, formUrl, rawUrl);
      const prize = String(entry.prize || entry.reward || "").trim() || null;
      const deadlineRaw = entry.deadline || entry.due_date;
      const deadline = deadlineRaw ? String(deadlineRaw).trim() : null;
      const announceDate = normalizeDateJS(entry.announce_date || entry.announce);
      const appliedAt = normalizeDateJS(entry.applied_at || entry.applied_date || entry.date);
      const status = normalizeStatusJS(entry.status);

      let dedupKey = String(entry.dedup_key || "").trim() || formUrl || rawUrl;
      if (!dedupKey) {
        const hash = await sha1ShortJS(`pickle:${org}:${title}`);
        dedupKey = `pickle:${hash}`;
      }

      const row = {
        source: entry.source || "pickle",
        channel,
        title,
        host: org || null,
        org: org || null,
        prize,
        retail_price: parseInt(entry.retail_price || 0, 10) || 0,
        event_url: rawUrl || formUrl,
        form_url: formUrl,
        deadline,
        dedup_key: dedupKey,
        status,
        applied_at: appliedAt,
        announce_date: announceDate
      };

      if (dedupMap.has(dedupKey)) dupSkipped++;
      dedupMap.set(dedupKey, row);
    }

    return { rows: Array.from(dedupMap.values()), dupSkipped };
  }

  async function upsertNormalizedPickleData(parsed, msgEl) {
    const client = getSb();
    if (!client) return 0;
    const rawEntries = Array.isArray(parsed) ? parsed : (parsed.entries || parsed.events || []);
    if (!rawEntries.length) {
      if (msgEl) msgEl.textContent = "유효한 entries 또는 events 배열이 비어 있습니다.";
      return 0;
    }

    if (msgEl) msgEl.textContent = `${fmt(rawEntries.length)}건 정규화 중...`;
    const { rows, dupSkipped } = await normalizePickleEntriesJS(rawEntries);

    const CHUNK = 200;
    let processed = 0;
    for (let i = 0; i < rows.length; i += CHUNK) {
      const chunk = rows.slice(i, i + CHUNK);
      const { error } = await client
        .from("ssalmuk_events")
        .upsert(chunk, { onConflict: "dedup_key" });
      if (error) throw error;
      processed += chunk.length;
      if (msgEl) {
        msgEl.textContent = `${fmt(processed)} / ${fmt(rows.length)} 처리 중...`;
      }
    }

    if (msgEl) {
      msgEl.textContent = `완료: ${fmt(rows.length)}건 병합 완료 (원본 ${fmt(rawEntries.length)}건 · 내부 중복 ${fmt(dupSkipped)}건 병합).`;
    }
    return rows.length;
  }

  async function mergePickleFile() {
    if (!isAdminUser()) return;
    const inp = document.getElementById("lg-pickle-file-input");
    const msgEl = document.getElementById("lg-file-merge-msg");
    const btn = document.getElementById("lg-btn-merge-file");
    if (!inp || !inp.files || !inp.files.length) {
      if (msgEl) msgEl.textContent = "먼저 .json 파일을 선택해 주세요.";
      return;
    }

    if (btn) btn.disabled = true;
    try {
      const text = await inp.files[0].text();
      const parsed = JSON.parse(text);
      await upsertNormalizedPickleData(parsed, msgEl);
      inp.value = "";
      await loadLedgerDashboard(true);
    } catch (err) {
      console.error("[LEDGER file merge error]", err);
      if (msgEl) msgEl.textContent = "병합 오류: " + (err.message || String(err));
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function runPickleJsonImport(textareaId, msgId, closeModalOnSuccess) {
    if (!isAdminUser()) return;
    const ta = document.getElementById(textareaId);
    const msgEl = document.getElementById(msgId);
    if (!ta) return;

    const raw = ta.value.trim();
    if (!raw) {
      if (msgEl) msgEl.textContent = "JSON 데이터를 붙여넣어 주세요.";
      return;
    }

    try {
      const parsed = JSON.parse(raw);
      await upsertNormalizedPickleData(parsed, msgEl);
      ta.value = "";
      await loadLedgerDashboard(true);
      if (closeModalOnSuccess) window.ledgerCloseImportModal();
    } catch (err) {
      console.error("[LEDGER import error]", err);
      if (msgEl) msgEl.textContent = "임포트 오류: " + (err.message || String(err));
    }
  }

  // =========================================================
  // UI CONTROLLERS EXPOSED TO WINDOW
  // =========================================================
  window.loadLedgerDashboard = loadLedgerDashboard;

  window.ledgerSwitchSubTab = function (sub) {
    state.subTab = sub;
    document.querySelectorAll(".lg-subtab-btn").forEach(b => {
      b.classList.toggle("active", b.dataset.lgTab === sub);
    });
    document.querySelectorAll(".lg-subview").forEach(v => {
      v.classList.toggle("active", v.id === "lg-view-" + sub);
    });
  };

  window.ledgerSetDailyRange = function (range) {
    state.dailyRange = range;
    document.querySelectorAll("[data-lg-range]").forEach(b => {
      b.classList.toggle("active", b.dataset.lgRange === range);
    });
    renderDailyChart();
  };

  window.ledgerApplyOverdueFilter = function () {
    window.ledgerSwitchSubTab("events");
    const sortEl = document.getElementById("lg-sort-events");
    const stEl = document.getElementById("lg-filter-status");
    if (sortEl) sortEl.value = "overdue";
    if (stEl) stEl.value = "applied";
    state.eventLimit = 100;
    renderEventsTable();
    const target = document.getElementById("lg-view-events");
    if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  window.ledgerFilterEvents = function () {
    state.eventLimit = 100;
    renderEventsTable();
  };

  window.ledgerLoadMoreEvents = function () {
    state.eventLimit += 100;
    renderEventsTable();
  };

  window.ledgerUpdateEventStatus = updateEventStatus;
  window.ledgerUpdateGifticonStatus = updateGifticonStatus;
  window.ledgerSubmitNewGifticon = submitNewGifticon;
  window.ledgerTriggerRemoteBot = triggerRemoteBot;
  window.ledgerStopRemoteBot = stopRemoteBot;
  window.ledgerMergePickleFile = mergePickleFile;

  window.ledgerOpenImportModal = function () {
    const m = document.getElementById("lg-import-modal");
    if (m) m.classList.add("open");
  };

  window.ledgerCloseImportModal = function () {
    const m = document.getElementById("lg-import-modal");
    if (m) m.classList.remove("open");
  };

  window.ledgerRunModalImport = function () {
    runPickleJsonImport("lg-modal-json-input", "lg-modal-import-msg", true);
  };

  window.ledgerRunInlineImport = function () {
    runPickleJsonImport("lg-inline-json-input", "lg-inline-import-msg", false);
  };
})();
