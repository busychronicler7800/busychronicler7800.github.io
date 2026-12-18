// =========================================================
// 05. REPORT HUB — 4 TABS (MORNING / REVIEW / WORKLOG / STOCKS)
// =========================================================
let cachedDailyReviews = [];
let cachedWorkLogs = [];
let cachedMorningBriefs = [];
let cachedStockReports = [];
let openDailyReviewIds = new Set();
let openWorkLogIds = new Set();
let chartInstances = {};
let trajectoryZoomMode = "all";
let lastRenderedPortfolioSnap = null;
let lastRenderedMaxAbsPct = null;

const STOCK_SLOT_LABELS = {
  KR_CLOSE: "17:00 한국장 마감",
  OPEN: "23:30 미국장 개장",
  MID: "00:30 초반",
  LATE: "03:00 중후반",
  CLOSE: "07:00 마감",
  WEEKEND: "주말 스냅샷"
};

// =========================================================
// RELATIVE INTENSITY COLOR ENGINE (MONOCHROME + DYNAMIC HEAT)
// =========================================================
function computePortfolioMaxAbsPct(snap) {
  if (!snap) return 10;
  const values = [
    Math.abs(Number(snap.total_return_pct || 0)),
    Math.abs(Number(snap.us_return_pct || 0)),
    Math.abs(Number(snap.kr_return_pct || 0))
  ];
  const holdings = Array.isArray(snap.holdings) ? snap.holdings : [];
  holdings.forEach(h => {
    const v = Math.abs(Number(h.return_pct || 0));
    if (Number.isFinite(v)) values.push(v);
  });
  const maxVal = Math.max(...values, 0);
  return maxVal > 0 ? maxVal : 1;
}

function computeLocalMaxAbsPct(rawText) {
  if (!rawText) return 1;
  const matches = String(rawText).matchAll(/[+\-](\d{1,3}(?:,\d{3})*(?:\.\d+)?)\s*%/g);
  let maxVal = 0;
  for (const m of matches) {
    const v = parseFloat(m[1].replace(/,/g, ""));
    if (Number.isFinite(v) && v > maxVal) maxVal = v;
  }
  return maxVal > 0 ? maxVal : 1;
}

function getRelativePctTextColor(val, maxAbs) {
  const num = Number(val || 0);
  if (!Number.isFinite(num) || num === 0) return "#999999";
  const denom = maxAbs > 0 ? maxAbs : Math.abs(num);
  const ratio = Math.min(1, Math.max(0, Math.abs(num) / denom));

  if (num > 0) {
    const sat = Math.round(28 + ratio * 64);
    const light = Math.round(78 - ratio * 20);
    return `hsl(2, ${sat}%, ${light}%)`;
  } else {
    const sat = Math.round(28 + ratio * 66);
    const light = Math.round(78 - ratio * 20);
    return `hsl(214, ${sat}%, ${light}%)`;
  }
}

function getRelativePctBarColors(val, maxAbs) {
  const num = Number(val || 0);
  if (!Number.isFinite(num) || num === 0) {
    return { bg: "rgba(150, 150, 150, 0.35)", border: "#888888" };
  }
  const denom = maxAbs > 0 ? maxAbs : Math.abs(num);
  const ratio = Math.min(1, Math.max(0, Math.abs(num) / denom));
  const alpha = (0.26 + ratio * 0.62).toFixed(2);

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

// =========================================================
// REPORT RICH FORMATTER (AUTO-NEWLINE + MEDIA + HEAT ACCENTS)
// =========================================================
function getKrChangeClass(val) {
  const num = Number(val || 0);
  if (num > 0) return "rf-up";
  if (num < 0) return "rf-down";
  return "rf-flat";
}

function normalizeReportText(rawText) {
  let s = String(rawText || "").replace(/\r\n/g, "\n");
  s = s.replace(/(\[[^\]]+\])\s+(?=•|\d+\.|-\s|→|※|\[(?:IMG|YT|LINK):)/g, "$1\n");
  s = s.replace(/\s+•\s+/g, "\n• ");
  s = s.replace(/\s+(?:→|->)\s+/g, "\n→ ");
  s = s.replace(/([.!?])\s+-\s+(?=[가-힣A-Za-z0-9\[])/g, "$1\n- ");
  s = s.replace(/\s+(\[(?:IMG|YT|LINK):[^\]]+\])/g, "\n$1");
  return s;
}

function extractYouTubeId(url) {
  const m = String(url || "").match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/
  );
  return m ? m[1] : null;
}

function renderReportMediaLine(trimmed) {
  const imgTag = trimmed.match(/^\[IMG:\s*(https?:\/\/[^\s\]]+)\s*\]$/i);
  if (imgTag) {
    const safeUrl = escapeHtml(imgTag[1]);
    return `<div class="rf-media-wrap"><a href="${safeUrl}" target="_blank" rel="noopener noreferrer"><img class="rf-media-img" src="${safeUrl}" alt="Exhibition media" loading="lazy" onerror="this.closest('.rf-media-wrap').style.display='none'" /></a></div>`;
  }

  const ytTag = trimmed.match(/^\[YT:\s*(https?:\/\/[^\s\]]+)\s*\]$/i);
  const ytCandidate = ytTag ? ytTag[1] : (/^https?:\/\/(?:www\.)?(?:youtube\.com|youtu\.be)\/\S+$/i.test(trimmed) ? trimmed : null);
  if (ytCandidate) {
    const vid = extractYouTubeId(ytCandidate);
    if (vid) {
      return `<div class="rf-yt-wrap"><iframe src="https://www.youtube.com/embed/${escapeHtml(vid)}" title="Exhibition Video" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen loading="lazy"></iframe></div>`;
    }
  }

  const linkTag = trimmed.match(/^\[LINK:\s*(?:([^|\]]+)\|\s*)?(https?:\/\/[^\s\]]+)\s*\]$/i);
  if (linkTag) {
    const label = escapeHtml((linkTag[1] || "전시 상세 / 예매 정보 보기").trim());
    const safeUrl = escapeHtml(linkTag[2]);
    return `<div><a class="rf-ext-link" href="${safeUrl}" target="_blank" rel="noopener noreferrer">${label} ↗</a></div>`;
  }

  if (/^https?:\/\/\S+\.(?:jpg|jpeg|png|webp)(?:\?\S*)?$/i.test(trimmed)) {
    const safeUrl = escapeHtml(trimmed);
    return `<div class="rf-media-wrap"><a href="${safeUrl}" target="_blank" rel="noopener noreferrer"><img class="rf-media-img" src="${safeUrl}" alt="Exhibition image" loading="lazy" onerror="this.closest('.rf-media-wrap').style.display='none'" /></a></div>`;
  }

  return null;
}

function highlightReportInline(escapedText, scaleMax = null) {
  let html = escapedText;
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong class="rf-strong">$1</strong>');
  html = html
    .replace(/\[경제\]/g, '<span class="rf-tag rf-tag-econ">경제</span>')
    .replace(/\[IT\]/g, '<span class="rf-tag rf-tag-it">IT</span>')
    .replace(/\[정치\]/g, '<span class="rf-tag rf-tag-pol">정치</span>')
    .replace(/\[세계\]/g, '<span class="rf-tag rf-tag-world">세계</span>');

  html = html.replace(
    /(^|[\s(\/·:,])([+\-])(\d{1,3}(?:,\d{3})*(?:\.\d+)?(?:\s*%p|\s*%|원|만원|주))/g,
    (match, prefix, sign, numPart) => {
      const numericVal = parseFloat(numPart.replace(/,/g, ""));
      if (!numericVal) return `${prefix}<span class="rf-flat">${sign}${numPart}</span>`;
      const cls = sign === "+" ? "rf-up" : "rf-down";
      const trimmedUnit = numPart.trim();
      if ((trimmedUnit.endsWith("%") || trimmedUnit.endsWith("%p")) && scaleMax && scaleMax > 0) {
        const signedVal = sign === "-" ? -numericVal : numericVal;
        const relColor = getRelativePctTextColor(signedVal, scaleMax);
        return `${prefix}<span class="${cls}" style="color:${relColor};">${sign}${numPart}</span>`;
      }
      return `${prefix}<span class="${cls}">${sign}${numPart}</span>`;
    }
  );
  return html;
}

function formatBulletLead(escapedBody, scaleMax = null) {
  const colonIdx = escapedBody.indexOf(": ");
  if (colonIdx > 0 && colonIdx <= 48) {
    const head = escapedBody.slice(0, colonIdx + 1);
    const tail = escapedBody.slice(colonIdx + 1);
    return `<strong class="rf-lead">${highlightReportInline(head, scaleMax)}</strong>${highlightReportInline(tail, scaleMax)}`;
  }
  if (escapedBody.length <= 50) {
    return `<strong class="rf-lead">${highlightReportInline(escapedBody, scaleMax)}</strong>`;
  }
  return `<span class="rf-bullet-text">${highlightReportInline(escapedBody, scaleMax)}</span>`;
}

function formatKeyValuePrefix(escapedBody, scaleMax = null) {
  const colonIdx = escapedBody.indexOf(": ");
  if (colonIdx > 0 && colonIdx <= 36) {
    const head = escapedBody.slice(0, colonIdx + 1);
    const tail = escapedBody.slice(colonIdx + 1);
    return `<span class="rf-key">${highlightReportInline(head, scaleMax)}</span>${highlightReportInline(tail, scaleMax)}`;
  }
  return highlightReportInline(escapedBody, scaleMax);
}

function formatReportText(rawText, scaleMax = null) {
  if (!rawText || !String(rawText).trim()) {
    return '<div class="rf-body"><div class="rf-empty">기록 없음</div></div>';
  }

  const normalized = normalizeReportText(rawText);
  const effectiveScale = (scaleMax && scaleMax > 0) ? scaleMax : computeLocalMaxAbsPct(normalized);
  const lines = normalized.split("\n");
  const out = [];

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      if (out.length > 0 && !out[out.length - 1].includes("rf-spacer")) {
        out.push('<div class="rf-spacer"></div>');
      }
      continue;
    }

    const mediaHtml = renderReportMediaLine(trimmed);
    if (mediaHtml) {
      out.push(mediaHtml);
      continue;
    }

    const escaped = escapeHtml(trimmed);

    if (trimmed.startsWith("※")) {
      out.push(`<div class="rf-notice">${highlightReportInline(escaped, effectiveScale)}</div>`);
      continue;
    }
    if (/^\[[^\]]+\]$/.test(trimmed)) {
      out.push(`<div class="rf-heading">${escapeHtml(trimmed.slice(1, -1))}</div>`);
      continue;
    }
    if (trimmed.startsWith("→") || trimmed.startsWith("->")) {
      const body = trimmed.replace(/^(?:→|->)\s*/, "");
      out.push(`<div class="rf-insight"><span class="rf-arrow">→</span><span>${formatKeyValuePrefix(escapeHtml(body), effectiveScale)}</span></div>`);
      continue;
    }
    if (trimmed.startsWith("•")) {
      const bodyEscaped = escapeHtml(trimmed.slice(1).trim());
      const newsMatch = bodyEscaped.match(/^(\[(?:경제|IT|정치|세계)\])\s*(.+)$/);
      if (newsMatch) {
        const tagHtml = highlightReportInline(newsMatch[1], effectiveScale);
        const rest = newsMatch[2];
        const dashIdx = rest.indexOf(" - ");
        if (dashIdx > 0 && dashIdx <= 65) {
          out.push(
            `<div class="rf-bullet rf-news-head"><span class="rf-dot">•</span><span>${tagHtml}<strong class="rf-lead">${highlightReportInline(rest.slice(0, dashIdx), effectiveScale)}</strong><div style="margin-top:3px; color:#b8b8b8; font-size:0.81rem;">${highlightReportInline(rest.slice(dashIdx + 3), effectiveScale)}</div></span></div>`
          );
        } else {
          out.push(
            `<div class="rf-bullet rf-news-head"><span class="rf-dot">•</span><span>${tagHtml}<strong class="rf-lead">${highlightReportInline(rest, effectiveScale)}</strong></span></div>`
          );
        }
      } else {
        out.push(`<div class="rf-bullet"><span class="rf-dot">•</span><span>${formatBulletLead(bodyEscaped, effectiveScale)}</span></div>`);
      }
      continue;
    }

    const numMatch = trimmed.match(/^(\d+\.)\s+(.+)$/);
    if (numMatch) {
      out.push(`<div class="rf-numbered"><span class="rf-num">${escapeHtml(numMatch[1])}</span><span>${formatBulletLead(escapeHtml(numMatch[2]), effectiveScale)}</span></div>`);
      continue;
    }
    if (/^-\s+/.test(trimmed)) {
      const body = trimmed.replace(/^-\s+/, "");
      out.push(`<div class="rf-sub"><span class="rf-dash">-</span><span>${formatKeyValuePrefix(escapeHtml(body), effectiveScale)}</span></div>`);
      continue;
    }
    out.push(`<div class="rf-line">${highlightReportInline(escaped, effectiveScale)}</div>`);
  }

  return `<div class="rf-body">${out.join("")}</div>`;
}

// =========================================================
// REALTIME AI REPORT CONFIG (SUPABASE report_config)
// =========================================================
async function toggleReportConfigPanel() {
  if (!currentUser || currentUser.email !== ADMIN_EMAIL) return;
  const panel = document.getElementById("report-config-panel");
  const btn = document.getElementById("btn-toggle-report-config");
  if (!panel) return;

  const isOpening = panel.style.display === "none";
  panel.style.display = isOpening ? "block" : "none";
  if (btn) btn.classList.toggle("active", isOpening);
  if (isOpening) await loadReportConfig();
}

async function loadReportConfig() {
  if (!currentUser || currentUser.email !== ADMIN_EMAIL) return;
  const msgEl = document.getElementById("rc-msg");
  const updatedEl = document.getElementById("rc-updated-at");
  if (msgEl) msgEl.innerText = "LOADING CONFIG...";

  const { data, error } = await sb.from("report_config").select("*").eq("id", 1).maybeSingle();
  if (error) {
    if (msgEl) msgEl.innerText = "LOAD ERROR : " + error.message;
    return;
  }
  if (data) {
    document.getElementById("rc-roadmap").value = data.roadmap_context || "";
    document.getElementById("rc-extra").value = data.extra_instructions || "";
    if (updatedEl && data.updated_at) {
      updatedEl.innerText = "LAST UPDATED : " + new Date(data.updated_at).toLocaleString("ko-KR");
    }
  }
  if (msgEl) msgEl.innerText = "";
}

async function saveReportConfig() {
  if (!currentUser || currentUser.email !== ADMIN_EMAIL) return;
  const roadmapContext = document.getElementById("rc-roadmap").value.trim();
  const extraInstructions = document.getElementById("rc-extra").value.trim();
  const msgEl = document.getElementById("rc-msg");
  const updatedEl = document.getElementById("rc-updated-at");

  if (msgEl) msgEl.innerText = "SAVING...";
  const nowIso = new Date().toISOString();

  const { error } = await sb.from("report_config").upsert({
    id: 1,
    roadmap_context: roadmapContext,
    extra_instructions: extraInstructions,
    updated_at: nowIso
  }, { onConflict: "id" });

  if (error) {
    if (msgEl) msgEl.innerText = "SAVE ERROR : " + error.message;
  } else {
    if (msgEl) msgEl.innerText = "SAVED. 다음 자동 리포트부터 즉시 반영됩니다.";
    if (updatedEl) updatedEl.innerText = "LAST UPDATED : " + new Date(nowIso).toLocaleString("ko-KR");
  }
}

// =========================================================
// ACCOUNT-LEVEL UNREAD TRACKING
// =========================================================
function getReadSet(profileColumn) {
  if (!currentUserProfile || !Array.isArray(currentUserProfile[profileColumn])) return new Set();
  return new Set(
    currentUserProfile[profileColumn]
      .map(k => String(k || "").slice(0, 10))
      .filter(k => /^\d{4}-\d{2}-\d{2}$/.test(k))
  );
}

async function refreshReadStateFromDB() {
  if (!currentUser) return;
  const { data, error } = await sb
    .from("user_profiles")
    .select("read_daily_reviews, read_work_logs")
    .eq("user_id", currentUser.id)
    .maybeSingle();

  if (error) return;
  if (data && currentUserProfile) {
    currentUserProfile.read_daily_reviews = Array.isArray(data.read_daily_reviews) ? data.read_daily_reviews : [];
    currentUserProfile.read_work_logs = Array.isArray(data.read_work_logs) ? data.read_work_logs : [];
  }
  refreshUnreadIndicators();
}

async function saveReadSet(profileColumn, setObj) {
  const arr = [...setObj].sort();
  if (currentUserProfile) currentUserProfile[profileColumn] = arr;
  if (!currentUser) return;

  const { data, error } = await sb
    .from("user_profiles")
    .update({ [profileColumn]: arr, updated_at: new Date().toISOString() })
    .eq("user_id", currentUser.id)
    .select("read_daily_reviews, read_work_logs")
    .single();

  if (error) {
    alert("읽음 상태 DB 동기화 실패 : " + error.message);
    return;
  }
  if (data && currentUserProfile) {
    currentUserProfile.read_daily_reviews = Array.isArray(data.read_daily_reviews) ? data.read_daily_reviews : [];
    currentUserProfile.read_work_logs = Array.isArray(data.read_work_logs) ? data.read_work_logs : [];
  }
}

function getDailyReviewKey(row) { return String(row.review_date || "").slice(0, 10); }
function getWorkLogKey(row) { return String(row.log_date || "").slice(0, 10); }

function resetReportViewState() {
  openDailyReviewIds.clear();
  openWorkLogIds.clear();
  ["subdot-dailyreview", "subdot-worklog", "nav-report-dot"].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = "none";
  });
}

function refreshUnreadIndicators() {
  const readDR = getReadSet("read_daily_reviews");
  const readWL = getReadSet("read_work_logs");
  const drList = cachedDailyReviews.length ? cachedDailyReviews : FALLBACK_DAILY_REVIEWS;
  const wlList = cachedWorkLogs.length ? cachedWorkLogs : FALLBACK_WORK_LOGS;

  const hasUnreadDR = drList.some(r => { const k = getDailyReviewKey(r); return k && !readDR.has(k); });
  const hasUnreadWL = wlList.some(w => { const k = getWorkLogKey(w); return k && !readWL.has(k); });

  const subDotDR = document.getElementById("subdot-dailyreview");
  const subDotWL = document.getElementById("subdot-worklog");
  const navReportDot = document.getElementById("nav-report-dot");
  if (subDotDR) subDotDR.style.display = hasUnreadDR ? "inline-block" : "none";
  if (subDotWL) subDotWL.style.display = hasUnreadWL ? "inline-block" : "none";
  if (navReportDot) navReportDot.style.display = (hasUnreadDR || hasUnreadWL) ? "inline-block" : "none";
}

async function preloadReportDataForUnreadBadges() {
  await refreshReadStateFromDB();
  const [drRes, wlRes] = await Promise.all([
    sb.from("daily_reviews").select("*").order("review_date", { ascending: false }),
    sb.from("work_logs").select("*").order("log_date", { ascending: false })
  ]);
  cachedDailyReviews = (drRes.error || !drRes.data || drRes.data.length === 0) ? FALLBACK_DAILY_REVIEWS : drRes.data;
  cachedWorkLogs = (wlRes.error || !wlRes.data || wlRes.data.length === 0) ? FALLBACK_WORK_LOGS : wlRes.data;
  refreshUnreadIndicators();
}

document.addEventListener("visibilitychange", async () => {
  if (!document.hidden && currentUser && currentUser.email === ADMIN_EMAIL) {
    await refreshReadStateFromDB();
    const reportSec = document.getElementById("sec-report");
    if (reportSec && reportSec.classList.contains("active")) {
      if (currentReportSubTab === "dailyreview") renderDailyReviews();
      if (currentReportSubTab === "worklog") renderWorkLogs();
    }
  }
});

// =========================================================
// DEFAULT FALLBACK DATA
// =========================================================
const FALLBACK_MORNING_BRIEFS = [
  {
    id: 1,
    brief_date: "2026-11-26",
    headline: "모닝 브리핑 — 시스템 현황 및 주요 뉴스",
    dev_strategy: "• 프로젝트 전략 및 로드맵 대기 중",
    news_weather: "[경기도 평택시 오늘의 날씨 예보]\n• 기온: 최저 5°C / 최고 15°C",
    exhibition_picks: "[주간 서울·수도권 추천 전시]\n• 매주 월요일 오전 7시 정기 갱신됩니다."
  }
];

const FALLBACK_DAILY_REVIEWS = [
  {
    id: 2,
    review_date: "2026-11-26",
    headline: "작업분 분석 리포트",
    achievements: "• 기록 대기 중",
    insights: "• 기록 대기 중",
    next_priorities: "1. 자동화 파이프라인 점검"
  }
];

const FALLBACK_WORK_LOGS = [
  {
    id: 2,
    log_date: "2026-11-26",
    title: "작업 일지 대기 중",
    status_type: "ACTIVE",
    tools: ["Gemini 4 Hydrogen", "Three.js", "Supabase"],
    completed_summary: "• 기록 대기 중",
    active_pipelines: "• 자동화 파이프라인 가동 중",
    problem_analysis: "• 기록 대기 중"
  }
];

// =========================================================
// SUB-PANEL 1: MORNING BRIEF (PROJECT + NEWS/WEATHER + EXHIBITION)
// =========================================================
function toggleMorningBriefComposer() {
  const box = document.getElementById("morningbrief-composer");
  const isHidden = box.style.display === "none";
  box.style.display = isHidden ? "block" : "none";
  if (isHidden && !document.getElementById("mb-date").value) {
    document.getElementById("mb-date").value = getTodayKST();
  }
}

async function saveMorningBrief() {
  if (!currentUser || currentUser.email !== ADMIN_EMAIL) return;
  const briefDate = document.getElementById("mb-date").value;
  const headline = document.getElementById("mb-headline").value.trim();
  const devStrategy = document.getElementById("mb-dev").value.trim();
  const newsWeather = document.getElementById("mb-news").value.trim();
  const exhibitionPicks = document.getElementById("mb-exhibition").value.trim();
  const msgEl = document.getElementById("mb-msg");

  if (!briefDate || !headline) {
    msgEl.innerText = "브리핑 기준일과 제목을 입력하세요.";
    return;
  }

  msgEl.innerText = "SAVING...";
  const { error } = await sb.from("morning_briefings").upsert({
    brief_date: briefDate,
    headline,
    dev_strategy: devStrategy,
    news_weather: newsWeather,
    exhibition_picks: exhibitionPicks,
    generated_model: "MANUAL"
  }, { onConflict: "brief_date" });

  if (error) {
    msgEl.innerText = "ERROR : " + error.message;
  } else {
    msgEl.innerText = "SAVED.";
    await loadMorningBriefs();
    const selectEl = document.getElementById("brief-date-select");
    if (selectEl) {
      selectEl.value = briefDate;
      selectMorningBrief(briefDate);
    }
  }
}

async function loadMorningBriefs() {
  if (!currentUser || currentUser.email !== ADMIN_EMAIL) return;
  await refreshReadStateFromDB();
  const { data, error } = await sb
    .from("morning_briefings")
    .select("*")
    .order("brief_date", { ascending: false });

  cachedMorningBriefs = (error || !data || data.length === 0) ? FALLBACK_MORNING_BRIEFS : data;

  const today = getTodayKST();
  const selectEl = document.getElementById("brief-date-select");
  selectEl.innerHTML = cachedMorningBriefs.map(b => {
    const todaySuffix = b.brief_date === today ? " · 오늘" : "";
    return `<option value="${escapeHtml(b.brief_date)}">${escapeHtml(b.brief_date)}${todaySuffix}</option>`;
  }).join("");

  selectMorningBrief(cachedMorningBriefs[0].brief_date);
}

function selectMorningBrief(dateStr) {
  const brief = cachedMorningBriefs.find(b => b.brief_date === dateStr) || cachedMorningBriefs[0];
  if (!brief) return;

  const isToday = brief.brief_date === getTodayKST();
  const modelTag = brief.generated_model
    ? `<span class="tool-chip" style="margin-left:8px; font-weight:400; vertical-align:middle;">MODEL : ${escapeHtml(brief.generated_model.toUpperCase())}</span>`
    : "";
  document.getElementById("brief-headline").innerHTML =
    `${isToday ? '<span class="today-tag" style="margin-right:8px;">오늘</span>' : ''}${escapeHtml(brief.headline || "")}${modelTag}`;

  document.getElementById("brief-sections-grid").innerHTML = `
    <div class="brief-card">
      <h3>01. PROJECT STRATEGY &amp; ARCHITECTURE</h3>
      <div class="brief-text">${formatReportText(brief.dev_strategy)}</div>
    </div>
    <div class="brief-card">
      <h3>02. MACRO NEWS &amp; PYEONGTAEK WEATHER</h3>
      <div class="brief-text">${formatReportText(brief.news_weather)}</div>
    </div>
    <div class="brief-card">
      <h3>03. WEEKLY EXHIBITION PICKS</h3>
      <div class="brief-text">${formatReportText(brief.exhibition_picks)}</div>
    </div>
  `;
}

// =========================================================
// SUB-PANEL 4: STOCK LIVE REPORT (04. STOCKS)
// =========================================================
async function loadStockReports() {
  if (!currentUser || currentUser.email !== ADMIN_EMAIL) return;
  const selectEl = document.getElementById("stock-report-select");
  const headEl = document.getElementById("stock-headline");
  const kpiEl = document.getElementById("portfolio-kpi-grid");
  const secEl = document.getElementById("stock-sections-grid");

  const { data, error } = await sb
    .from("stock_reports")
    .select("*")
    .order("report_date", { ascending: false })
    .order("updated_at", { ascending: false })
    .limit(40);

  if (error || !data || data.length === 0) {
    cachedStockReports = [];
    if (selectEl) selectEl.innerHTML = `<option value="">리포트 없음</option>`;
    if (headEl) headEl.innerHTML = "아직 발행된 주식 리포트가 없습니다.";
    if (kpiEl) kpiEl.innerHTML = "";
    const deltaPanelEl = document.getElementById("portfolio-delta-panel");
    if (deltaPanelEl) {
      deltaPanelEl.style.display = "none";
      deltaPanelEl.innerHTML = "";
    }
    if (secEl) {
      secEl.innerHTML = `
        <div class="brief-card">
          <h3>STOCK LIVE REPORT READY</h3>
          <div class="brief-text">
            <div class="rf-body">
              <div class="rf-line">GitHub Actions의 <strong>Stock Live Report</strong> 워크플로우를 실행하거나 cron-job.org 예약 시각(16:59 / 23:29 / 00:29 / 02:59 / 06:59)이 되면 키움 실시간 잔고 기반 첫 리포트가 자동 생성됩니다.</div>
            </div>
          </div>
        </div>
      `;
    }
    return;
  }

  cachedStockReports = data;
  const today = getTodayKST();
  if (selectEl) {
    selectEl.innerHTML = cachedStockReports.map(r => {
      const slotLabel = STOCK_SLOT_LABELS[r.session_slot] || r.session_slot;
      const todayTag = r.report_date === today ? " · 오늘" : "";
      return `<option value="${escapeHtml(r.report_key)}">${escapeHtml(r.report_date)} [${escapeHtml(slotLabel)}]${todayTag}</option>`;
    }).join("");
  }

  selectStockReport(cachedStockReports[0].report_key);
}

const STOCK_SLOT_PRIORITY = {
  CLOSE: 6,
  WEEKEND: 5,
  LATE: 4,
  MID: 3,
  OPEN: 2,
  KR_CLOSE: 1
};

function formatStockQty(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return "-";
  return Number.isInteger(num) ? String(num) : String(Number(num.toFixed(4)));
}

function formatSignedKrw(val) {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) return "-";
  const num = Math.round(Number(val));
  return `${num > 0 ? "+" : ""}${num.toLocaleString("ko-KR")}원`;
}

function formatSignedPp(val) {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) return "-";
  const num = Number(val);
  return `${num > 0 ? "+" : ""}${num.toFixed(2)}%p`;
}

function formatSignedQtyText(val) {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) return "-";
  const num = Number(val);
  if (Math.abs(num) < 1e-6) return "0주";
  return `${num > 0 ? "+" : "-"}${formatStockQty(Math.abs(num))}주`;
}

function normalizeHoldingMetrics(h, snap) {
  const safeH = h || {};
  const safeSnap = snap || {};

  const rawQty = safeH.quantity !== undefined && safeH.quantity !== null && safeH.quantity !== ""
    ? Number(safeH.quantity)
    : null;
  const quantity = rawQty !== null && Number.isFinite(rawQty) ? rawQty : null;

  const rawBuy = safeH.buy_krw !== undefined && safeH.buy_krw !== null ? Number(safeH.buy_krw) : null;
  let buyKrw = rawBuy !== null && Number.isFinite(rawBuy) ? Math.round(rawBuy) : null;

  const rawAvg = safeH.avg_price_krw !== undefined && safeH.avg_price_krw !== null ? Number(safeH.avg_price_krw) : null;
  let avgPriceKrw = rawAvg !== null && Number.isFinite(rawAvg) ? Math.round(rawAvg) : null;
  if (avgPriceKrw === null && buyKrw !== null && quantity !== null && quantity > 0) {
    avgPriceKrw = Math.round(buyKrw / quantity);
  }
  if (buyKrw === null && avgPriceKrw !== null && quantity !== null && quantity > 0) {
    buyKrw = Math.round(avgPriceKrw * quantity);
  }

  let evalKrw = null;
  let isLegacyApprox = false;
  if (safeH.eval_krw !== undefined && safeH.eval_krw !== null && Number.isFinite(Number(safeH.eval_krw))) {
    evalKrw = Math.round(Number(safeH.eval_krw));
  }

  let unitPriceKrw = null;
  if (safeH.unit_price_krw !== undefined && safeH.unit_price_krw !== null && Number.isFinite(Number(safeH.unit_price_krw))) {
    unitPriceKrw = Math.round(Number(safeH.unit_price_krw));
  } else if (safeH.close_price !== undefined && safeH.close_price !== null && Number.isFinite(Number(safeH.close_price))) {
    const closePrice = Number(safeH.close_price);
    const isUs = safeH.currency === "USD" || safeH.account_type === "US";
    const snapFx = safeSnap.usdkrw !== undefined && safeSnap.usdkrw !== null && Number.isFinite(Number(safeSnap.usdkrw))
      ? Number(safeSnap.usdkrw)
      : null;
    if (isUs) {
      if (snapFx && snapFx > 0) {
        unitPriceKrw = Math.round(closePrice * snapFx);
      } else if (evalKrw !== null && quantity !== null && quantity > 0) {
        unitPriceKrw = Math.round(evalKrw / quantity);
      }
    } else {
      unitPriceKrw = Math.round(closePrice);
    }
  } else if (evalKrw !== null && quantity !== null && quantity > 0) {
    unitPriceKrw = Math.round(evalKrw / quantity);
  }

  if (evalKrw === null) {
    if (unitPriceKrw !== null && quantity !== null && quantity > 0) {
      evalKrw = Math.round(unitPriceKrw * quantity);
    } else if (safeH.eval_man !== undefined && safeH.eval_man !== null && Number.isFinite(Number(safeH.eval_man))) {
      evalKrw = Math.round(Number(safeH.eval_man) * 10000);
      isLegacyApprox = true;
    }
  }

  if (unitPriceKrw === null && evalKrw !== null && quantity !== null && quantity > 0 && !isLegacyApprox) {
    unitPriceKrw = Math.round(evalKrw / quantity);
  }

  let pnlKrw = null;
  if (safeH.pnl_krw !== undefined && safeH.pnl_krw !== null && Number.isFinite(Number(safeH.pnl_krw))) {
    pnlKrw = Math.round(Number(safeH.pnl_krw));
  } else if (evalKrw !== null && buyKrw !== null) {
    pnlKrw = evalKrw - buyKrw;
  }

  let weightPct = null;
  if (safeH.weight_pct !== undefined && safeH.weight_pct !== null && Number.isFinite(Number(safeH.weight_pct))) {
    weightPct = Number(safeH.weight_pct);
  } else if (safeSnap.total_eval_krw && Number(safeSnap.total_eval_krw) > 0 && evalKrw !== null) {
    weightPct = Number(((evalKrw / Number(safeSnap.total_eval_krw)) * 100).toFixed(1));
  }

  return {
    quantity,
    unitPriceKrw,
    avgPriceKrw,
    buyKrw,
    evalKrw,
    pnlKrw,
    weightPct,
    isLegacyApprox
  };
}

function resolveStockDeltaContext(rep, allReports) {
  const snap = (rep && rep.portfolio_snapshot) || {};
  const holdings = Array.isArray(snap.holdings) ? snap.holdings : [];

  if (snap.prev_comparison && snap.prev_comparison.has_prev) {
    return {
      comp: snap.prev_comparison,
      holdings,
      snap
    };
  }

  // 기존 DB 스냅샷(prev_comparison 미포함)에서도 직전 거래일 리포트와 자동 비교
  const curDate = String((rep && rep.report_date) || "").slice(0, 10);
  const prevCandidates = (Array.isArray(allReports) ? allReports : []).filter(r => {
    const d = String((r && r.report_date) || "").slice(0, 10);
    return d && curDate && d < curDate && r.portfolio_snapshot && typeof r.portfolio_snapshot === "object";
  });

  if (prevCandidates.length === 0) {
    return { comp: { has_prev: false }, holdings, snap };
  }

  const latestPrevDate = prevCandidates.reduce(
    (acc, r) => (String(r.report_date).slice(0, 10) > acc ? String(r.report_date).slice(0, 10) : acc),
    ""
  );
  const sameDay = prevCandidates.filter(r => String(r.report_date).slice(0, 10) === latestPrevDate);
  sameDay.sort((a, b) => {
    const pa = STOCK_SLOT_PRIORITY[String(a.session_slot || "").toUpperCase()] || 0;
    const pb = STOCK_SLOT_PRIORITY[String(b.session_slot || "").toUpperCase()] || 0;
    if (pb !== pa) return pb - pa;
    return String(b.updated_at || "").localeCompare(String(a.updated_at || ""));
  });

  const prevRep = sameDay[0];
  const prevSnap = prevRep.portfolio_snapshot || {};
  const prevHoldings = Array.isArray(prevSnap.holdings) ? prevSnap.holdings : [];

  const curEval = Number(snap.total_eval_krw || 0);
  const curBuy = Number(snap.total_buy_krw || 0);
  const curPnl = snap.total_pnl_krw !== undefined ? Number(snap.total_pnl_krw) : (curEval - curBuy);
  const prevEval = Number(prevSnap.total_eval_krw || 0);
  const prevBuy = Number(prevSnap.total_buy_krw || 0);
  const prevPnl = prevSnap.total_pnl_krw !== undefined ? Number(prevSnap.total_pnl_krw) : (prevEval - prevBuy);

  const prevMap = new Map();
  prevHoldings.forEach((ph, idx) => {
    if (!ph) return;
    const keys = [ph.raw_ticker, ph.ticker].map(v => String(v || "").trim().toUpperCase()).filter(Boolean);
    keys.forEach(k => { if (!prevMap.has(k)) prevMap.set(k, { idx, ph }); });
  });

  const matchedIdx = new Set();
  const newHoldings = [];
  const qtyChangedHoldings = [];

  const enrichedHoldings = holdings.map(h => {
    const keys = [h.raw_ticker, h.ticker].map(v => String(v || "").trim().toUpperCase()).filter(Boolean);
    let hit = null;
    for (const k of keys) {
      if (prevMap.has(k)) { hit = prevMap.get(k); break; }
    }
    const hEval = h.eval_krw !== undefined ? Number(h.eval_krw) : (h.eval_man !== undefined ? Number(h.eval_man) * 10000 : null);
    const hPnl = h.pnl_krw !== undefined ? Number(h.pnl_krw) : null;
    const hRet = h.return_pct !== undefined ? Number(h.return_pct) : null;

    if (!hit) {
      newHoldings.push({ ticker: h.ticker, quantity: h.quantity, avg_price_krw: h.avg_price_krw, eval_krw: hEval });
      return {
        ...h,
        status: "NEW",
        qty_delta: h.quantity !== undefined ? Number(h.quantity) : null,
        avg_price_delta_krw: null,
        return_delta_pp: null,
        pnl_delta_krw: hPnl,
        eval_delta_krw: hEval
      };
    }

    matchedIdx.add(hit.idx);
    const ph = hit.ph;
    const prevQty = ph.quantity !== undefined && ph.quantity !== null ? Number(ph.quantity) : null;
    const curQty = h.quantity !== undefined && h.quantity !== null ? Number(h.quantity) : null;
    const qtyDelta = (prevQty !== null && curQty !== null) ? Number((curQty - prevQty).toFixed(4)) : null;

    const prevAvg = ph.avg_price_krw !== undefined && ph.avg_price_krw !== null ? Number(ph.avg_price_krw) : null;
    const curAvg = h.avg_price_krw !== undefined && h.avg_price_krw !== null ? Number(h.avg_price_krw) : null;
    const avgDelta = (prevAvg !== null && curAvg !== null) ? Math.round(curAvg - prevAvg) : null;

    const prevRet = ph.return_pct !== undefined && ph.return_pct !== null ? Number(ph.return_pct) : null;
    const retDelta = (prevRet !== null && hRet !== null) ? Number((hRet - prevRet).toFixed(2)) : null;

    const prevH_Eval = ph.eval_krw !== undefined ? Number(ph.eval_krw) : (ph.eval_man !== undefined ? Number(ph.eval_man) * 10000 : null);
    const evalDelta = (prevH_Eval !== null && hEval !== null) ? Math.round(hEval - prevH_Eval) : null;

    const prevH_Pnl = ph.pnl_krw !== undefined && ph.pnl_krw !== null ? Number(ph.pnl_krw) : null;
    const pnlDelta = (prevH_Pnl !== null && hPnl !== null) ? Math.round(hPnl - prevH_Pnl) : null;

    let status = "UNCHANGED";
    if (qtyDelta !== null && Math.abs(qtyDelta) > 1e-6) {
      status = qtyDelta > 0 ? "INCREASED" : "DECREASED";
      qtyChangedHoldings.push({
        ticker: h.ticker,
        status,
        prev_quantity: prevQty,
        quantity: curQty,
        qty_delta: qtyDelta,
        avg_price_krw: curAvg,
        avg_price_delta_krw: avgDelta
      });
    }

    return {
      ...h,
      status,
      prev_quantity: prevQty,
      qty_delta: qtyDelta,
      prev_avg_price_krw: prevAvg,
      avg_price_delta_krw: avgDelta,
      prev_return_pct: prevRet,
      return_delta_pp: retDelta,
      prev_pnl_krw: prevH_Pnl,
      pnl_delta_krw: pnlDelta,
      prev_eval_krw: prevH_Eval,
      eval_delta_krw: evalDelta
    };
  });

  const soldHoldings = [];
  prevHoldings.forEach((ph, idx) => {
    if (matchedIdx.has(idx) || !ph) return;
    soldHoldings.push({
      ticker: ph.ticker || ph.raw_ticker || "UNKNOWN",
      account_type: ph.account_type || "",
      status: "SOLD",
      prev_quantity: ph.quantity !== undefined ? Number(ph.quantity) : null,
      prev_avg_price_krw: ph.avg_price_krw !== undefined ? Number(ph.avg_price_krw) : null,
      prev_eval_krw: ph.eval_krw !== undefined ? Number(ph.eval_krw) : (ph.eval_man !== undefined ? Number(ph.eval_man) * 10000 : 0),
      prev_pnl_krw: ph.pnl_krw !== undefined ? Number(ph.pnl_krw) : null,
      prev_return_pct: ph.return_pct !== undefined ? Number(ph.return_pct) : null
    });
  });

  return {
    comp: {
      has_prev: true,
      prev_report_key: prevRep.report_key,
      prev_report_date: latestPrevDate,
      prev_session_slot: prevRep.session_slot,
      total_eval_delta_krw: Math.round(curEval - prevEval),
      total_buy_delta_krw: Math.round(curBuy - prevBuy),
      total_pnl_delta_krw: Math.round(curPnl - prevPnl),
      total_return_delta_pp: Number((Number(snap.total_return_pct || 0) - Number(prevSnap.total_return_pct || 0)).toFixed(2)),
      us_eval_delta_krw: Math.round(Number(snap.us_eval_krw || 0) - Number(prevSnap.us_eval_krw || 0)),
      us_return_delta_pp: Number((Number(snap.us_return_pct || 0) - Number(prevSnap.us_return_pct || 0)).toFixed(2)),
      kr_eval_delta_krw: Math.round(Number(snap.kr_eval_krw || 0) - Number(prevSnap.kr_eval_krw || 0)),
      kr_return_delta_pp: Number((Number(snap.kr_return_pct || 0) - Number(prevSnap.kr_return_pct || 0)).toFixed(2)),
      new_holdings: newHoldings,
      sold_holdings: soldHoldings,
      qty_changed_holdings: qtyChangedHoldings
    },
    holdings: enrichedHoldings,
    snap
  };
}

function renderDeltaStatusBadge(status) {
  switch (status) {
    case "NEW":
      return `<span class="delta-badge delta-badge-new">신규 편입</span>`;
    case "SOLD":
      return `<span class="delta-badge delta-badge-sold">전량 매도</span>`;
    case "INCREASED":
      return `<span class="delta-badge delta-badge-inc">추가 매수</span>`;
    case "DECREASED":
      return `<span class="delta-badge delta-badge-dec">부분 매도</span>`;
    default:
      return `<span class="delta-badge">유지</span>`;
  }
}

function renderPortfolioDeltaPanel(deltaCtx, maxAbsPct) {
  const panelEl = document.getElementById("portfolio-delta-panel");
  if (!panelEl) return;

  const comp = (deltaCtx && deltaCtx.comp) || {};
  const holdings = (deltaCtx && Array.isArray(deltaCtx.holdings)) ? deltaCtx.holdings : [];
  const snap = (deltaCtx && deltaCtx.snap) || {};
  if (!comp.has_prev && holdings.length === 0) {
    panelEl.style.display = "none";
    panelEl.innerHTML = "";
    return;
  }

  panelEl.style.display = "block";
  const prevSlotLabel = STOCK_SLOT_LABELS[comp.prev_session_slot] || comp.prev_session_slot || "";
  const baseText = comp.has_prev
    ? `BASE : ${escapeHtml(comp.prev_report_date || "")}${prevSlotLabel ? ` [${escapeHtml(prevSlotLabel)}]` : ""}`
    : "BASE : 비교 가능한 직전 거래일 스냅샷 없음";

  const newList = Array.isArray(comp.new_holdings) ? comp.new_holdings : [];
  const soldList = Array.isArray(comp.sold_holdings) ? comp.sold_holdings : [];
  const qtyList = Array.isArray(comp.qty_changed_holdings) ? comp.qty_changed_holdings : [];

  const stripItems = [];
  if (comp.has_prev) {
    newList.forEach(item => {
      const qStr = item.quantity !== undefined && item.quantity !== null ? ` +${formatStockQty(item.quantity)}주` : "";
      stripItems.push(`<span class="delta-activity-chip is-highlight">신규 편입 · ${escapeHtml(item.ticker || "")}${escapeHtml(qStr)}</span>`);
    });
    soldList.forEach(item => {
      const qStr = item.prev_quantity !== undefined && item.prev_quantity !== null ? ` (-${formatStockQty(item.prev_quantity)}주)` : "";
      stripItems.push(`<span class="delta-activity-chip is-muted">전량 매도 · ${escapeHtml(item.ticker || "")}${escapeHtml(qStr)}</span>`);
    });
    qtyList.forEach(item => {
      const act = item.status === "INCREASED" ? "추가 매수" : "부분 매도";
      stripItems.push(`<span class="delta-activity-chip">${act} · ${escapeHtml(item.ticker || "")} (${escapeHtml(formatSignedQtyText(item.qty_delta))})</span>`);
    });
    if (stripItems.length === 0) {
      stripItems.push(`<span class="delta-activity-chip is-muted">직전 거래일 대비 신규 매수 · 전량 매도 · 수량 변동 없음</span>`);
    }
  } else {
    stripItems.push(`<span class="delta-activity-chip is-muted">첫 스냅샷 기준 · 다음 거래일 리포트부터 전일 대비 변동이 자동 표시됩니다</span>`);
  }

  let holdingsEvalSum = 0;
  let holdingsBuySum = 0;
  let holdingsPnlSum = 0;
  let hasAnyEval = false;
  let hasAnyBuy = false;
  let hasAnyPnl = false;
  let hasAnyLegacyApprox = false;

  const rowsHtml = [];
  const mobileCardsHtml = [];
  holdings.forEach(h => {
    const m = normalizeHoldingMetrics(h, snap);
    const acctTag = h.account_type === "US" ? "US" : (h.account_type === "KR_ISA" ? "ISA" : "");
    const statusBadgeInline = (h.status && h.status !== "UNCHANGED") ? renderDeltaStatusBadge(h.status) : "";
    const barPct = m.weightPct !== null ? Math.min(100, Math.max(0, m.weightPct)) : 0;
    const weightSub = m.weightPct !== null
      ? `<div class="delta-weight-row"><span class="delta-weight-txt">비중 ${m.weightPct.toFixed(1)}%</span><span class="delta-weight-bar"><span class="delta-weight-fill" style="width:${barPct.toFixed(1)}%"></span></span></div>`
      : "";

    const qtyDeltaSub = (h.qty_delta !== null && h.qty_delta !== undefined && Math.abs(h.qty_delta) > 1e-6)
      ? `<div class="delta-sub ${getKrChangeClass(h.qty_delta)}">${escapeHtml(formatSignedQtyText(h.qty_delta))}</div>`
      : "";
    const qtyCell = m.quantity !== null
      ? `<span class="delta-v">${formatStockQty(m.quantity)}주</span>${qtyDeltaSub}`
      : `<span class="rf-flat">-</span>`;

    const isUs = h.currency === "USD" || h.account_type === "US";
    const usdNote = isUs && h.close_price !== undefined && h.close_price !== null && Number.isFinite(Number(h.close_price))
      ? ` ($${Number(h.close_price).toFixed(2)})`
      : "";
    let unitAvgCell = `<span class="rf-flat">-</span>`;
    let mobileUnitVal = `<span class="rf-flat">-</span>`;
    let mobileAvgVal = `<span class="rf-flat">-</span>`;
    if (m.unitPriceKrw !== null || m.avgPriceKrw !== null) {
      const unitLine = m.unitPriceKrw !== null
        ? `<span class="delta-k">현재</span> <span class="delta-v">${m.unitPriceKrw.toLocaleString("ko-KR")}원</span><span class="delta-unit-meta">${escapeHtml(usdNote)}</span>`
        : `<span class="rf-flat">-</span>`;
      const avgDeltaTxt = (h.avg_price_delta_krw !== null && h.avg_price_delta_krw !== undefined && h.avg_price_delta_krw !== 0)
        ? ` (${formatSignedKrw(h.avg_price_delta_krw)})`
        : "";
      const avgLine = m.avgPriceKrw !== null
        ? `<div class="delta-sub"><span class="delta-k">평단</span> <span class="delta-v">${m.avgPriceKrw.toLocaleString("ko-KR")}원</span><span class="delta-unit-meta">${escapeHtml(avgDeltaTxt)}</span></div>`
        : "";
      unitAvgCell = `${unitLine}${avgLine}`;
      mobileUnitVal = m.unitPriceKrw !== null
        ? `<span class="delta-v">${m.unitPriceKrw.toLocaleString("ko-KR")}원</span><span class="delta-unit-meta">${escapeHtml(usdNote)}</span>`
        : `<span class="rf-flat">-</span>`;
      mobileAvgVal = m.avgPriceKrw !== null
        ? `<span class="delta-v">${m.avgPriceKrw.toLocaleString("ko-KR")}원</span><span class="delta-unit-meta">${escapeHtml(avgDeltaTxt)}</span>`
        : `<span class="rf-flat">-</span>`;
    }

    const evalDelta = h.eval_delta_krw !== undefined && h.eval_delta_krw !== null && Number.isFinite(Number(h.eval_delta_krw))
      ? Math.round(Number(h.eval_delta_krw))
      : null;
    if (m.evalKrw !== null) {
      holdingsEvalSum += m.evalKrw;
      hasAnyEval = true;
    }
    if (m.buyKrw !== null) {
      holdingsBuySum += m.buyKrw;
      hasAnyBuy = true;
    }
    if (m.pnlKrw !== null) {
      holdingsPnlSum += m.pnlKrw;
      hasAnyPnl = true;
    }
    if (m.isLegacyApprox) {
      hasAnyLegacyApprox = true;
    }

    let evalCell = `<span class="rf-flat">-</span>`;
    if (m.evalKrw !== null) {
      const prefix = m.isLegacyApprox ? "약 " : "";
      const subParts = [];
      if (evalDelta !== null) {
        subParts.push(`<div class="delta-sub"><span class="delta-k">전일비</span> <span class="${getKrChangeClass(evalDelta)}">${escapeHtml(formatSignedKrw(evalDelta))}</span></div>`);
      } else if (m.isLegacyApprox) {
        subParts.push(`<div class="delta-sub delta-unit-meta">만원 단위 스냅샷</div>`);
      } else if (m.buyKrw !== null) {
        subParts.push(`<div class="delta-sub"><span class="delta-k">매입</span> <span class="delta-unit-meta">${m.buyKrw.toLocaleString("ko-KR")}원</span></div>`);
      }
      evalCell = `<span class="delta-eval-primary">${prefix}${m.evalKrw.toLocaleString("ko-KR")}원</span>${subParts.join("")}`;
    }

    const pnlDelta = h.pnl_delta_krw !== undefined && h.pnl_delta_krw !== null && Number.isFinite(Number(h.pnl_delta_krw))
      ? Math.round(Number(h.pnl_delta_krw))
      : null;
    let pnlCell = `<span class="rf-flat">-</span>`;
    if (m.pnlKrw !== null) {
      const pnlSub = pnlDelta !== null
        ? `<div class="delta-sub"><span class="delta-k">전일비</span> <span class="${getKrChangeClass(pnlDelta)}">${escapeHtml(formatSignedKrw(pnlDelta))}</span></div>`
        : (m.buyKrw !== null ? `<div class="delta-sub"><span class="delta-k">매입</span> <span class="delta-unit-meta">${m.buyKrw.toLocaleString("ko-KR")}원</span></div>` : "");
      pnlCell = `<span class="${getKrChangeClass(m.pnlKrw)}">${escapeHtml(formatSignedKrw(m.pnlKrw))}</span>${pnlSub}`;
    } else if (evalDelta !== null) {
      pnlCell = `<span class="${getKrChangeClass(evalDelta)}">평가 ${escapeHtml(formatSignedKrw(evalDelta))}</span>`;
    }

    const retVal = Number(h.return_pct || 0);
    const retColor = getRelativePctTextColor(retVal, maxAbsPct);
    const retDelta = h.return_delta_pp !== undefined && h.return_delta_pp !== null ? Number(h.return_delta_pp) : null;
    const retDeltaColor = retDelta !== null ? getRelativePctTextColor(retDelta, maxAbsPct) : "";
    const retCell = `<span class="${getKrChangeClass(retVal)}" style="color:${retColor};">${retVal > 0 ? "+" : ""}${retVal.toFixed(2)}%</span>` +
      (retDelta !== null
        ? `<div class="delta-sub ${getKrChangeClass(retDelta)}" style="color:${retDeltaColor};">${escapeHtml(formatSignedPp(retDelta))}</div>`
        : "");

    rowsHtml.push(`
      <tr>
        <td>
          <div class="delta-ticker-cell">
            <span class="delta-ticker-name">${escapeHtml(h.ticker || "")}</span>
            ${acctTag ? `<span class="delta-acct-tag">${acctTag}</span>` : ""}
            ${statusBadgeInline}
          </div>
          ${weightSub}
        </td>
        <td class="delta-num-cell">${qtyCell}</td>
        <td class="delta-num-cell">${unitAvgCell}</td>
        <td class="delta-num-cell">${evalCell}</td>
        <td class="delta-num-cell">${pnlCell}</td>
        <td class="delta-num-cell">${retCell}</td>
      </tr>
    `);

    const mobilePnlRet = m.pnlKrw !== null
      ? `<span class="${getKrChangeClass(m.pnlKrw)}">${escapeHtml(formatSignedKrw(m.pnlKrw))}</span> <span style="color:${retColor};">(${retVal > 0 ? "+" : ""}${retVal.toFixed(2)}%)</span>`
      : `<span style="color:${retColor};">${retVal > 0 ? "+" : ""}${retVal.toFixed(2)}%</span>`;
    const mobileBuySub = m.buyKrw !== null
      ? `<div class="delta-sub"><span class="delta-k">총 매입</span> <span class="delta-unit-meta">${m.buyKrw.toLocaleString("ko-KR")}원</span></div>`
      : (retDelta !== null ? `<div class="delta-sub" style="color:${retDeltaColor};">수익률 ${escapeHtml(formatSignedPp(retDelta))}</div>` : "");

    mobileCardsHtml.push(`
      <div class="delta-m-card">
        <div class="delta-m-head">
          <div class="delta-m-title-col">
            <div class="delta-ticker-cell">
              <span class="delta-ticker-name">${escapeHtml(h.ticker || "")}</span>
              ${acctTag ? `<span class="delta-acct-tag">${acctTag}</span>` : ""}
              ${statusBadgeInline}
            </div>
            ${weightSub}
          </div>
          <div class="delta-m-eval-col">
            ${evalCell}
          </div>
        </div>
        <div class="delta-m-grid">
          <div class="delta-m-kv">
            <span class="delta-m-k">보유수량</span>
            <div class="delta-m-v">${qtyCell}</div>
          </div>
          <div class="delta-m-kv">
            <span class="delta-m-k">1주당 현재가</span>
            <div class="delta-m-v">${mobileUnitVal}</div>
          </div>
          <div class="delta-m-kv">
            <span class="delta-m-k">1주당 평단가</span>
            <div class="delta-m-v">${mobileAvgVal}</div>
          </div>
          <div class="delta-m-kv">
            <span class="delta-m-k">평가손익 · 수익률</span>
            <div class="delta-m-v">${mobilePnlRet}${mobileBuySub}</div>
          </div>
        </div>
      </div>
    `);
  });

  soldList.forEach(s => {
    const prevQtyStr = s.prev_quantity !== null && s.prev_quantity !== undefined ? `0주 <div class="delta-sub rf-down">-${formatStockQty(s.prev_quantity)}주</div>` : `<span class="rf-flat">0주</span>`;
    const prevAvgStr = s.prev_avg_price_krw ? `<span class="rf-flat">직전 평단 ${Number(s.prev_avg_price_krw).toLocaleString("ko-KR")}원</span>` : `<span class="rf-flat">-</span>`;
    const prevEvalStr = s.prev_eval_krw ? `0원 <div class="delta-sub delta-unit-meta">직전 ${Number(s.prev_eval_krw).toLocaleString("ko-KR")}원</div>` : `<span class="rf-flat">0원</span>`;
    const prevPnlStr = s.prev_pnl_krw !== null && s.prev_pnl_krw !== undefined ? `<span class="rf-flat">직전 ${escapeHtml(formatSignedKrw(s.prev_pnl_krw))}</span>` : `<span class="rf-flat">-</span>`;
    const prevRetStr = s.prev_return_pct !== null && s.prev_return_pct !== undefined ? `<span class="rf-flat">직전 ${Number(s.prev_return_pct) > 0 ? "+" : ""}${Number(s.prev_return_pct).toFixed(2)}%</span>` : `<span class="rf-flat">-</span>`;
    rowsHtml.push(`
      <tr class="is-sold-row">
        <td>
          <div class="delta-ticker-cell">
            <span class="delta-ticker-name">${escapeHtml(s.ticker || "")}</span>
            ${s.account_type ? `<span class="delta-acct-tag">${s.account_type === "US" ? "US" : "ISA"}</span>` : ""}
            ${renderDeltaStatusBadge("SOLD")}
          </div>
        </td>
        <td class="delta-num-cell">${prevQtyStr}</td>
        <td class="delta-num-cell">${prevAvgStr}</td>
        <td class="delta-num-cell">${prevEvalStr}</td>
        <td class="delta-num-cell">${prevPnlStr}</td>
        <td class="delta-num-cell">${prevRetStr}</td>
      </tr>
    `);
    mobileCardsHtml.push(`
      <div class="delta-m-card is-sold-card">
        <div class="delta-m-head">
          <div class="delta-m-title-col">
            <div class="delta-ticker-cell">
              <span class="delta-ticker-name">${escapeHtml(s.ticker || "")}</span>
              ${s.account_type ? `<span class="delta-acct-tag">${s.account_type === "US" ? "US" : "ISA"}</span>` : ""}
              ${renderDeltaStatusBadge("SOLD")}
            </div>
          </div>
          <div class="delta-m-eval-col">${prevEvalStr}</div>
        </div>
        <div class="delta-m-grid">
          <div class="delta-m-kv"><span class="delta-m-k">변동 수량</span><div class="delta-m-v">${prevQtyStr}</div></div>
          <div class="delta-m-kv"><span class="delta-m-k">직전 평단 · 손익</span><div class="delta-m-v">${prevAvgStr} · ${prevPnlStr}</div></div>
        </div>
      </div>
    `);
  });

  const snapTotalEval = snap.total_eval_krw !== undefined && snap.total_eval_krw !== null ? Math.round(Number(snap.total_eval_krw)) : null;
  const snapTotalBuy = snap.total_buy_krw !== undefined && snap.total_buy_krw !== null ? Math.round(Number(snap.total_buy_krw)) : null;
  const snapTotalPnl = snap.total_pnl_krw !== undefined && snap.total_pnl_krw !== null
    ? Math.round(Number(snap.total_pnl_krw))
    : (snapTotalEval !== null && snapTotalBuy !== null ? snapTotalEval - snapTotalBuy : null);
  const totalRet = snap.total_return_pct !== undefined && snap.total_return_pct !== null ? Number(snap.total_return_pct) : null;

  const footEvalVal = hasAnyLegacyApprox && snapTotalEval !== null
    ? snapTotalEval
    : (hasAnyEval ? holdingsEvalSum : snapTotalEval);
  const footEvalSub = hasAnyLegacyApprox && hasAnyEval && snapTotalEval !== null && holdingsEvalSum !== snapTotalEval
    ? `<div class="delta-sub delta-unit-meta">종목 만원합계 ${holdingsEvalSum.toLocaleString("ko-KR")}원</div>`
    : (snapTotalBuy !== null ? `<div class="delta-sub"><span class="delta-k">총 매입</span> <span class="delta-unit-meta">${(hasAnyBuy ? holdingsBuySum : snapTotalBuy).toLocaleString("ko-KR")}원</span></div>` : "");
  const footEvalCell = footEvalVal !== null
    ? `<span class="delta-eval-primary">${footEvalVal.toLocaleString("ko-KR")}원</span>${footEvalSub}`
    : `<span class="rf-flat">-</span>`;

  const footPnlVal = hasAnyPnl ? holdingsPnlSum : snapTotalPnl;
  const footPnlCell = footPnlVal !== null
    ? `<span class="${getKrChangeClass(footPnlVal)}">${escapeHtml(formatSignedKrw(footPnlVal))}</span>`
    : `<span class="rf-flat">-</span>`;
  const footRetCell = totalRet !== null
    ? `<span class="${getKrChangeClass(totalRet)}">${totalRet > 0 ? "+" : ""}${totalRet.toFixed(2)}%</span>`
    : `<span class="rf-flat">-</span>`;

  const footerHtml = holdings.length > 0
    ? `
      <tfoot>
        <tr class="stock-delta-total-row">
          <td colspan="3">합계 (${holdings.length}종목 · 총 평가금액 기준)</td>
          <td class="delta-num-cell">${footEvalCell}</td>
          <td class="delta-num-cell">${footPnlCell}</td>
          <td class="delta-num-cell">${footRetCell}</td>
        </tr>
      </tfoot>
    `
    : "";

  const mobileTotalHtml = holdings.length > 0
    ? `
      <div class="delta-m-total">
        <div class="delta-m-head">
          <div class="delta-m-title-col">
            <span class="delta-ticker-name">합계 (${holdings.length}종목)</span>
            <div class="delta-sub delta-unit-meta">총 평가금액 기준</div>
          </div>
          <div class="delta-m-eval-col">${footEvalCell}</div>
        </div>
        <div class="delta-m-total-foot">
          <span>총 손익 ${footPnlCell}</span>
          <span>총 수익률 ${footRetCell}</span>
        </div>
      </div>
    `
    : "";

  panelEl.innerHTML = `
    <div class="stock-delta-head">
      <h3>PORTFOLIO HOLDINGS &amp; SNAPSHOT DELTA (보유 종목별 총 평가금액 · 전일비)</h3>
      <span class="stock-delta-base">${baseText}</span>
    </div>
    <div class="stock-delta-strip">${stripItems.join("")}</div>
    <div class="stock-delta-table-wrap">
      <table class="stock-delta-table">
        <thead>
          <tr>
            <th>종목</th>
            <th class="delta-num-cell">보유수량</th>
            <th class="delta-num-cell">1주당 현재가 / 평단</th>
            <th class="delta-num-cell">총 평가금액</th>
            <th class="delta-num-cell">평가손익</th>
            <th class="delta-num-cell">수익률</th>
          </tr>
        </thead>
        <tbody>${rowsHtml.join("")}</tbody>
        ${footerHtml}
      </table>
    </div>
    <div class="stock-delta-mobile-list">
      ${mobileCardsHtml.join("")}
      ${mobileTotalHtml}
    </div>
  `;
}

function renderDailyPicksCard(snap) {
  const picks = (snap && snap.daily_picks && typeof snap.daily_picks === "object") ? snap.daily_picks : null;
  const catalyst = picks && picks.daily_catalyst ? String(picks.daily_catalyst).trim() : "";
  const stocks = picks && Array.isArray(picks.recommended_stocks) ? picks.recommended_stocks.slice(0, 3) : [];
  const etfs = picks && Array.isArray(picks.recommended_etfs) ? picks.recommended_etfs.slice(0, 3) : [];

  if (!catalyst && stocks.length === 0 && etfs.length === 0) {
    return `
      <div class="brief-card">
        <h3>03. DAILY ANOMALY &amp; WATCHLIST PICKS (당일 특이점 · 추천 단일주 3 · ETF 3)</h3>
        <div class="picks-empty">이 리포트 시점에는 당일 특이점 기반 추천 종목 스냅샷이 저장되지 않았습니다. 다음 자동 주식 리포트부터 장세 특이점과 단일주 3종·ETF 3종이 함께 생성됩니다.</div>
      </div>
    `;
  }

  const renderPickItem = (item, tagField) => {
    const ticker = escapeHtml(item.ticker || "-");
    const name = escapeHtml(item.name || "");
    const market = escapeHtml(item.market || "");
    const tag = escapeHtml(item[tagField] || "");
    const reason = escapeHtml(item.reason || "");
    return `
      <div class="pick-item">
        <div class="pick-item-head">
          <div class="pick-title-wrap">
            <span class="pick-ticker">${ticker}</span>
            ${name ? `<span class="pick-name">${name}</span>` : ""}
          </div>
          <div class="pick-badges">
            ${market ? `<span class="delta-acct-tag">${market}</span>` : ""}
            ${tag ? `<span class="pick-tag">${tag}</span>` : ""}
          </div>
        </div>
        ${reason ? `<p class="pick-reason">${reason}</p>` : ""}
      </div>
    `;
  };

  const stockItemsHtml = stocks.length > 0
    ? stocks.map(s => renderPickItem(s, "catalyst")).join("")
    : `<div class="picks-empty">추천 단일주 없음</div>`;
  const etfItemsHtml = etfs.length > 0
    ? etfs.map(e => renderPickItem(e, "category")).join("")
    : `<div class="picks-empty">추천 ETF 없음</div>`;

  return `
    <div class="brief-card">
      <h3>03. DAILY ANOMALY &amp; WATCHLIST PICKS (당일 특이점 · 추천 단일주 3 · ETF 3)</h3>
      ${catalyst ? `<div class="picks-catalyst"><span class="picks-catalyst-k">TODAY&apos;S ANOMALY //</span> ${escapeHtml(catalyst)}</div>` : ""}
      <div class="picks-grid">
        <div class="picks-col">
          <div class="picks-col-title">SINGLE STOCKS (${stocks.length})</div>
          <div class="picks-list">${stockItemsHtml}</div>
        </div>
        <div class="picks-col">
          <div class="picks-col-title">ETFs (${etfs.length})</div>
          <div class="picks-list">${etfItemsHtml}</div>
        </div>
      </div>
      <div class="picks-footnote">※ 당일 장세·특이점 기반 AI 스크리닝 참고 목록이며, 매수 전 공시·차트·단일 종목 비중(40% 이하)을 재확인하세요.</div>
    </div>
  `;
}

function selectStockReport(reportKey) {
  const rep = cachedStockReports.find(r => r.report_key === reportKey) || cachedStockReports[0];
  if (!rep) return;

  const isToday = rep.report_date === getTodayKST();
  const slotLabel = STOCK_SLOT_LABELS[rep.session_slot] || rep.session_slot;
  const syncTag = rep.kiwoom_synced
    ? `<span class="tool-chip" style="margin-left:8px; border-color:#ffffff; color:#ffffff;">KIWOOM LIVE</span>`
    : `<span class="tool-chip" style="margin-left:8px;">KIWOOM CACHED</span>`;
  const modelTag = rep.generated_model
    ? `<span class="tool-chip" style="margin-left:6px; font-weight:400;">${escapeHtml(rep.generated_model.toUpperCase())}</span>`
    : "";

  document.getElementById("stock-headline").innerHTML =
    `${isToday ? '<span class="today-tag" style="margin-right:8px;">오늘</span>' : ''}<span class="tool-chip" style="margin-right:8px;">${escapeHtml(slotLabel)}</span>${escapeHtml(rep.headline || "")}${syncTag}${modelTag}`;

  const updatedEl = document.getElementById("stock-updated-meta");
  if (updatedEl && rep.updated_at) {
    updatedEl.innerText = `UPDATED : ${new Date(rep.updated_at).toLocaleString("ko-KR")}`;
  }

  const snap = rep.portfolio_snapshot || {};
  const maxAbsPct = computePortfolioMaxAbsPct(snap);
  const deltaCtx = resolveStockDeltaContext(rep, cachedStockReports);
  const comp = deltaCtx.comp || {};

  const pnlKrw = (snap.total_eval_krw || 0) - (snap.total_buy_krw || 0);
  const totalRet = Number(snap.total_return_pct || 0);
  const usRet = Number(snap.us_return_pct || 0);
  const krRet = Number(snap.kr_return_pct || 0);

  const totalRetColor = getRelativePctTextColor(totalRet, maxAbsPct);
  const usRetColor = getRelativePctTextColor(usRet, maxAbsPct);
  const krRetColor = getRelativePctTextColor(krRet, maxAbsPct);

  const evalDeltaHtml = comp.has_prev && comp.total_eval_delta_krw !== null && comp.total_eval_delta_krw !== undefined
    ? `<div class="kpi-delta">전일비 <span class="${getKrChangeClass(comp.total_eval_delta_krw)}">${escapeHtml(formatSignedKrw(comp.total_eval_delta_krw))}</span></div>`
    : "";
  const pnlDeltaHtml = comp.has_prev && comp.total_pnl_delta_krw !== null && comp.total_pnl_delta_krw !== undefined
    ? `<div class="kpi-delta">전일비 <span class="${getKrChangeClass(comp.total_pnl_delta_krw)}">${escapeHtml(formatSignedKrw(comp.total_pnl_delta_krw))}</span> (<span class="${getKrChangeClass(comp.total_return_delta_pp)}">${escapeHtml(formatSignedPp(comp.total_return_delta_pp))}</span>)</div>`
    : "";
  const usDeltaHtml = comp.has_prev && comp.us_return_delta_pp !== null && comp.us_return_delta_pp !== undefined
    ? `<div class="kpi-delta">전일비 <span class="${getKrChangeClass(comp.us_return_delta_pp)}">${escapeHtml(formatSignedPp(comp.us_return_delta_pp))}</span></div>`
    : "";
  const krDeltaHtml = comp.has_prev && comp.kr_return_delta_pp !== null && comp.kr_return_delta_pp !== undefined
    ? `<div class="kpi-delta">전일비 <span class="${getKrChangeClass(comp.kr_return_delta_pp)}">${escapeHtml(formatSignedPp(comp.kr_return_delta_pp))}</span></div>`
    : "";

  document.getElementById("portfolio-kpi-grid").innerHTML = `
    <div class="kpi-card">
      <div class="kpi-label">TOTAL EVALUATION (총 평가금액)</div>
      <div class="kpi-val">${Number(snap.total_eval_krw || 0).toLocaleString("ko-KR")}원</div>
      <div class="kpi-sub">매입 ${Number(snap.total_buy_krw || 0).toLocaleString("ko-KR")}원</div>
      ${evalDeltaHtml}
    </div>
    <div class="kpi-card">
      <div class="kpi-label">TOTAL P&amp;L (총 평가손익)</div>
      <div class="kpi-val ${getKrChangeClass(pnlKrw)}" style="color:${totalRetColor};">${pnlKrw > 0 ? "+" : ""}${pnlKrw.toLocaleString("ko-KR")}원</div>
      <div class="kpi-sub">수익률 <span class="${getKrChangeClass(totalRet)}" style="color:${totalRetColor};">${totalRet > 0 ? "+" : ""}${totalRet.toFixed(2)}%</span></div>
      ${pnlDeltaHtml}
    </div>
    <div class="kpi-card">
      <div class="kpi-label">US ACCOUNT (해외 위탁종합)</div>
      <div class="kpi-val">${Number(snap.us_eval_krw || 0).toLocaleString("ko-KR")}원</div>
      <div class="kpi-sub">수익률 <span class="${getKrChangeClass(usRet)}" style="color:${usRetColor};">${usRet > 0 ? "+" : ""}${usRet.toFixed(2)}%</span></div>
      ${usDeltaHtml}
    </div>
    <div class="kpi-card">
      <div class="kpi-label">KR ISA ACCOUNT (중개형 ISA)</div>
      <div class="kpi-val">${Number(snap.kr_eval_krw || 0).toLocaleString("ko-KR")}원</div>
      <div class="kpi-sub">수익률 <span class="${getKrChangeClass(krRet)}" style="color:${krRetColor};">${krRet > 0 ? "+" : ""}${krRet.toFixed(2)}%</span></div>
      ${krDeltaHtml}
    </div>
  `;

  renderPortfolioDeltaPanel(deltaCtx, maxAbsPct);
  renderPortfolioCharts(snap, maxAbsPct);

  document.getElementById("stock-sections-grid").innerHTML = `
    <div class="brief-card">
      <h3>01. SESSION STRATEGY &amp; ACTION PLAN (${escapeHtml(slotLabel)})</h3>
      <div class="brief-text">${formatReportText(rep.strategy_action, maxAbsPct)}</div>
    </div>
    <div class="brief-card">
      <h3>02. MARKET &amp; PORTFOLIO DEEP DIVE</h3>
      <div class="brief-text">${formatReportText(rep.market_summary, maxAbsPct)}</div>
    </div>
    ${renderDailyPicksCard(snap)}
  `;
}

function setTrajectoryZoomMode(mode) {
  trajectoryZoomMode = mode === "eval" ? "eval" : "all";
  if (lastRenderedPortfolioSnap) {
    renderPortfolioCharts(lastRenderedPortfolioSnap, lastRenderedMaxAbsPct);
  }
}

function renderPortfolioCharts(snap, maxAbsPct = null) {
  Object.values(chartInstances).forEach(ch => ch && ch.destroy());
  chartInstances = {};

  lastRenderedPortfolioSnap = snap;
  lastRenderedMaxAbsPct = maxAbsPct;

  const btnAll = document.getElementById("btn-traj-all");
  const btnEval = document.getElementById("btn-traj-eval");
  if (btnAll) btnAll.classList.toggle("active", trajectoryZoomMode === "all");
  if (btnEval) btnEval.classList.toggle("active", trajectoryZoomMode === "eval");

  const history = snap.history || [];
  const holdings = snap.holdings || [];
  const scaleMax = (maxAbsPct && maxAbsPct > 0) ? maxAbsPct : computePortfolioMaxAbsPct(snap);

  const commonGrid = { color: "#1d1d1f" };
  const commonTicks = { color: "#9ca3af", font: { size: 11 } };
  const monochromePalette = [
    "#f4f4f5", "#d4d4d8", "#a1a1aa", "#71717a",
    "#52525b", "#3f3f46", "#2c2c30", "#1f1f23"
  ];

  const buySeries = history.map(h => Number(h.buy));
  const evalSeries = history.map(h => Number(h.eval));
  const evalOnlyMode = trajectoryZoomMode === "eval";
  const activeVals = (evalOnlyMode ? evalSeries : buySeries.concat(evalSeries)).filter(v => Number.isFinite(v));

  let yMin;
  let yMax;
  if (activeVals.length > 0) {
    const rawMin = Math.min(...activeVals);
    const rawMax = Math.max(...activeVals);
    if (evalOnlyMode) {
      const span = Math.max(rawMax - rawMin, 20);
      const pad = Math.max(Math.round(span * 0.14), 6);
      yMin = Math.floor((rawMin - pad) / 5) * 5;
      yMax = Math.ceil((rawMax + pad) / 5) * 5;
    } else {
      const span = Math.max(rawMax - rawMin, 40);
      const pad = Math.max(Math.round(span * 0.08), 10);
      yMin = Math.floor((rawMin - pad) / 10) * 10;
      yMax = Math.ceil((rawMax + pad) / 10) * 10;
    }
  }

  const evalFillGradient = (ctx) => {
    const chart = ctx.chart;
    const { ctx: c, chartArea } = chart;
    if (!chartArea) return "rgba(255, 255, 255, 0.12)";
    const g = c.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
    g.addColorStop(0, "rgba(255, 255, 255, 0.22)");
    g.addColorStop(1, "rgba(255, 255, 255, 0.01)");
    return g;
  };

  const trajDatasets = [];
  if (!evalOnlyMode) {
    trajDatasets.push({
      label: "총 매입원금 (만원)",
      data: buySeries,
      borderColor: "#7a7a82",
      borderDash: [5, 5],
      borderWidth: 1.8,
      pointRadius: 3,
      pointHoverRadius: 5,
      pointBackgroundColor: "#7a7a82",
      tension: 0.22
    });
  }
  trajDatasets.push({
    label: "총 평가금액 (만원)",
    data: evalSeries,
    borderColor: "#ffffff",
    backgroundColor: evalFillGradient,
    borderWidth: 2.6,
    pointRadius: 4,
    pointHoverRadius: 6,
    pointBackgroundColor: "#ffffff",
    pointBorderColor: "#000000",
    pointBorderWidth: 1,
    fill: true,
    tension: 0.25
  });

  chartInstances.trajectory = new Chart(document.getElementById("chart-trajectory"), {
    type: "line",
    data: {
      labels: history.map(h => h.date),
      datasets: trajDatasets
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { labels: { color: "#c4c4cc", font: { size: 11 } } },
        tooltip: {
          callbacks: {
            label(ctx) {
              const val = Number(ctx.parsed.y);
              if (!Number.isFinite(val)) return "";
              return `${ctx.dataset.label}: ${Math.round(val).toLocaleString("ko-KR")}만원`;
            },
            afterBody(items) {
              if (!items || items.length === 0) return "";
              const idx = items[0].dataIndex;
              const row = history[idx];
              if (!row || row.buy === undefined || row.eval === undefined) return "";
              const diff = Math.round(Number(row.eval) - Number(row.buy));
              if (!Number.isFinite(diff)) return "";
              return `평가손익: ${diff > 0 ? "+" : ""}${diff.toLocaleString("ko-KR")}만원`;
            }
          }
        }
      },
      scales: {
        x: { grid: commonGrid, ticks: commonTicks },
        y: {
          beginAtZero: false,
          min: yMin,
          max: yMax,
          grid: commonGrid,
          ticks: {
            color: "#9ca3af",
            font: { size: 11 },
            maxTicksLimit: 8,
            callback: v => `${Number(v).toLocaleString("ko-KR")}만`
          }
        }
      }
    }
  });

  const allocValues = holdings.map(h => {
    const m = normalizeHoldingMetrics(h, snap);
    return m.evalKrw !== null ? m.evalKrw : 0;
  });
  const totalAllocEval = allocValues.reduce((sum, v) => sum + v, 0);

  chartInstances.allocation = new Chart(document.getElementById("chart-allocation"), {
    type: "doughnut",
    data: {
      labels: holdings.map(h => h.ticker),
      datasets: [{
        data: allocValues,
        backgroundColor: holdings.map((_, i) => monochromePalette[i % monochromePalette.length]),
        borderColor: "#000000",
        borderWidth: 2
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: "right", labels: { color: "#b4b4b8", font: { size: 11 } } },
        tooltip: {
          callbacks: {
            label(ctx) {
              const val = Number(ctx.parsed || 0);
              const pct = totalAllocEval > 0 ? ((val / totalAllocEval) * 100).toFixed(1) : "0.0";
              return `${ctx.label}: ${Math.round(val).toLocaleString("ko-KR")}원 (${pct}%)`;
            }
          }
        }
      }
    }
  });

  const barColors = holdings.map(h => getRelativePctBarColors(h.return_pct, scaleMax));

  chartInstances.returns = new Chart(document.getElementById("chart-returns"), {
    type: "bar",
    data: {
      labels: holdings.map(h => h.ticker),
      datasets: [{
        label: "수익률 (%)",
        data: holdings.map(h => h.return_pct),
        backgroundColor: barColors.map(c => c.bg),
        borderColor: barColors.map(c => c.border),
        borderWidth: 1
      }]
    },
    options: {
      indexAxis: "y",
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: { x: { grid: commonGrid, ticks: commonTicks }, y: { grid: commonGrid, ticks: commonTicks } }
    }
  });
}

// =========================================================
// SUB-PANEL 2: DAILY REVIEW
// =========================================================
function toggleDailyReviewComposer() {
  const box = document.getElementById("dailyreview-composer");
  const isHidden = box.style.display === "none";
  box.style.display = isHidden ? "block" : "none";
  if (isHidden && !document.getElementById("dr-date").value) {
    document.getElementById("dr-date").value = getYesterdayKST();
  }
}

async function loadDailyReviews() {
  if (!currentUser || currentUser.email !== ADMIN_EMAIL) return;
  await refreshReadStateFromDB();
  const { data, error } = await sb
    .from("daily_reviews")
    .select("*")
    .order("review_date", { ascending: false });

  cachedDailyReviews = (error || !data || data.length === 0) ? FALLBACK_DAILY_REVIEWS : data;
  renderDailyReviews();
  refreshUnreadIndicators();
}

function renderDailyReviews() {
  const listEl = document.getElementById("dailyreview-list");
  const readSet = getReadSet("read_daily_reviews");
  const today = getTodayKST();
  const yesterday = getYesterdayKST();

  if (!cachedDailyReviews || cachedDailyReviews.length === 0) {
    listEl.innerHTML = `<p style="font-size:0.84rem; color:var(--muted);">등록된 분석 리포트가 없습니다.</p>`;
    return;
  }

  listEl.innerHTML = cachedDailyReviews.map(r => {
    const key = getDailyReviewKey(r);
    const isUnread = !readSet.has(key);
    const isToday = r.review_date === today;
    const isYesterday = r.review_date === yesterday;
    const isOpen = openDailyReviewIds.has(key);

    return `
      <div class="board-row-item ${isUnread ? "unread" : ""} ${isOpen ? "open" : ""}" id="dr-row-${escapeHtml(key)}">
        <div class="board-row-header" onclick="toggleDailyReviewItem('${escapeHtml(key)}')">
          <div class="board-row-left">
            <span class="board-date-mono">${escapeHtml(r.review_date)}</span>
            ${isToday ? `<span class="today-tag">오늘</span>` : (isYesterday ? `<span class="today-tag">전일 작업</span>` : "")}
            <span class="board-title-text">${escapeHtml(r.headline)}</span>
          </div>
          <div class="board-row-right">
            ${r.generated_model ? `<span class="tool-chip">${escapeHtml(r.generated_model.toUpperCase())}</span>` : ""}
            ${isUnread ? `<span class="unread-dot" title="미확인 리포트"></span>` : ""}
          </div>
        </div>
        <div class="board-row-body">
          <div class="log-detail-block">
            <h3>1. ACHIEVEMENTS / 완료한 주요 작업</h3>
            <div class="log-detail-content">${formatReportText(r.achievements)}</div>
          </div>
          <div class="log-detail-block">
            <h3>2. INSIGHTS / 핵심 리뷰 및 인사이트</h3>
            <div class="log-detail-content">${formatReportText(r.insights)}</div>
          </div>
          <div class="log-detail-block">
            <h3>3. NEXT PRIORITIES / 다음 우선순위 과제</h3>
            <div class="log-detail-content">${formatReportText(r.next_priorities)}</div>
          </div>
        </div>
      </div>
    `;
  }).join("");
}

async function toggleDailyReviewItem(key) {
  let needsDbSync = false;
  let nextSet = null;

  if (openDailyReviewIds.has(key)) {
    openDailyReviewIds.delete(key);
  } else {
    openDailyReviewIds.add(key);
    const readSet = getReadSet("read_daily_reviews");
    if (!readSet.has(key)) {
      readSet.add(key);
      nextSet = readSet;
      needsDbSync = true;
      if (currentUserProfile) currentUserProfile.read_daily_reviews = [...readSet].sort();
    }
  }

  renderDailyReviews();
  refreshUnreadIndicators();
  if (needsDbSync && nextSet) await saveReadSet("read_daily_reviews", nextSet);
}

async function markAllDailyReviewsRead() {
  const readSet = getReadSet("read_daily_reviews");
  cachedDailyReviews.forEach(r => { const k = getDailyReviewKey(r); if (k) readSet.add(k); });
  if (currentUserProfile) currentUserProfile.read_daily_reviews = [...readSet].sort();
  renderDailyReviews();
  refreshUnreadIndicators();
  await saveReadSet("read_daily_reviews", readSet);
}

async function saveDailyReview() {
  if (!currentUser || currentUser.email !== ADMIN_EMAIL) return;
  const reviewDate = document.getElementById("dr-date").value;
  const headline = document.getElementById("dr-headline").value.trim();
  const achievements = document.getElementById("dr-achievements").value.trim();
  const insights = document.getElementById("dr-insights").value.trim();
  const nextPriorities = document.getElementById("dr-priorities").value.trim();
  const msgEl = document.getElementById("dr-msg");

  if (!reviewDate || !headline) { msgEl.innerText = "작업 대상일과 제목을 입력하세요."; return; }
  msgEl.innerText = "SAVING...";

  const { error } = await sb.from("daily_reviews").upsert({
    review_date: reviewDate,
    headline,
    achievements,
    insights,
    next_priorities: nextPriorities,
    generated_model: "MANUAL"
  }, { onConflict: "review_date" });

  if (error) msgEl.innerText = "ERROR : " + error.message;
  else { msgEl.innerText = "SAVED."; loadDailyReviews(); }
}

// =========================================================
// SUB-PANEL 3: WORK LOG
// =========================================================
function toggleWorkLogComposer() {
  const box = document.getElementById("worklog-composer");
  const isHidden = box.style.display === "none";
  box.style.display = isHidden ? "block" : "none";
  if (isHidden && !document.getElementById("wl-date").value) {
    document.getElementById("wl-date").value = getYesterdayKST();
  }
}

async function loadWorkLogs() {
  if (!currentUser || currentUser.email !== ADMIN_EMAIL) return;
  await refreshReadStateFromDB();
  const { data, error } = await sb.from("work_logs").select("*").order("log_date", { ascending: false });
  cachedWorkLogs = (error || !data || data.length === 0) ? FALLBACK_WORK_LOGS : data;
  renderWorkLogs();
  refreshUnreadIndicators();
}

function renderWorkLogs() {
  const listEl = document.getElementById("worklog-list");
  const yFilter = document.getElementById("filter-wl-year").value;
  const mFilter = document.getElementById("filter-wl-month").value;
  const tFilter = document.getElementById("filter-wl-type").value;
  const readSet = getReadSet("read_work_logs");
  const today = getTodayKST();
  const yesterday = getYesterdayKST();

  const filtered = cachedWorkLogs.filter(item => {
    const [yy, mm] = (item.log_date || "").split("-");
    if (yFilter !== "ALL" && yy !== yFilter) return false;
    if (mFilter !== "ALL" && mm !== mFilter) return false;
    if (tFilter !== "ALL" && item.status_type !== tFilter) return false;
    return true;
  });

  if (filtered.length === 0) {
    listEl.innerHTML = `<p style="font-size:0.84rem; color:var(--muted);">선택한 조건에 해당하는 작업 일지가 없습니다.</p>`;
    return;
  }

  listEl.innerHTML = filtered.map(item => {
    const key = getWorkLogKey(item);
    const isUnread = !readSet.has(key);
    const isToday = item.log_date === today;
    const isYesterday = item.log_date === yesterday;
    const isOpen = openWorkLogIds.has(key);
    const tools = Array.isArray(item.tools) ? item.tools : [];

    return `
      <div class="board-row-item ${isUnread ? "unread" : ""} ${isOpen ? "open" : ""}" id="wl-row-${escapeHtml(key)}">
        <div class="board-row-header" onclick="toggleWorkLogItem('${escapeHtml(key)}')">
          <div class="board-row-left">
            <span class="board-date-mono">${escapeHtml(item.log_date)}</span>
            ${isToday ? `<span class="today-tag">오늘</span>` : (isYesterday ? `<span class="today-tag">전일 작업</span>` : "")}
            <span class="board-title-text">${escapeHtml(item.title)}</span>
          </div>
          <div class="board-row-right">
            ${item.generated_model ? `<span class="tool-chip">${escapeHtml(item.generated_model.toUpperCase())}</span>` : ""}
            ${isUnread ? `<span class="unread-dot" title="미확인 작업 일지"></span>` : ""}
          </div>
        </div>
        <div class="board-row-body">
          ${tools.length ? `<div class="tool-chips">${tools.map(t => `<span class="tool-chip">${escapeHtml(t)}</span>`).join("")}</div>` : ""}
          <div class="log-detail-block">
            <h3>1. COMPLETED WORK / 일자별 작업 기록</h3>
            <div class="log-detail-content">${formatReportText(item.completed_summary)}</div>
          </div>
          <div class="log-detail-block">
            <h3>2. ACTIVE AUTOMATIONS &amp; PORTFOLIO / 실행 중인 자동화 및 투자 현황</h3>
            <div class="log-detail-content">${formatReportText(item.active_pipelines)}</div>
          </div>
          <div class="log-detail-block">
            <h3>3. DIAGNOSIS, SOLUTIONS &amp; STUDY ARCHIVE / 문제점 분석 및 학습·성취 기록</h3>
            <div class="log-detail-content">${formatReportText(item.problem_analysis)}</div>
          </div>
        </div>
      </div>
    `;
  }).join("");
}

async function toggleWorkLogItem(key) {
  let needsDbSync = false;
  let nextSet = null;

  if (openWorkLogIds.has(key)) {
    openWorkLogIds.delete(key);
  } else {
    openWorkLogIds.add(key);
    const readSet = getReadSet("read_work_logs");
    if (!readSet.has(key)) {
      readSet.add(key);
      nextSet = readSet;
      needsDbSync = true;
      if (currentUserProfile) currentUserProfile.read_work_logs = [...readSet].sort();
    }
  }

  renderWorkLogs();
  refreshUnreadIndicators();
  if (needsDbSync && nextSet) await saveReadSet("read_work_logs", nextSet);
}

async function markAllWorkLogsRead() {
  const readSet = getReadSet("read_work_logs");
  cachedWorkLogs.forEach(w => { const k = getWorkLogKey(w); if (k) readSet.add(k); });
  if (currentUserProfile) currentUserProfile.read_work_logs = [...readSet].sort();
  renderWorkLogs();
  refreshUnreadIndicators();
  await saveReadSet("read_work_logs", readSet);
}

async function saveWorkLog() {
  if (!currentUser || currentUser.email !== ADMIN_EMAIL) return;
  const logDate = document.getElementById("wl-date").value;
  const statusType = document.getElementById("wl-status").value;
  const toolsRaw = document.getElementById("wl-tools").value;
  const title = document.getElementById("wl-title").value.trim();
  const completedSummary = document.getElementById("wl-completed").value.trim();
  const activePipelines = document.getElementById("wl-pipelines").value.trim();
  const problemAnalysis = document.getElementById("wl-analysis").value.trim();
  const msgEl = document.getElementById("wl-msg");

  if (!logDate || !title) { msgEl.innerText = "작업 대상일과 1줄 제목을 입력하세요."; return; }
  msgEl.innerText = "SAVING...";

  const tools = toolsRaw.split(",").map(s => s.trim()).filter(Boolean);
  const { error } = await sb.from("work_logs").upsert({
    log_date: logDate,
    title,
    status_type: statusType,
    tools,
    completed_summary: completedSummary,
    active_pipelines: activePipelines,
    problem_analysis: problemAnalysis,
    generated_model: "MANUAL"
  }, { onConflict: "log_date" });

  if (error) msgEl.innerText = "ERROR : " + error.message;
  else { msgEl.innerText = "SAVED."; loadWorkLogs(); }
}
