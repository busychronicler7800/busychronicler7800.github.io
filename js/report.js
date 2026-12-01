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
    /(^|[\s(\/·:,])([+\-])(\d{1,3}(?:,\d{3})*(?:\.\d+)?(?:\s*%|원|만원))/g,
    (match, prefix, sign, numPart) => {
      const numericVal = parseFloat(numPart.replace(/,/g, ""));
      if (!numericVal) return `${prefix}<span class="rf-flat">${sign}${numPart}</span>`;
      const cls = sign === "+" ? "rf-up" : "rf-down";
      if (numPart.trim().endsWith("%") && scaleMax && scaleMax > 0) {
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

  const pnlKrw = (snap.total_eval_krw || 0) - (snap.total_buy_krw || 0);
  const totalRet = Number(snap.total_return_pct || 0);
  const usRet = Number(snap.us_return_pct || 0);
  const krRet = Number(snap.kr_return_pct || 0);

  const totalRetColor = getRelativePctTextColor(totalRet, maxAbsPct);
  const usRetColor = getRelativePctTextColor(usRet, maxAbsPct);
  const krRetColor = getRelativePctTextColor(krRet, maxAbsPct);

  document.getElementById("portfolio-kpi-grid").innerHTML = `
    <div class="kpi-card">
      <div class="kpi-label">TOTAL EVALUATION (총 평가금액)</div>
      <div class="kpi-val">${Number(snap.total_eval_krw || 0).toLocaleString("ko-KR")}원</div>
      <div class="kpi-sub">매입 ${Number(snap.total_buy_krw || 0).toLocaleString("ko-KR")}원</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">TOTAL P&amp;L (총 평가손익)</div>
      <div class="kpi-val ${getKrChangeClass(pnlKrw)}" style="color:${totalRetColor};">${pnlKrw > 0 ? "+" : ""}${pnlKrw.toLocaleString("ko-KR")}원</div>
      <div class="kpi-sub">수익률 <span class="${getKrChangeClass(totalRet)}" style="color:${totalRetColor};">${totalRet > 0 ? "+" : ""}${totalRet.toFixed(2)}%</span></div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">US ACCOUNT (해외 위탁종합)</div>
      <div class="kpi-val">${Number(snap.us_eval_krw || 0).toLocaleString("ko-KR")}원</div>
      <div class="kpi-sub">수익률 <span class="${getKrChangeClass(usRet)}" style="color:${usRetColor};">${usRet > 0 ? "+" : ""}${usRet.toFixed(2)}%</span></div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">KR ISA ACCOUNT (중개형 ISA)</div>
      <div class="kpi-val">${Number(snap.kr_eval_krw || 0).toLocaleString("ko-KR")}원</div>
      <div class="kpi-sub">수익률 <span class="${getKrChangeClass(krRet)}" style="color:${krRetColor};">${krRet > 0 ? "+" : ""}${krRet.toFixed(2)}%</span></div>
    </div>
  `;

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
  `;
}

function renderPortfolioCharts(snap, maxAbsPct = null) {
  Object.values(chartInstances).forEach(ch => ch && ch.destroy());
  chartInstances = {};

  const history = snap.history || [];
  const holdings = snap.holdings || [];
  const scaleMax = (maxAbsPct && maxAbsPct > 0) ? maxAbsPct : computePortfolioMaxAbsPct(snap);

  const commonGrid = { color: "#1d1d1d" };
  const commonTicks = { color: "#888888", font: { size: 11 } };
  const monochromePalette = [
    "#f4f4f5", "#d4d4d8", "#a1a1aa", "#71717a",
    "#52525b", "#3f3f46", "#2c2c30", "#1f1f23"
  ];

  chartInstances.trajectory = new Chart(document.getElementById("chart-trajectory"), {
    type: "line",
    data: {
      labels: history.map(h => h.date),
      datasets: [
        {
          label: "총 매입원금 (만원)",
          data: history.map(h => h.buy),
          borderColor: "#666666",
          borderDash: [5, 5],
          borderWidth: 1.8,
          pointRadius: 3,
          pointBackgroundColor: "#666666",
          tension: 0.2
        },
        {
          label: "총 평가금액 (만원)",
          data: history.map(h => h.eval),
          borderColor: "#ffffff",
          backgroundColor: "rgba(255, 255, 255, 0.06)",
          borderWidth: 2,
          pointRadius: 4,
          pointBackgroundColor: "#ffffff",
          fill: true,
          tension: 0.2
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { labels: { color: "#b4b4b8" } } },
      scales: { x: { grid: commonGrid, ticks: commonTicks }, y: { grid: commonGrid, ticks: commonTicks } }
    }
  });

  chartInstances.allocation = new Chart(document.getElementById("chart-allocation"), {
    type: "doughnut",
    data: {
      labels: holdings.map(h => h.ticker),
      datasets: [{
        data: holdings.map(h => h.eval_man),
        backgroundColor: holdings.map((_, i) => monochromePalette[i % monochromePalette.length]),
        borderColor: "#000000",
        borderWidth: 2
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: "right", labels: { color: "#b4b4b8", font: { size: 11 } } } }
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
