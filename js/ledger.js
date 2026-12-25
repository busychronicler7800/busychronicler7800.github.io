// =========================================================
// 07. LEDGER — MOBILE-FIRST MONOCHROME LEDGER, CHARTS & WIN MODAL
// =========================================================
(function () {
  "use strict";

  const PHASE_LABELS = {
    discovering: "수집 중",
    harvesting: "수확 완료",
    applying: "응모 중",
    cooling_down: "대기 중",
    done: "완료"
  };

  const state = {
    loaded: false,
    loading: false,
    events: [],
    gifticons: [],
    botCommands: [],
    botPollTimer: null,
    botHadActive: false,
    stopPending: false,
    quickFilter: "all", // all | today | applied | won | local_bot | pickle
    eventLimit: 100,
    chart14d: null
  };

  function getSb() {
    if (window.__bcSupabase) return window.__bcSupabase;
    if (typeof sb !== "undefined" && sb) return sb;
    return null;
  }

  function isAdminUser() {
    return (
      typeof currentUser !== "undefined" &&
      currentUser &&
      typeof ADMIN_EMAIL !== "undefined" &&
      currentUser.email === ADMIN_EMAIL
    );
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

  // Semantic monochrome + proportional alpha palette
  const RED_RGB = "229, 133, 133";
  const BLUE_RGB = "130, 169, 219";
  const COLOR_AMBER_WIN = "rgba(245, 158, 11, 0.85)";
  const COLOR_RED_CASH = "rgba(248, 113, 113, 0.88)";
  const COLOR_ZERO_GRAY = "#777777";
  const CHANNEL_RGB = {
    naver_form: "3, 199, 90",
    google_form: "139, 92, 246",
    instagram: "225, 48, 108",
    youtube: "239, 68, 68",
    other: "160, 168, 180"
  };

  function clamp01(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return 0;
    return Math.min(1, Math.max(0, n));
  }

  function propAlpha(value, maxVal, minA, maxA) {
    const r = maxVal > 0 ? clamp01(value / maxVal) : 0;
    return +(minA + r * (maxA - minA)).toFixed(3);
  }

  function channelBarColor(key, ratio) {
    const rgb = CHANNEL_RGB[key] || CHANNEL_RGB.other;
    const alpha = Math.min(0.62, +(0.22 + clamp01(ratio) * 0.45).toFixed(3));
    return `rgba(${rgb}, ${alpha})`;
  }

  function winMetricStyle(val) {
    return Number(val || 0) > 0 ? `color: ${COLOR_AMBER_WIN};` : `color: ${COLOR_ZERO_GRAY};`;
  }

  function cashMetricStyle(val) {
    return Number(val || 0) > 0 ? `color: ${COLOR_RED_CASH};` : `color: ${COLOR_ZERO_GRAY};`;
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

  // =========================================================
  // 1. DATA LOADING (PAGINATED ALL ROWS, ADMIN ONLY)
  // =========================================================
  async function fetchAllEvents(client) {
    const PAGE_SIZE = 1000;
    let all = [];
    let offset = 0;

    while (true) {
      const { data, error } = await client
        .from("ssalmuk_events")
        .select("id,source,channel,title,host,org,prize,retail_price,list_price,realized_krw,settlement_status,won_at,win_note,event_url,form_url,deadline,status,applied_at,announce_date,created_at")
        .order("applied_at", { ascending: false, nullsFirst: false })
        .order("id", { ascending: false })
        .range(offset, offset + PAGE_SIZE - 1);

      if (error) throw error;
      const rows = data || [];
      all = all.concat(rows);
      if (rows.length < PAGE_SIZE) break;
      offset += PAGE_SIZE;
    }
    return all;
  }

  async function loadLedgerDashboard(forceRefresh = false) {
    if (!isAdminUser()) return;
    if (state.loading) return;
    if (state.loaded && !forceRefresh) {
      renderAll();
      await loadBotCommands();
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
        await ensureChartJs().catch(() => {});
      }

      const [eventsAll, gfRes] = await Promise.all([
        fetchAllEvents(client),
        client.from("ssalmuk_gifticons").select("id,retail_price,sold_price,settle_status").limit(1000)
      ]);

      if (gfRes.error) {
        console.error("[LEDGER ssalmuk_gifticons error]", gfRes.error);
        showBanner(`ssalmuk_gifticons: ${gfRes.error.code || ""} ${gfRes.error.message}`);
      }

      state.events = eventsAll;
      state.gifticons = gfRes.data || [];
      state.loaded = true;

      if (syncEl) {
        const nowStr = new Date().toLocaleTimeString("ko-KR", { hour12: false });
        syncEl.textContent = `UPDATED ${nowStr} · ${fmt(state.events.length)} EV`;
      }

      renderAll();
      await loadBotCommands();
    } catch (err) {
      console.error("[LEDGER load exception]", err);
      showBanner("[LOAD ERROR] " + (err.message || String(err)));
      if (syncEl) syncEl.textContent = "SYNC FAILED";
    } finally {
      state.loading = false;
    }
  }

  function computeMetrics() {
    const today = todayKST();
    const totalCount = state.events.length;
    const todayCount = state.events.filter(e => e.applied_at === today).length;
    const wonEvents = state.events.filter(e => e.status === "won");
    const lostCount = state.events.filter(e => e.status === "lost").length;
    const confirmed = wonEvents.length + lostCount;
    const winRate = confirmed > 0 ? ((wonEvents.length / confirmed) * 100).toFixed(1) : "0.0";

    const settledGfs = state.gifticons.filter(g => g.settle_status === "settled" || g.settle_status === "sold");
    const gfRealized = settledGfs.reduce((s, g) => s + Number(g.sold_price || 0), 0);
    const evRealized = wonEvents.reduce((s, e) => s + Number(e.realized_krw || 0), 0);
    const realizedCash = gfRealized + evRealized;

    const evWonValue = wonEvents.reduce((s, e) => s + Number(e.list_price || e.retail_price || 0), 0);
    const gfWonValue = state.gifticons.reduce((s, g) => s + Number(g.retail_price || 0), 0);
    const totalWonValue = evWonValue > 0 ? evWonValue + gfWonValue : gfWonValue;

    return {
      today,
      totalCount,
      todayCount,
      wonCount: wonEvents.length,
      confirmed,
      winRate,
      realizedCash,
      totalWonValue,
      settledCount: settledGfs.length + wonEvents.filter(e => Number(e.realized_krw || 0) > 0).length
    };
  }

  function renderAll() {
    const m = computeMetrics();
    renderKPIs(m);
    renderChart14d();
    renderChannelBreakdown(m);
    renderEventsTable();
  }

  // =========================================================
  // 2. TOP KPI 4-CELL GRID
  // =========================================================
  function renderKPIs(m) {
    const el = document.getElementById("lg-kpi-grid");
    if (!el) return;

    const wonStyle = winMetricStyle(m.wonCount);
    const winRateStyle = winMetricStyle(parseFloat(m.winRate));
    const wonValStyle = winMetricStyle(m.totalWonValue);
    const cashStyle = cashMetricStyle(m.realizedCash);

    el.innerHTML = `
      <div class="lg-kpi-card">
        <div class="lg-kpi-label">누적 응모</div>
        <div class="lg-kpi-val" style="color:var(--fg);">${fmt(m.totalCount)}건</div>
        <div class="lg-kpi-sub">ALL TIME</div>
      </div>
      <div class="lg-kpi-card">
        <div class="lg-kpi-label">오늘 응모</div>
        <div class="lg-kpi-val" style="color:var(--fg);">${fmt(m.todayCount)}건</div>
        <div class="lg-kpi-sub">${esc(m.today)}</div>
      </div>
      <div class="lg-kpi-card">
        <div class="lg-kpi-label">당첨 건수</div>
        <div class="lg-kpi-val" style="${wonStyle}">${fmt(m.wonCount)}건</div>
        <div class="lg-kpi-sub">당첨률 <span style="${winRateStyle}">${m.winRate}%</span> (확정 ${fmt(m.confirmed)})</div>
      </div>
      <div class="lg-kpi-card">
        <div class="lg-kpi-label">확정 수익 (실현 현금)</div>
        <div class="lg-kpi-val" style="${cashStyle}">${fmt(m.realizedCash)}원</div>
        <div class="lg-kpi-sub">총 당첨 가액 <span style="${wonValStyle}">${fmt(m.totalWonValue)}원</span> (현물 포함)</div>
      </div>
    `;
  }

  // =========================================================
  // 2-B. MONOCHROME CHARTS (14D STACKED + CHANNEL BARS)
  // =========================================================
  function renderChart14d() {
    const canvas = document.getElementById("lg-chart-14d");
    if (!canvas || typeof window.Chart === "undefined") return;

    if (state.chart14d) {
      state.chart14d.destroy();
      state.chart14d = null;
    }

    const today = todayKST();
    const dates = [];
    for (let i = 13; i >= 0; i--) {
      dates.push(shiftDate(today, -i));
    }

    const localMap = {};
    const pickleMap = {};
    state.events.forEach(e => {
      if (!e.applied_at) return;
      if (e.source === "local_bot") {
        localMap[e.applied_at] = (localMap[e.applied_at] || 0) + 1;
      } else {
        pickleMap[e.applied_at] = (pickleMap[e.applied_at] || 0) + 1;
      }
    });

    const localData = dates.map(d => localMap[d] || 0);
    const pickleData = dates.map(d => pickleMap[d] || 0);
    const dailyTotals = dates.map((_, i) => localData[i] + pickleData[i]);
    const maxDaily = Math.max(...dailyTotals, 1);
    const sum14d = dailyTotals.reduce((a, b) => a + b, 0);

    const localBg = dailyTotals.map((tot, i) => `rgba(${RED_RGB}, ${localData[i] > 0 ? propAlpha(tot, maxDaily, 0.12, 0.55) : 0.12})`);
    const localBd = dailyTotals.map((tot, i) => `rgba(${RED_RGB}, ${localData[i] > 0 ? Math.min(0.67, +(propAlpha(tot, maxDaily, 0.12, 0.55) + 0.12).toFixed(3)) : 0.24})`);
    const pickleBg = dailyTotals.map((tot, i) => `rgba(${BLUE_RGB}, ${pickleData[i] > 0 ? propAlpha(tot, maxDaily, 0.12, 0.55) : 0.12})`);
    const pickleBd = dailyTotals.map((tot, i) => `rgba(${BLUE_RGB}, ${pickleData[i] > 0 ? Math.min(0.67, +(propAlpha(tot, maxDaily, 0.12, 0.55) + 0.12).toFixed(3)) : 0.24})`);

    const metaEl = document.getElementById("lg-meta-14d");
    if (metaEl) metaEl.textContent = `14D TOTAL ${fmt(sum14d)}건`;

    state.chart14d = new Chart(canvas, {
      type: "bar",
      data: {
        labels: dates.map(d => d.slice(5).replace("-", "/")),
        datasets: [
          {
            label: "LOCAL BOT",
            data: localData,
            backgroundColor: localBg,
            borderColor: localBd,
            borderWidth: 1,
            maxBarThickness: 18
          },
          {
            label: "PICKLE/MANUAL",
            data: pickleData,
            backgroundColor: pickleBg,
            borderColor: pickleBd,
            borderWidth: 1,
            maxBarThickness: 18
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
          },
          tooltip: {
            callbacks: {
              footer: items => {
                const tot = items.reduce((s, it) => s + (it.parsed.y || 0), 0);
                return `합계: ${fmt(tot)}건`;
              }
            }
          }
        },
        scales: {
          x: {
            stacked: true,
            grid: { display: false },
            ticks: { color: "#8c8c96", font: { family: "IBM Plex Mono, monospace", size: 9 }, maxRotation: 0 }
          },
          y: {
            stacked: true,
            beginAtZero: true,
            grid: { color: "#1c1c1f" },
            ticks: { color: "#8c8c96", font: { family: "IBM Plex Mono, monospace", size: 10 } }
          }
        }
      }
    });
  }

  function renderChannelBreakdown(m) {
    const barsEl = document.getElementById("lg-channel-bars");
    const sumEl = document.getElementById("lg-channel-summary");
    if (!barsEl || !sumEl) return;

    const groups = [
      { key: "naver_form", label: "네이버폼", match: c => c === "naver_form" },
      { key: "google_form", label: "구글폼", match: c => c === "google_form" },
      { key: "instagram", label: "인스타그램", match: c => c === "instagram" },
      { key: "youtube", label: "유튜브", match: c => c === "youtube" },
      { key: "other", label: "기타 (웹/오픈)", match: c => !["naver_form", "google_form", "instagram", "youtube"].includes(c) }
    ];

    const total = Math.max(state.events.length, 1);
    const counts = groups.map(g => {
      const cnt = state.events.filter(e => g.match(e.channel || "other")).length;
      const ratio = state.events.length > 0 ? cnt / state.events.length : 0;
      return { key: g.key, label: g.label, cnt, ratio, pct: ((cnt / total) * 100).toFixed(1) };
    });

    const maxCnt = Math.max(...counts.map(c => c.cnt), 1);
    barsEl.innerHTML = counts
      .map(c => {
        const w = c.cnt > 0 ? Math.max(3, Math.round((c.cnt / maxCnt) * 100)) : 0;
        const barColor = channelBarColor(c.key, c.ratio);
        return `
          <div class="lg-ch-row">
            <div class="lg-ch-top">
              <span>${esc(c.label)}</span>
              <span>${fmt(c.cnt)}건 (${c.pct}%)</span>
            </div>
            <div class="lg-ch-track"><div class="lg-ch-fill" style="width:${w}%;background:${barColor};"></div></div>
          </div>
        `;
      })
      .join("");

    const sumWinStyle = winMetricStyle(parseFloat(m.winRate));
    const sumWonValStyle = winMetricStyle(m.totalWonValue);
    const sumCashStyle = cashMetricStyle(m.realizedCash);
    sumEl.innerHTML = `
      <span>당첨률 <strong style="${sumWinStyle}">${m.winRate}%</strong> (${fmt(m.wonCount)}/${fmt(m.confirmed)})</span>
      <span>총 당첨 가액 <strong style="${sumWonValStyle}">${fmt(m.totalWonValue)}원</strong></span>
      <span>실현 현금 <strong style="${sumCashStyle}">${fmt(m.realizedCash)}원</strong></span>
    `;
  }

  // =========================================================
  // 3. REMOTE BOT RUNNER & LIVE PROGRESS GRAPH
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

  function parseSummaryPayload(raw) {
    if (!raw || typeof raw !== "string") return null;
    const trimmed = raw.trim();
    if (!trimmed.startsWith("{")) return null;
    try {
      const obj = JSON.parse(trimmed);
      if (obj && (obj.mode === "live" || obj.mode === "final")) return obj;
    } catch {
      return null;
    }
    return null;
  }

  function formatElapsed(startedAtIso, finishedAtIso, status) {
    if (!startedAtIso) return "00분 00초";
    const startMs = new Date(startedAtIso).getTime();
    const isFinished = (status === "done" || status === "failed") && finishedAtIso;
    const endMs = isFinished ? new Date(finishedAtIso).getTime() : Date.now();
    const diffSec = Math.max(0, Math.floor((endMs - startMs) / 1000));
    const mm = String(Math.floor(diffSec / 60)).padStart(2, "0");
    const ss = String(diffSec % 60).padStart(2, "0");
    return `${mm}분 ${ss}초`;
  }

  function isStalledUpdate(updatedAtHms) {
    if (!updatedAtHms || !/^\d{2}:\d{2}:\d{2}$/.test(updatedAtHms)) return false;
    const nowKst = new Date(Date.now() + 9 * 3600 * 1000);
    const curSec = nowKst.getUTCHours() * 3600 + nowKst.getUTCMinutes() * 60 + nowKst.getUTCSeconds();
    const parts = updatedAtHms.split(":").map(Number);
    const updSec = parts[0] * 3600 + parts[1] * 60 + parts[2];
    let diff = curSec - updSec;
    if (diff < -43200) diff += 86400;
    return diff >= 180;
  }

  function renderLiveProgress(latest) {
    const box = document.getElementById("lg-live-progress");
    if (!box) return;
    if (!latest) {
      box.style.display = "none";
      return;
    }

    const parsed = parseSummaryPayload(latest.result_summary);
    const isActive = latest.status === "pending" || latest.status === "running";
    if (!parsed && !isActive) {
      box.style.display = "none";
      return;
    }

    box.style.display = "flex";
    if (!parsed) {
      const waitText = latest.status === "pending" ? "로컬 PC 리스너 대기 중..." : "브라우저 초기화 중...";
      box.innerHTML = `
        <div class="lg-live-main-head">
          <span class="lg-live-big-num">0 / ${fmt((latest.params || {}).target_count || 20)}건 완료</span>
          <span class="lg-live-pct">0%</span>
        </div>
        <div class="lg-bar-track-main"><div class="lg-bar-fill-main" style="width:0%"></div></div>
        <div class="lg-live-strip">
          <span class="lg-badge ${latest.status === "running" ? "is-running" : "is-strong"}">${latest.status === "pending" ? "대기 중" : "시작 중"}</span>
          <span class="lg-mono" style="color:#a1a1aa;">경과 ${formatElapsed(latest.started_at || latest.created_at, latest.finished_at, latest.status)}</span>
          <span class="lg-live-current">${esc(latest.result_summary || waitText)}</span>
        </div>
      `;
      return;
    }

    const applied = Number(parsed.applied || 0);
    const target = Math.max(1, Number(parsed.target || (latest.params || {}).target_count || 20));
    const pct = Math.min(100, Math.round((applied / target) * 100));
    const attempted = Number(parsed.attempted || 0);
    const totalForms = Number(parsed.total_forms || 0);
    const skipped = Number(parsed.skipped || 0);
    const scanPct = totalForms > 0 ? Math.min(100, Math.round((attempted / totalForms) * 100)) : 0;

    const phaseKey = parsed.phase || (latest.status === "done" ? "done" : "applying");
    const phaseLabel = PHASE_LABELS[phaseKey] || phaseKey;
    const elapsed = formatElapsed(latest.started_at || latest.created_at, latest.finished_at, latest.status);
    const stalled = latest.status === "running" && isStalledUpdate(parsed.updated_at);
    const recent = Array.isArray(parsed.recent) ? parsed.recent.slice(-4) : [];

    const mainAlpha = propAlpha(applied, target, 0.18, 0.55);
    const mainBg = `rgba(${RED_RGB}, ${mainAlpha})`;
    const mainBd = `rgba(${RED_RGB}, ${Math.min(0.67, +(mainAlpha + 0.12).toFixed(3))})`;
    const scanAlpha = propAlpha(attempted, Math.max(totalForms, 1), 0.15, 0.32);
    const scanBg = `rgba(${BLUE_RGB}, ${scanAlpha})`;

    box.innerHTML = `
      <div class="lg-live-main-head">
        <span class="lg-live-big-num">${fmt(applied)} / ${fmt(target)}건 완료</span>
        <span class="lg-live-pct">${pct}%</span>
      </div>
      <div class="lg-bar-track-main"><div class="lg-bar-fill-main" style="width:${pct}%;background:${mainBg};border-right:1px solid ${mainBd};"></div></div>
      <div>
        <div class="lg-live-sub-head">
          <span>전체 폼 스캔: ${fmt(attempted)} / ${fmt(totalForms)}건 (${scanPct}%)</span>
          <span>스킵 ${fmt(skipped)}건</span>
        </div>
        <div class="lg-bar-track-sub"><div class="lg-bar-fill-sub" style="width:${scanPct}%;background:${scanBg};"></div></div>
      </div>
      <div class="lg-live-strip">
        <span class="lg-badge ${latest.status === "done" ? "is-done" : latest.status === "failed" ? "is-failed" : latest.status === "running" ? "is-running" : "is-strong"}">${esc(phaseLabel)}</span>
        <span class="lg-mono" style="color:#a1a1aa;">경과 ${esc(elapsed)}</span>
        ${parsed.last_action ? `<span class="lg-mono" style="color:#d4d4d8;">· ${esc(parsed.last_action)}</span>` : ""}
      </div>
      ${parsed.current_title ? `<div class="lg-live-current">▶ ${esc(parsed.current_title)}</div>` : ""}
      ${stalled ? `<div class="lg-stall-warn">응답 지연 감지 — 중단 후 재실행 권장 (마지막 갱신 ${esc(parsed.updated_at)})</div>` : ""}
      ${recent.length ? `<div class="lg-live-logs">${recent.map(r => `<div class="lg-live-log-line">${esc(r)}</div>`).join("")}</div>` : ""}
    `;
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
      if (metaEl) metaEl.textContent = `CMD #${latest.id} PENDING · POLL 6S`;
    } else if (isRunning) {
      btn.disabled = true;
      btn.textContent = "로컬 봇 응모 진행 중...";
      if (metaEl) metaEl.textContent = `CMD #${latest.id} RUNNING · POLL 6S`;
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

    renderLiveProgress(latest);

    if (!state.botCommands.length) {
      listEl.innerHTML = `<div class="lg-bot-cmd-time">아직 원격 실행 기록이 없습니다.</div>`;
      return;
    }

    listEl.innerHTML = state.botCommands
      .map(c => {
        const p = c.params || {};
        const paramStr = `${p.max_days || 7}D / ${p.target_count || 20}건`;
        const st = String(c.status || "pending").toLowerCase();
        const badgeCls = st === "done" ? "is-done" : st === "failed" ? "is-failed" : st === "running" ? "is-running" : st === "pending" ? "is-strong" : "is-dim";
        const timeText = c.finished_at
          ? `${fmtKstShort(c.started_at || c.created_at)} → ${fmtKstShort(c.finished_at)}`
          : fmtKstShort(c.started_at || c.created_at);

        const parsed = parseSummaryPayload(c.result_summary);
        let summaryText = c.result_summary || (st === "pending" ? "대기 중..." : st === "running" ? "진행 중..." : "-");
        if (parsed) {
          summaryText = parsed.summary_text || `성공 ${parsed.applied || 0}/${parsed.target || 20}건 · 스킵 ${parsed.skipped || 0}건`;
        }

        return `
          <div class="lg-bot-cmd-row">
            <span class="lg-badge ${badgeCls}">${esc(st.toUpperCase())}</span>
            <span class="lg-mono" style="color:#a1a1aa;">#${c.id} · ${esc(paramStr)}</span>
            <span class="lg-bot-cmd-summary" title="${esc(summaryText)}">${esc(summaryText)}</span>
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

  async function triggerRemoteBot() {
    if (!isAdminUser()) return;
    const client = getSb();
    if (!client) return;
    if (state.botCommands.some(c => c.status === "pending" || c.status === "running")) return;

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
      showBanner(`[BOT COMMAND ERROR] ${error.code || ""} ${error.message}`);
      renderBotCommands();
      return;
    }

    state.botHadActive = true;
    await loadBotCommands();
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
      if (error) showBanner(`[CANCEL ERROR] ${error.code || ""} ${error.message}`);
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
      showBanner(`[STOP COMMAND ERROR] ${error.code || ""} ${error.message}`);
      renderBotCommands();
      return;
    }
    await loadBotCommands();
  }

  // =========================================================
  // 4. EVENTS TABLE (QUICK FILTERS + WIN/SETTLEMENT MODAL)
  // =========================================================
  function renderEventsTable() {
    const tbody = document.getElementById("lg-events-tbody");
    const footEl = document.getElementById("lg-events-foot");
    if (!tbody) return;

    const today = todayKST();
    const q = ((document.getElementById("lg-search-events") || {}).value || "").trim().toLowerCase();
    const f = state.quickFilter;

    const filtered = state.events.filter(e => {
      if (f === "today" && e.applied_at !== today) return false;
      if (f === "applied" && e.status !== "applied") return false;
      if (f === "won" && e.status !== "won") return false;
      if (f === "local_bot" && e.source !== "local_bot") return false;
      if (f === "pickle" && e.source !== "pickle") return false;
      if (q) {
        const hay = `${e.title || ""} ${e.host || ""} ${e.org || ""} ${e.prize || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const visible = filtered.slice(0, state.eventLimit);
    if (!visible.length) {
      tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:var(--muted);padding:24px;">조건에 맞는 응모 내역이 없습니다.</td></tr>`;
    } else {
      tbody.innerHTML = visible
        .map(e => {
          const srcLabel = e.source === "local_bot" ? "LOCAL BOT" : e.source === "pickle" ? "PICKLE" : (e.source || "MANUAL").toUpperCase();
          const srcCls = e.source === "local_bot" ? "is-source is-local" : e.source === "pickle" ? "is-source is-pickle" : "is-source";
          const st = (e.status || "applied").toUpperCase();
          const stCls = e.status === "won" ? "is-won" : e.status === "lost" ? "is-lost" : "";
          const linkUrl = e.form_url || e.event_url || "";
          const winBtn = e.status === "won"
            ? `<button type="button" class="lg-act-btn is-win-act" onclick="window.ledgerOpenWinModal(${e.id})">정산/수정</button>`
            : `<button type="button" class="lg-act-btn is-win-act" onclick="window.ledgerOpenWinModal(${e.id})">당첨</button>`;
          return `
            <tr>
              <td><span class="lg-badge ${srcCls}">${esc(srcLabel)}</span></td>
              <td class="lg-title-cell">${
                linkUrl
                  ? `<a href="${esc(linkUrl)}" target="_blank" rel="noopener noreferrer">${esc(e.title)}</a>`
                  : esc(e.title)
              }</td>
              <td class="lg-mono">${esc(e.deadline || "-")}</td>
              <td><span class="lg-badge ${stCls}">${esc(st)}</span></td>
              <td class="lg-num">
                ${winBtn}
                <button type="button" class="lg-act-btn is-lost-act" onclick="window.ledgerUpdateEventStatus(${e.id}, 'lost')">미당첨</button>
              </td>
            </tr>
          `;
        })
        .join("");
    }

    if (footEl) {
      const moreBtn =
        filtered.length > state.eventLimit
          ? `<button type="button" class="lg-mini-btn" onclick="window.ledgerLoadMoreEvents()">+100 더 보기 (${fmt(visible.length)} / ${fmt(filtered.length)})</button>`
          : `<span>ALL ${fmt(filtered.length)} SHOWN</span>`;
      footEl.innerHTML = `<span>FILTERED ${fmt(filtered.length)} / TOTAL ${fmt(state.events.length)}</span>${moreBtn}`;
    }
  }

  async function updateEventStatus(id, newStatus) {
    if (!isAdminUser()) return;
    const client = getSb();
    if (!client) return;
    const { error } = await client.from("ssalmuk_events").update({ status: newStatus }).eq("id", id);
    if (error) {
      showBanner(`[UPDATE ERROR] ${error.code || ""} ${error.message}`);
      return;
    }
    const target = state.events.find(e => e.id === id);
    if (target) target.status = newStatus;
    renderAll();
  }

  // =========================================================
  // 4-B. WIN & SETTLEMENT MODAL
  // =========================================================
  function openWinModal(eventId) {
    const m = document.getElementById("lg-win-modal");
    if (!m) return;

    const ev = eventId != null ? state.events.find(e => e.id === eventId) : null;
    document.getElementById("lg-win-id").value = ev ? String(ev.id) : "";
    document.getElementById("lg-win-title").value = ev ? (ev.title || "") : "";
    document.getElementById("lg-win-org").value = ev ? (ev.org || ev.host || "") : "";
    document.getElementById("lg-win-channel").value = ev ? (ev.channel || "public_web") : "public_web";
    document.getElementById("lg-win-prize").value = ev ? (ev.prize || "") : "";
    document.getElementById("lg-win-list-price").value = ev ? String(ev.list_price || ev.retail_price || 0) : "0";
    document.getElementById("lg-win-realized-krw").value = ev ? String(ev.realized_krw || 0) : "0";
    document.getElementById("lg-win-settlement").value = ev && ev.settlement_status ? ev.settlement_status : "수령 대기";
    document.getElementById("lg-win-won-at").value = ev && ev.won_at ? ev.won_at : todayKST();
    document.getElementById("lg-win-note").value = ev ? (ev.win_note || "") : "";

    const msgEl = document.getElementById("lg-win-modal-msg");
    if (msgEl) msgEl.textContent = "";
    m.classList.add("open");
  }

  function closeWinModal() {
    const m = document.getElementById("lg-win-modal");
    if (m) m.classList.remove("open");
  }

  async function saveWinModal() {
    if (!isAdminUser()) return;
    const client = getSb();
    const msgEl = document.getElementById("lg-win-modal-msg");
    if (!client) return;

    const idRaw = (document.getElementById("lg-win-id") || {}).value || "";
    const title = ((document.getElementById("lg-win-title") || {}).value || "").trim();
    const org = ((document.getElementById("lg-win-org") || {}).value || "").trim();
    const channel = (document.getElementById("lg-win-channel") || {}).value || "public_web";
    const prize = ((document.getElementById("lg-win-prize") || {}).value || "").trim();
    const listPrice = parseInt((document.getElementById("lg-win-list-price") || {}).value || "0", 10) || 0;
    const realizedKrw = parseInt((document.getElementById("lg-win-realized-krw") || {}).value || "0", 10) || 0;
    const settlementStatus = (document.getElementById("lg-win-settlement") || {}).value || "수령 대기";
    const wonAt = (document.getElementById("lg-win-won-at") || {}).value || todayKST();
    const winNote = ((document.getElementById("lg-win-note") || {}).value || "").trim();

    if (!title) {
      if (msgEl) msgEl.textContent = "이벤트명을 입력해 주세요.";
      return;
    }

    const patch = {
      title,
      org: org || null,
      host: org || null,
      channel,
      prize: prize || null,
      retail_price: listPrice,
      list_price: listPrice,
      realized_krw: realizedKrw,
      settlement_status: settlementStatus,
      won_at: wonAt,
      win_note: winNote || null,
      status: "won"
    };

    if (msgEl) msgEl.textContent = "저장 중...";
    try {
      if (idRaw) {
        const { error } = await client.from("ssalmuk_events").update(patch).eq("id", Number(idRaw));
        if (error) throw error;
      } else {
        const row = {
          ...patch,
          source: "manual",
          applied_at: wonAt,
          dedup_key: `manual-win://${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
        };
        const { error } = await client.from("ssalmuk_events").insert([row]);
        if (error) throw error;
      }
      closeWinModal();
      await loadLedgerDashboard(true);
    } catch (err) {
      console.error("[LEDGER saveWinModal error]", err);
      if (msgEl) msgEl.textContent = "저장 오류: " + (err.message || String(err));
    }
  }

  // =========================================================
  // 5. PICKLE JSON NORMALIZATION & CHUNKED UPSERT (MODAL)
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
      return `${defaultYear}-${String(parseInt(m[1], 10)).padStart(2, "0")}-${String(parseInt(m[2], 10)).padStart(2, "0")}`;
    }
    return null;
  }

  async function sha1ShortJS(text) {
    const buf = new TextEncoder().encode(text);
    const hashBuf = await crypto.subtle.digest("SHA-1", buf);
    return Array.from(new Uint8Array(hashBuf))
      .map(b => b.toString(16).padStart(2, "0"))
      .join("")
      .slice(0, 16);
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
        dedupKey = `pickle:${await sha1ShortJS(`pickle:${org}:${title}`)}`;
      }

      if (dedupMap.has(dedupKey)) dupSkipped++;
      dedupMap.set(dedupKey, {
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
      });
    }

    return { rows: Array.from(dedupMap.values()), dupSkipped };
  }

  async function mergePickleFile() {
    if (!isAdminUser()) return;
    const client = getSb();
    const inp = document.getElementById("lg-pickle-file-input");
    const msgEl = document.getElementById("lg-file-merge-msg");
    const btn = document.getElementById("lg-btn-merge-file");
    if (!client || !inp || !inp.files || !inp.files.length) {
      if (msgEl) msgEl.textContent = "먼저 .json 파일을 선택해 주세요.";
      return;
    }

    if (btn) btn.disabled = true;
    try {
      const parsed = JSON.parse(await inp.files[0].text());
      const rawEntries = Array.isArray(parsed) ? parsed : (parsed.entries || parsed.events || []);
      if (!rawEntries.length) {
        if (msgEl) msgEl.textContent = "유효한 entries/events 배열이 없습니다.";
        return;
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
        if (msgEl) msgEl.textContent = `${fmt(processed)} / ${fmt(rows.length)} 처리 중...`;
      }

      inp.value = "";
      if (msgEl) {
        msgEl.textContent = `완료: ${fmt(rows.length)}건 병합 완료 (원본 ${fmt(rawEntries.length)}건 · 내부 중복 ${fmt(dupSkipped)}건).`;
      }
      await loadLedgerDashboard(true);
    } catch (err) {
      console.error("[LEDGER file merge error]", err);
      if (msgEl) msgEl.textContent = "병합 오류: " + (err.message || String(err));
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  // =========================================================
  // 6. WINDOW EXPORTS
  // =========================================================
  window.loadLedgerDashboard = loadLedgerDashboard;
  window.ledgerTriggerRemoteBot = triggerRemoteBot;
  window.ledgerStopRemoteBot = stopRemoteBot;
  window.ledgerUpdateEventStatus = updateEventStatus;
  window.ledgerOpenWinModal = openWinModal;
  window.ledgerCloseWinModal = closeWinModal;
  window.ledgerSaveWinModal = saveWinModal;
  window.ledgerMergePickleFile = mergePickleFile;

  window.ledgerSetQuickFilter = function (filterKey) {
    state.quickFilter = filterKey;
    state.eventLimit = 100;
    document.querySelectorAll(".lg-qfilter-btn").forEach(b => {
      b.classList.toggle("active", b.dataset.lgFilter === filterKey);
    });
    renderEventsTable();
  };

  window.ledgerFilterEvents = function () {
    state.eventLimit = 100;
    renderEventsTable();
  };

  window.ledgerLoadMoreEvents = function () {
    state.eventLimit += 100;
    renderEventsTable();
  };

  window.ledgerOpenImportModal = function () {
    const m = document.getElementById("lg-import-modal");
    if (m) m.classList.add("open");
  };

  window.ledgerCloseImportModal = function () {
    const m = document.getElementById("lg-import-modal");
    if (m) m.classList.remove("open");
  };
})();
