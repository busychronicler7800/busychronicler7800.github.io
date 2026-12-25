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
let trajectoryPeriod = "all";
let trajectorySelectedMonth = "";
let cachedIntradaySnapshots = [];
let intradayFetchDate = "";
let isDemoStockMode = false;
let demoIntradaySnapshotsBackup = [];
let lastRenderedPortfolioSnap = null;
let lastRenderedMaxAbsPct = null;

const STOCK_WEEKDAYS_KO = ["일", "월", "화", "수", "목", "금", "토"];
const INTRADAY_SESSION_LABELS = {
  KR_REGULAR: "국내 정규장",
  US_PRE: "미국 프리마켓",
  US_REGULAR: "미국 정규장",
  US_AFTER: "미국 애프터장",
  EXTENDED: "시간외/연장"
};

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
  if (navReportDot) navReportDot.style.display = "none";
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
      <h3>01. YESTERDAY LOG &amp; TODAY STRATEGY</h3>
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
  renderMorningVisualDashboard(brief);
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
    .limit(180);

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
  if (!trajectorySelectedMonth) {
    trajectorySelectedMonth = today.slice(0, 7);
  }
  await loadTodayIntradaySnapshots(today);
  if (selectEl) {
    selectEl.innerHTML = cachedStockReports.map(r => {
      const slotLabel = STOCK_SLOT_LABELS[r.session_slot] || r.session_slot;
      const todayTag = r.report_date === today ? " · 오늘" : "";
      return `<option value="${escapeHtml(r.report_key)}">${escapeHtml(r.report_date)} [${escapeHtml(slotLabel)}]${todayTag}</option>`;
    }).join("");
  }

  selectStockReport(cachedStockReports[0].report_key);
}

async function loadTodayIntradaySnapshots(targetDate = null) {
  const dateStr = targetDate || getTodayKST();
  if (isDemoStockMode) return cachedIntradaySnapshots;
  if (!currentUser || currentUser.email !== ADMIN_EMAIL || typeof sb === "undefined" || !sb) {
    cachedIntradaySnapshots = [];
    intradayFetchDate = dateStr;
    return [];
  }
  try {
    const { data, error } = await sb
      .from("stock_intraday_snapshots")
      .select("snapshot_date,snapshot_at,snapshot_hm,market_session,total_buy_krw,total_eval_krw,total_pnl_krw,total_return_pct,us_eval_krw,us_return_pct,kr_eval_krw,kr_return_pct,usdkrw,holdings_json")
      .eq("snapshot_date", dateStr)
      .order("snapshot_at", { ascending: true });
    if (error || !Array.isArray(data)) {
      cachedIntradaySnapshots = [];
    } else {
      cachedIntradaySnapshots = data;
    }
  } catch (_err) {
    // 장중 스냅샷 테이블 미생성 시에도 콘솔 오류 없이 조용히 빈 배열 반환
    cachedIntradaySnapshots = [];
  }
  intradayFetchDate = dateStr;
  return cachedIntradaySnapshots;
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
  const stocks = picks && Array.isArray(picks.recommended_stocks) ? picks.recommended_stocks.slice(0, 5) : [];
  const etfs = picks && Array.isArray(picks.recommended_etfs) ? picks.recommended_etfs.slice(0, 3) : [];

  if (!catalyst && stocks.length === 0 && etfs.length === 0) {
    return `
      <div class="brief-card">
        <h3>03. DAILY ANOMALY &amp; WATCHLIST PICKS (당일 특이점 · 추천 단일주 5 · ETF 3)</h3>
        <div class="picks-empty">이 리포트 시점에는 당일 특이점 기반 추천 종목 스냅샷이 저장되지 않았습니다. 다음 자동 주식 리포트부터 장세 특이점과 단일주 5종·ETF 3종이 함께 생성됩니다.</div>
      </div>
    `;
  }

  const renderPickItem = (item, tagField) => {
    const ticker = escapeHtml(item.ticker || "-");
    const name = escapeHtml(item.name || "");
    const market = escapeHtml(item.market || "");
    const tag = escapeHtml(item[tagField] || "");
    const reason = escapeHtml(item.reason || "");

    let quoteHtml = "";
    const hasPrice = item.last_price !== undefined && item.last_price !== null && Number.isFinite(Number(item.last_price));
    const hasPrev = item.prev_close !== undefined && item.prev_close !== null && Number.isFinite(Number(item.prev_close));
    const hasChg = item.change_pct !== undefined && item.change_pct !== null && Number.isFinite(Number(item.change_pct));
    if (hasPrice || hasPrev) {
      const isKr = item.currency === "KRW" || market === "KR";
      const fmtP = v => isKr ? `${Math.round(Number(v)).toLocaleString()}원` : `$${Number(v).toFixed(2)}`;
      const baseVal = hasPrev ? fmtP(item.prev_close) : fmtP(item.last_price);
      const chgNum = hasChg ? Number(item.change_pct) : null;
      const chgColor = chgNum === null ? "#aaa" : (chgNum > 0 ? "#ff7a7a" : (chgNum < 0 ? "#7ab3ff" : "#aaa"));
      const chgStr = chgNum !== null ? ` (${chgNum > 0 ? "+" : ""}${chgNum.toFixed(2)}%)` : "";
      quoteHtml = `<div style="font-size:0.73rem; color:var(--muted); margin:4px 0 6px; font-variant-numeric:tabular-nums;">전일 종가 <strong style="color:#e5e5e5;">${escapeHtml(baseVal)}</strong><span style="color:${chgColor}; font-weight:600;">${escapeHtml(chgStr)}</span></div>`;
    }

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
        ${quoteHtml}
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
      <h3>03. DAILY ANOMALY &amp; WATCHLIST PICKS (당일 특이점 · 추천 단일주 5 · ETF 3)</h3>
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

async function setTrajectoryPeriod(period) {
  const allowed = ["all", "month", "week", "today"];
  trajectoryPeriod = allowed.includes(period) ? period : "all";
  const today = getTodayKST();
  if (trajectoryPeriod === "month" && !trajectorySelectedMonth) {
    trajectorySelectedMonth = today.slice(0, 7);
  }
  if (trajectoryPeriod === "today" && !isDemoStockMode && intradayFetchDate !== today) {
    await loadTodayIntradaySnapshots(today);
  }
  if (lastRenderedPortfolioSnap) {
    renderTrajectoryChart(lastRenderedPortfolioSnap, lastRenderedMaxAbsPct);
  }
}

function setTrajectoryMonth(ym) {
  if (/^\d{4}-\d{2}$/.test(String(ym || ""))) {
    trajectorySelectedMonth = String(ym);
  }
  trajectoryPeriod = "month";
  if (lastRenderedPortfolioSnap) {
    renderTrajectoryChart(lastRenderedPortfolioSnap, lastRenderedMaxAbsPct);
  }
}

function getKoreanWeekday(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ""))) return "";
  const [y, m, d] = String(dateStr).split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return STOCK_WEEKDAYS_KO[dt.getUTCDay()] || "";
}

function inferFullDateFromLegacy(rawDate, fallbackYear) {
  const s = String(rawDate || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const mmdd = s.match(/^(\d{2})-(\d{2})$/);
  if (mmdd) return `${fallbackYear}-${mmdd[1]}-${mmdd[2]}`;
  return "";
}

function buildDailyTrajectorySeries(allReports, activeSnap) {
  const todayStr = getTodayKST();
  const defaultYear = Number(todayStr.slice(0, 4)) || new Date().getFullYear();
  const byDate = new Map();

  // 1) 기존 portfolio_snapshot.history(레거시 포함) 적재
  const legacyHist = Array.isArray(activeSnap && activeSnap.history) ? activeSnap.history : [];
  legacyHist.forEach(h => {
    if (!h || h.buy === undefined || h.eval === undefined) return;
    const fullDate = inferFullDateFromLegacy(h.full_date || h.date, defaultYear);
    if (!fullDate) return;
    const buyMan = Number(h.buy);
    const evalMan = Number(h.eval);
    if (!Number.isFinite(buyMan) || !Number.isFinite(evalMan)) return;
    const buyKrw = h.buy_krw !== undefined ? Number(h.buy_krw) : Math.round(buyMan * 10000);
    const evalKrw = h.eval_krw !== undefined ? Number(h.eval_krw) : Math.round(evalMan * 10000);
    const pnlKrw = evalKrw - buyKrw;
    const returnPct = buyKrw > 0 ? Number(((pnlKrw / buyKrw) * 100).toFixed(2)) : 0;
    byDate.set(fullDate, {
      fullDate,
      mmdd: fullDate.slice(5, 10),
      buy: buyMan,
      eval: evalMan,
      buyKrw,
      evalKrw,
      pnlKrw,
      returnPct,
      sessionSlot: "",
      priority: -1,
      updatedAt: ""
    });
  });

  // 2) stock_reports 전체에서 일자별 대표 스냅샷(마감 우선) 병합
  (Array.isArray(allReports) ? allReports : []).forEach(rep => {
    if (!rep || !rep.portfolio_snapshot || typeof rep.portfolio_snapshot !== "object") return;
    const fullDate = String(rep.report_date || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fullDate)) return;
    const sn = rep.portfolio_snapshot;
    const buyKrw = Number(sn.total_buy_krw || 0);
    const evalKrw = Number(sn.total_eval_krw || 0);
    if (buyKrw <= 0 && evalKrw <= 0) return;

    const prio = STOCK_SLOT_PRIORITY[String(rep.session_slot || "").toUpperCase()] || 0;
    const upd = String(rep.updated_at || "");
    const existing = byDate.get(fullDate);
    if (existing && (existing.priority > prio || (existing.priority === prio && existing.updatedAt > upd))) {
      return;
    }

    const pnlKrw = sn.total_pnl_krw !== undefined ? Number(sn.total_pnl_krw) : (evalKrw - buyKrw);
    const returnPct = sn.total_return_pct !== undefined
      ? Number(sn.total_return_pct)
      : (buyKrw > 0 ? Number(((pnlKrw / buyKrw) * 100).toFixed(2)) : 0);

    byDate.set(fullDate, {
      fullDate,
      mmdd: fullDate.slice(5, 10),
      buy: Number((buyKrw / 10000).toFixed(2)),
      eval: Number((evalKrw / 10000).toFixed(2)),
      buyKrw: Math.round(buyKrw),
      evalKrw: Math.round(evalKrw),
      pnlKrw: Math.round(pnlKrw),
      returnPct,
      sessionSlot: String(rep.session_slot || ""),
      priority: prio,
      updatedAt: upd
    });
  });

  return Array.from(byDate.values()).sort((a, b) => a.fullDate.localeCompare(b.fullDate));
}

function populateTrajectoryMonthSelect(dailySeries) {
  const sel = document.getElementById("traj-month-select");
  if (!sel) return;
  const todayMonth = getTodayKST().slice(0, 7);
  const monthSet = new Set([todayMonth]);
  dailySeries.forEach(d => {
    if (d.fullDate && d.fullDate.length >= 7) {
      monthSet.add(d.fullDate.slice(0, 7));
    }
  });
  const monthsDesc = Array.from(monthSet).sort((a, b) => b.localeCompare(a));
  if (!trajectorySelectedMonth || !monthSet.has(trajectorySelectedMonth)) {
    trajectorySelectedMonth = monthsDesc[0] || todayMonth;
  }
  const prevVal = sel.value;
  sel.innerHTML = monthsDesc.map(m => {
    const label = m === todayMonth ? `${m} (이번 달)` : m;
    return `<option value="${escapeHtml(m)}">${escapeHtml(label)}</option>`;
  }).join("");
  if (sel.value !== trajectorySelectedMonth && monthsDesc.includes(trajectorySelectedMonth)) {
    sel.value = trajectorySelectedMonth;
  } else if (prevVal && monthsDesc.includes(prevVal) && !trajectorySelectedMonth) {
    sel.value = prevVal;
  }
}

function formatSignedMan(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return "-";
  const rounded = Math.round(num);
  return `${rounded > 0 ? "+" : ""}${rounded.toLocaleString("ko-KR")}만원`;
}

function computeTightYBounds(vals, evalOnlyMode, minSpan = 20, padRatio = 0.12, step = 5) {
  const clean = vals.filter(v => Number.isFinite(v));
  if (clean.length === 0) return { yMin: undefined, yMax: undefined };
  const rawMin = Math.min(...clean);
  const rawMax = Math.max(...clean);
  const span = Math.max(rawMax - rawMin, minSpan);
  const pad = Math.max(span * padRatio, evalOnlyMode ? 3 : 5);
  return {
    yMin: Math.floor((rawMin - pad) / step) * step,
    yMax: Math.ceil((rawMax + pad) / step) * step
  };
}

function renderTrajectorySummary(items) {
  const stripEl = document.getElementById("traj-period-summary");
  if (!stripEl) return;
  if (!items || items.length === 0) {
    stripEl.style.display = "none";
    stripEl.innerHTML = "";
    return;
  }
  stripEl.style.display = "flex";
  stripEl.innerHTML = items.map(it =>
    `<div class="traj-stat-item"><span class="traj-stat-k">${escapeHtml(it.k)}</span><span class="traj-stat-v ${it.cls || ""}">${escapeHtml(it.v)}</span></div>`
  ).join("");
}

function setTrajectoryEmptyState(visible, title = "", sub = "", meta = "") {
  const canvas = document.getElementById("chart-trajectory");
  const emptyEl = document.getElementById("traj-empty-state");
  if (canvas) canvas.style.display = visible ? "none" : "block";
  if (!emptyEl) return;
  if (!visible) {
    emptyEl.style.display = "none";
    emptyEl.innerHTML = "";
    return;
  }
  emptyEl.style.display = "flex";
  emptyEl.innerHTML = `
    <div class="traj-empty-title">${escapeHtml(title)}</div>
    <div class="traj-empty-sub">${escapeHtml(sub)}</div>
    ${meta ? `<div class="traj-empty-meta">${escapeHtml(meta)}</div>` : ""}
  `;
}

function getReportChartTheme() {
  const isLight = document.documentElement.dataset.theme === "light";
  if (isLight) {
    return {
      isLight: true,
      grid: "#e4e4e7",
      tick: "#52525b",
      tickStrong: "#18181b",
      tickMuted: "#71717a",
      legend: "#3f3f46",
      linePrimary: "#111111",
      pointFill: "#111111",
      pointBorder: "#ffffff",
      openLine: "#a1a1aa",
      buyLine: "#71717a",
      fillTop: "rgba(17, 17, 17, 0.16)",
      fillBottom: "rgba(17, 17, 17, 0.01)",
      fillFallback: "rgba(17, 17, 17, 0.1)",
      donutPalette: [
        "#111111", "#27272a", "#3f3f46", "#52525b",
        "#71717a", "#a1a1aa", "#d4d4d8", "#e4e4e7"
      ],
      donutBorder: "#ffffff"
    };
  }
  return {
    isLight: false,
    grid: "#1d1d1f",
    tick: "#9ca3af",
    tickStrong: "#e4e4e7",
    tickMuted: "#71717a",
    legend: "#c4c4cc",
    linePrimary: "#ffffff",
    pointFill: "#ffffff",
    pointBorder: "#000000",
    openLine: "#52525b",
    buyLine: "#7a7a82",
    fillTop: "rgba(255, 255, 255, 0.22)",
    fillBottom: "rgba(255, 255, 255, 0.01)",
    fillFallback: "rgba(255, 255, 255, 0.12)",
    donutPalette: [
      "#f4f4f5", "#d4d4d8", "#a1a1aa", "#71717a",
      "#52525b", "#3f3f46", "#2c2c30", "#1f1f23"
    ],
    donutBorder: "#000000"
  };
}

function buildEvalFillGradient(ctx) {
  const chart = ctx.chart;
  const { ctx: c, chartArea } = chart;
  const ct = getReportChartTheme();
  if (!chartArea) return ct.fillFallback;
  const g = c.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
  g.addColorStop(0, ct.fillTop);
  g.addColorStop(1, ct.fillBottom);
  return g;
}

function renderTrajectoryChart(snap, maxAbsPct = null) {
  if (chartInstances.trajectory) {
    chartInstances.trajectory.destroy();
    delete chartInstances.trajectory;
  }

  const dailySeries = buildDailyTrajectorySeries(cachedStockReports, snap);
  populateTrajectoryMonthSelect(dailySeries);

  const btnPeriodMap = {
    all: document.getElementById("btn-traj-period-all"),
    month: document.getElementById("btn-traj-period-month"),
    week: document.getElementById("btn-traj-period-week"),
    today: document.getElementById("btn-traj-period-today")
  };
  Object.entries(btnPeriodMap).forEach(([key, el]) => {
    if (el) el.classList.toggle("active", trajectoryPeriod === key);
  });

  const monthSel = document.getElementById("traj-month-select");
  if (monthSel) {
    monthSel.style.display = trajectoryPeriod === "month" ? "inline-block" : "none";
  }

  const periodGroup = document.getElementById("traj-period-group");
  if (periodGroup) {
    periodGroup.classList.toggle("is-solo", trajectoryPeriod === "today");
  }
  const zoomGroup = document.getElementById("traj-zoom-group");
  if (zoomGroup) {
    zoomGroup.style.display = trajectoryPeriod === "today" ? "none" : "flex";
  }

  const btnAll = document.getElementById("btn-traj-all");
  const btnEval = document.getElementById("btn-traj-eval");
  if (btnAll) btnAll.classList.toggle("active", trajectoryZoomMode === "all");
  if (btnEval) btnEval.classList.toggle("active", trajectoryZoomMode === "eval");

  const titleEl = document.getElementById("traj-chart-title");
  const ct = getReportChartTheme();
  const commonGrid = { color: ct.grid };
  const commonTicks = { color: ct.tick, font: { size: 11 } };
  const evalOnlyMode = trajectoryZoomMode === "eval";
  const scaleMax = (maxAbsPct && maxAbsPct > 0) ? maxAbsPct : computePortfolioMaxAbsPct(snap);
  const canvasEl = document.getElementById("chart-trajectory");
  if (!canvasEl) return;

  // ---------------------------------------------------------
  // MODE 4: 오늘 장 (INTRADAY HH:MM)
  // ---------------------------------------------------------
  if (trajectoryPeriod === "today") {
    const todayStr = getTodayKST();
    const wd = getKoreanWeekday(todayStr);
    if (titleEl) titleEl.innerText = `TODAY INTRADAY TRAJECTORY (${todayStr} ${wd} · 장중 HH:MM)`;

    const rows = Array.isArray(cachedIntradaySnapshots) ? cachedIntradaySnapshots : [];
    if (rows.length === 0) {
      const isWeekend = wd === "토" || wd === "일";
      renderTrajectorySummary([]);
      setTrajectoryEmptyState(
        true,
        isWeekend ? "주말 휴장일 — 오늘 장 스냅샷이 없습니다" : "아직 수집된 오늘 장 스냅샷이 없습니다",
        isWeekend
          ? "토·일요일은 국내 정규장 및 미국 정규장 휴장 구간입니다. [이번 주] 또는 [이번 달] 탭에서 최근 흐름을 확인하세요."
          : "장 시작 전이거나 키움 장중 수집기(--intraday)가 아직 실행되지 않았습니다. 첫 스냅샷 적재 후 시간대별(HH:MM) 추이가 자동 표시됩니다.",
        `DATE : ${todayStr} (${wd}) · SOURCE : stock_intraday_snapshots`
      );
      return;
    }

    setTrajectoryEmptyState(false);
    const labels = rows.map(r => String(r.snapshot_hm || "").slice(0, 5) || String(r.snapshot_at || "").slice(11, 16));
    const evalSeries = rows.map(r => Number((Number(r.total_eval_krw || 0) / 10000).toFixed(2)));
    const buySeries = rows.map(r => Number((Number(r.total_buy_krw || 0) / 10000).toFixed(2)));
    const openEval = evalSeries[0];
    const openLine = rows.map(() => openEval);

    const lastRow = rows[rows.length - 1];
    const firstRow = rows[0];
    const intraDeltaMan = evalSeries[evalSeries.length - 1] - openEval;
    const intraDeltaPp = Number(lastRow.total_return_pct || 0) - Number(firstRow.total_return_pct || 0);
    let hiIdx = 0;
    let loIdx = 0;
    evalSeries.forEach((v, idx) => {
      if (v > evalSeries[hiIdx]) hiIdx = idx;
      if (v < evalSeries[loIdx]) loIdx = idx;
    });

    renderTrajectorySummary([
      { k: "시초 → 현재", v: `${formatSignedMan(intraDeltaMan)} (${intraDeltaPp > 0 ? "+" : ""}${intraDeltaPp.toFixed(2)}%p)`, cls: getKrChangeClass(intraDeltaMan) },
      { k: "장중 고점", v: `${Math.round(evalSeries[hiIdx]).toLocaleString("ko-KR")}만 (${labels[hiIdx]})` },
      { k: "장중 저점", v: `${Math.round(evalSeries[loIdx]).toLocaleString("ko-KR")}만 (${labels[loIdx]})` },
      { k: "스냅샷", v: `${rows.length}건 · 최신 ${labels[labels.length - 1]} KST` }
    ]);

    const bounds = computeTightYBounds(evalSeries.concat(openLine), true, 12, 0.22, 2);
    chartInstances.trajectory = new Chart(canvasEl, {
      type: "line",
      data: {
        labels,
        datasets: [
          {
            label: "시초 평가 기준선 (만원)",
            data: openLine,
            borderColor: ct.openLine,
            borderDash: [3, 4],
            borderWidth: 1.3,
            pointRadius: 0,
            fill: false,
            tension: 0
          },
          {
            label: "매입원금 기준선 (만원)",
            data: buySeries,
            borderColor: ct.buyLine,
            borderDash: [6, 5],
            borderWidth: 1.2,
            pointRadius: 0,
            hidden: evalSeries.length > 0 && Math.abs(evalSeries[0] - buySeries[0]) > Math.max(80, buySeries[0] * 0.08),
            fill: false,
            tension: 0
          },
          {
            label: "장중 평가금액 (만원)",
            data: evalSeries,
            borderColor: ct.linePrimary,
            backgroundColor: buildEvalFillGradient,
            borderWidth: 2.4,
            pointRadius: rows.length <= 24 ? 3 : 1.5,
            pointHoverRadius: 5,
            pointBackgroundColor: ct.pointFill,
            pointBorderColor: ct.pointBorder,
            pointBorderWidth: 1,
            fill: true,
            tension: 0.14
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: { labels: { color: ct.legend, font: { size: 11 } } },
          tooltip: {
            callbacks: {
              title(items) {
                if (!items || !items.length) return "";
                const r = rows[items[0].dataIndex];
                const sess = INTRADAY_SESSION_LABELS[r.market_session] || r.market_session || "";
                return `${labels[items[0].dataIndex]} KST${sess ? ` · ${sess}` : ""}`;
              },
              label(ctx) {
                if (ctx.datasetIndex === 0) return `시초 기준: ${Math.round(Number(ctx.parsed.y)).toLocaleString("ko-KR")}만원`;
                if (ctx.datasetIndex === 1) return `매입원금: ${Math.round(Number(ctx.parsed.y)).toLocaleString("ko-KR")}만원`;
                const r = rows[ctx.dataIndex];
                return `평가금액: ${Number(r.total_eval_krw || 0).toLocaleString("ko-KR")}원`;
              },
              afterBody(items) {
                if (!items || !items.length) return "";
                const r = rows[items[0].dataIndex];
                const diffOpen = Math.round(Number(r.total_eval_krw || 0) - Number(firstRow.total_eval_krw || 0));
                const pnl = Math.round(Number(r.total_pnl_krw !== undefined ? r.total_pnl_krw : (Number(r.total_eval_krw || 0) - Number(r.total_buy_krw || 0))));
                const ret = Number(r.total_return_pct || 0);
                const lines = [
                  `시초 대비: ${formatSignedKrw(diffOpen)}`,
                  `매입 대비: ${formatSignedKrw(pnl)} (${ret > 0 ? "+" : ""}${ret.toFixed(2)}%)`
                ];
                if (r.usdkrw) lines.push(`환율(USD/KRW): ${Number(r.usdkrw).toLocaleString("ko-KR")}원`);
                return lines;
              }
            }
          }
        },
        scales: {
          x: {
            grid: commonGrid,
            ticks: { color: ct.tick, font: { size: 11 }, autoSkip: true, maxTicksLimit: 10 }
          },
          y: {
            beginAtZero: false,
            min: bounds.yMin,
            max: bounds.yMax,
            grid: commonGrid,
            ticks: {
              color: ct.tick,
              font: { size: 11 },
              maxTicksLimit: 8,
              callback: v => `${Number(v).toLocaleString("ko-KR")}만`
            }
          }
        }
      }
    });
    return;
  }

  // ---------------------------------------------------------
  // MODE 2: 이번 달 (MONTH YYYY-MM — EVAL LINE + DAILY DELTA BARS)
  // ---------------------------------------------------------
  if (trajectoryPeriod === "month") {
    const targetYm = trajectorySelectedMonth || getTodayKST().slice(0, 7);
    if (titleEl) titleEl.innerText = `MONTHLY PERFORMANCE (${targetYm} · 월간 추이 & 일별 변동)`;

    const monthRows = dailySeries.filter(d => d.fullDate.startsWith(targetYm));
    if (monthRows.length === 0) {
      renderTrajectorySummary([]);
      setTrajectoryEmptyState(
        true,
        `${targetYm} 월간 스냅샷이 없습니다`,
        "다른 월을 상단 드롭다운에서 선택하거나 [전체] 기간으로 전환해 누적 추이를 확인하세요.",
        `FILTER : ${targetYm}`
      );
      return;
    }

    setTrajectoryEmptyState(false);
    const first = monthRows[0];
    const last = monthRows[monthRows.length - 1];
    const firstOverallIdx = dailySeries.findIndex(d => d.fullDate === first.fullDate);
    const deltasMan = monthRows.map((d, i) => {
      if (i > 0) return Number((d.eval - monthRows[i - 1].eval).toFixed(2));
      if (firstOverallIdx > 0) return Number((d.eval - dailySeries[firstOverallIdx - 1].eval).toFixed(2));
      return 0;
    });

    const evalSeries = monthRows.map(d => d.eval);
    const buySeries = monthRows.map(d => d.buy);
    const monthEvalDelta = last.eval - first.eval;
    const monthRetDeltaPp = last.returnPct - first.returnPct;
    const barColors = deltasMan.map(v => getRelativePctBarColors(v, Math.max(...deltasMan.map(Math.abs), 10)));
    const yVals = evalOnlyMode ? evalSeries : buySeries.concat(evalSeries);
    const bounds = computeTightYBounds(yVals, evalOnlyMode, evalOnlyMode ? 15 : 30, evalOnlyMode ? 0.16 : 0.1, 5);

    const maxAbsDelta = Math.max(...deltasMan.map(Math.abs), 10);
    renderTrajectorySummary([
      { k: "조회 월", v: `${targetYm} (${monthRows.length}일)` },
      { k: "월간 평가 변동", v: formatSignedMan(monthEvalDelta), cls: getKrChangeClass(monthEvalDelta) },
      { k: "월간 수익률", v: `${monthRetDeltaPp > 0 ? "+" : ""}${monthRetDeltaPp.toFixed(2)}%p`, cls: getKrChangeClass(monthRetDeltaPp) },
      { k: "월중 고 / 저", v: `${Math.round(Math.max(...evalSeries)).toLocaleString("ko-KR")} / ${Math.round(Math.min(...evalSeries)).toLocaleString("ko-KR")}만` }
    ]);

    const datasets = [
      {
        type: "bar",
        label: "일별 평가 변동 (만원)",
        data: deltasMan,
        yAxisID: "yDelta",
        backgroundColor: barColors.map(c => c.bg),
        borderColor: barColors.map(c => c.border),
        borderWidth: 1,
        barPercentage: 0.62,
        categoryPercentage: 0.72,
        order: 3
      }
    ];
    if (!evalOnlyMode) {
      datasets.push({
        type: "line",
        label: "총 매입원금 (만원)",
        data: buySeries,
        yAxisID: "y",
        borderColor: ct.buyLine,
        borderDash: [5, 5],
        borderWidth: 1.6,
        pointRadius: monthRows.length <= 22 ? 2.5 : 0,
        tension: 0.18,
        order: 2
      });
    }
    datasets.push({
      type: "line",
      label: "총 평가금액 (만원)",
      data: evalSeries,
      yAxisID: "y",
      borderColor: ct.linePrimary,
      backgroundColor: buildEvalFillGradient,
      borderWidth: 2.5,
      pointRadius: monthRows.length <= 22 ? 3.5 : 2,
      pointHoverRadius: 5.5,
      pointBackgroundColor: ct.pointFill,
      pointBorderColor: ct.pointBorder,
      pointBorderWidth: 1,
      fill: evalOnlyMode,
      tension: 0.2,
      order: 1
    });

    chartInstances.trajectory = new Chart(canvasEl, {
      data: {
        labels: monthRows.map(d => d.mmdd.replace("-", "/")),
        datasets
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: { labels: { color: ct.legend, font: { size: 11 } } },
          tooltip: {
            callbacks: {
              title(items) {
                if (!items || !items.length) return "";
                const row = monthRows[items[0].dataIndex];
                return `${row.fullDate} (${getKoreanWeekday(row.fullDate)})`;
              },
              label(ctx) {
                const v = Number(ctx.parsed.y);
                if (!Number.isFinite(v)) return "";
                if (ctx.dataset.yAxisID === "yDelta") {
                  return `${ctx.dataset.label}: ${formatSignedMan(v)}`;
                }
                return `${ctx.dataset.label}: ${Math.round(v).toLocaleString("ko-KR")}만원`;
              },
              afterBody(items) {
                if (!items || !items.length) return "";
                const row = monthRows[items[0].dataIndex];
                const pnlMan = Math.round(row.pnlKrw / 10000);
                return `누적 손익: ${pnlMan > 0 ? "+" : ""}${pnlMan.toLocaleString("ko-KR")}만원 (${row.returnPct > 0 ? "+" : ""}${row.returnPct.toFixed(2)}%)`;
              }
            }
          }
        },
        scales: {
          x: {
            grid: commonGrid,
            ticks: { color: ct.tick, font: { size: 11 }, autoSkip: true, maxTicksLimit: 12 }
          },
          y: {
            position: "left",
            beginAtZero: false,
            min: bounds.yMin,
            max: bounds.yMax,
            grid: commonGrid,
            ticks: {
              color: ct.tick,
              font: { size: 11 },
              maxTicksLimit: 7,
              callback: v => `${Number(v).toLocaleString("ko-KR")}만`
            }
          },
          yDelta: {
            position: "right",
            suggestedMin: -Math.ceil(maxAbsDelta * 2.2),
            suggestedMax: Math.ceil(maxAbsDelta * 2.2),
            grid: { drawOnChartArea: false },
            ticks: {
              color: ct.tickMuted,
              font: { size: 10 },
              maxTicksLimit: 5,
              callback: v => `${v > 0 ? "+" : ""}${Math.round(v)}만`
            }
          }
        }
      }
    });
    return;
  }

  // ---------------------------------------------------------
  // MODE 3: 이번 주 (WEEK — LAST 7 TRADING DAYS + DAILY DELTA)
  // ---------------------------------------------------------
  if (trajectoryPeriod === "week") {
    if (titleEl) titleEl.innerText = "WEEKLY DETAIL TRAJECTORY (최근 1주 거래일 · 등락폭 강조)";
    const weekRows = dailySeries.slice(-7);
    if (weekRows.length === 0) {
      renderTrajectorySummary([]);
      setTrajectoryEmptyState(true, "최근 1주 데이터가 없습니다", "주식 리포트 스냅샷이 적재되면 최근 5~7거래일 추이가 표시됩니다.");
      return;
    }

    setTrajectoryEmptyState(false);
    const first = weekRows[0];
    const last = weekRows[weekRows.length - 1];
    const firstIdx = dailySeries.findIndex(d => d.fullDate === first.fullDate);
    const deltasMan = weekRows.map((d, i) => {
      if (i > 0) return Number((d.eval - weekRows[i - 1].eval).toFixed(2));
      if (firstIdx > 0) return Number((d.eval - dailySeries[firstIdx - 1].eval).toFixed(2));
      return 0;
    });
    const deltasPp = weekRows.map((d, i) => {
      if (i > 0) return Number((d.returnPct - weekRows[i - 1].returnPct).toFixed(2));
      if (firstIdx > 0) return Number((d.returnPct - dailySeries[firstIdx - 1].returnPct).toFixed(2));
      return 0;
    });

    const evalSeries = weekRows.map(d => d.eval);
    const buySeries = weekRows.map(d => d.buy);
    const wkEvalDelta = last.eval - first.eval;
    const wkRetDelta = last.returnPct - first.returnPct;
    let bestIdx = 0;
    let worstIdx = 0;
    deltasMan.forEach((v, i) => {
      if (v > deltasMan[bestIdx]) bestIdx = i;
      if (v < deltasMan[worstIdx]) worstIdx = i;
    });

    renderTrajectorySummary([
      { k: `최근 ${weekRows.length}거래일 변동`, v: formatSignedMan(wkEvalDelta), cls: getKrChangeClass(wkEvalDelta) },
      { k: "주간 수익률 변화", v: `${wkRetDelta > 0 ? "+" : ""}${wkRetDelta.toFixed(2)}%p`, cls: getKrChangeClass(wkRetDelta) },
      { k: "최대 상승일", v: `${weekRows[bestIdx].mmdd.replace("-", "/")} (${formatSignedMan(deltasMan[bestIdx])})`, cls: getKrChangeClass(deltasMan[bestIdx]) },
      { k: "최대 하락일", v: `${weekRows[worstIdx].mmdd.replace("-", "/")} (${formatSignedMan(deltasMan[worstIdx])})`, cls: getKrChangeClass(deltasMan[worstIdx]) }
    ]);

    const barColors = deltasMan.map(v => getRelativePctBarColors(v, Math.max(...deltasMan.map(Math.abs), 8)));
    const yVals = evalOnlyMode ? evalSeries : buySeries.concat(evalSeries);
    const bounds = computeTightYBounds(yVals, evalOnlyMode, evalOnlyMode ? 12 : 25, 0.16, 4);
    const maxAbsDelta = Math.max(...deltasMan.map(Math.abs), 8);

    const datasets = [
      {
        type: "bar",
        label: "전일비 등락 (만원)",
        data: deltasMan,
        yAxisID: "yDelta",
        backgroundColor: barColors.map(c => c.bg),
        borderColor: barColors.map(c => c.border),
        borderWidth: 1,
        barPercentage: 0.48,
        order: 3
      }
    ];
    if (!evalOnlyMode) {
      datasets.push({
        type: "line",
        label: "총 매입원금 (만원)",
        data: buySeries,
        yAxisID: "y",
        borderColor: ct.buyLine,
        borderDash: [5, 5],
        borderWidth: 1.6,
        pointRadius: 3.5,
        pointBackgroundColor: ct.buyLine,
        tension: 0.12,
        order: 2
      });
    }
    datasets.push({
      type: "line",
      label: "총 평가금액 (만원)",
      data: evalSeries,
      yAxisID: "y",
      borderColor: ct.linePrimary,
      backgroundColor: buildEvalFillGradient,
      borderWidth: 2.8,
      pointRadius: 5,
      pointHoverRadius: 7,
      pointBackgroundColor: ct.pointBorder,
      pointBorderColor: ct.linePrimary,
      pointBorderWidth: 2,
      fill: evalOnlyMode,
      tension: 0.18,
      order: 1
    });

    chartInstances.trajectory = new Chart(canvasEl, {
      data: {
        labels: weekRows.map(d => `${d.mmdd.replace("-", "/")} (${getKoreanWeekday(d.fullDate)})`),
        datasets
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: { labels: { color: ct.legend, font: { size: 11 } } },
          tooltip: {
            callbacks: {
              title(items) {
                if (!items || !items.length) return "";
                const row = weekRows[items[0].dataIndex];
                return `${row.fullDate} (${getKoreanWeekday(row.fullDate)})`;
              },
              label(ctx) {
                const idx = ctx.dataIndex;
                if (ctx.dataset.yAxisID === "yDelta") {
                  const pp = deltasPp[idx];
                  return `전일비: ${formatSignedMan(deltasMan[idx])} (${pp > 0 ? "+" : ""}${pp.toFixed(2)}%p)`;
                }
                return `${ctx.dataset.label}: ${Math.round(Number(ctx.parsed.y)).toLocaleString("ko-KR")}만원`;
              },
              afterBody(items) {
                if (!items || !items.length) return "";
                const row = weekRows[items[0].dataIndex];
                const pnlMan = Math.round(row.pnlKrw / 10000);
                return `매입 대비 손익: ${pnlMan > 0 ? "+" : ""}${pnlMan.toLocaleString("ko-KR")}만원 (${row.returnPct > 0 ? "+" : ""}${row.returnPct.toFixed(2)}%)`;
              }
            }
          }
        },
        scales: {
          x: { grid: commonGrid, ticks: { color: ct.tickStrong, font: { size: 11 } } },
          y: {
            position: "left",
            beginAtZero: false,
            min: bounds.yMin,
            max: bounds.yMax,
            grid: commonGrid,
            ticks: {
              color: ct.tick,
              font: { size: 11 },
              maxTicksLimit: 7,
              callback: v => `${Number(v).toLocaleString("ko-KR")}만`
            }
          },
          yDelta: {
            position: "right",
            suggestedMin: -Math.ceil(maxAbsDelta * 2.0),
            suggestedMax: Math.ceil(maxAbsDelta * 2.0),
            grid: { drawOnChartArea: false },
            ticks: {
              color: ct.tickMuted,
              font: { size: 10 },
              maxTicksLimit: 5,
              callback: v => `${v > 0 ? "+" : ""}${Math.round(v)}만`
            }
          }
        }
      }
    });
    return;
  }

  // ---------------------------------------------------------
  // MODE 1: 전체 (ALL — LONG-TERM AUTO-THINNED TRAJECTORY)
  // ---------------------------------------------------------
  if (titleEl) titleEl.innerText = "PORTFOLIO VALUE TRAJECTORY (전체 누적 · 매입원금 VS 평가금액)";
  if (dailySeries.length === 0) {
    renderTrajectorySummary([]);
    setTrajectoryEmptyState(true, "누적 추이 데이터가 없습니다", "첫 주식 리포트 스냅샷이 저장되면 전체 흐름이 표시됩니다.");
    return;
  }

  setTrajectoryEmptyState(false);
  const buySeries = dailySeries.map(d => d.buy);
  const evalSeries = dailySeries.map(d => d.eval);
  const activeVals = evalOnlyMode ? evalSeries : buySeries.concat(evalSeries);
  const bounds = computeTightYBounds(activeVals, evalOnlyMode, evalOnlyMode ? 20 : 40, evalOnlyMode ? 0.14 : 0.08, evalOnlyMode ? 5 : 10);

  const first = dailySeries[0];
  const last = dailySeries[dailySeries.length - 1];
  const totalEvalChange = last.eval - first.eval;
  const pointRad = dailySeries.length <= 20 ? 3.5 : (dailySeries.length <= 45 ? 2 : 0);
  const allLabels = dailySeries.map(d =>
    dailySeries.length > 60 ? d.fullDate.slice(0, 7) : `${d.fullDate.slice(2, 4)}.${d.fullDate.slice(5, 7)}.${d.fullDate.slice(8, 10)}`
  );

  renderTrajectorySummary([
    { k: "기간", v: `${first.fullDate} ~ ${last.fullDate} (${dailySeries.length}일)` },
    { k: "기간 평가 변동", v: formatSignedMan(totalEvalChange), cls: getKrChangeClass(totalEvalChange) },
    { k: "누적 손익", v: `${formatSignedMan(last.pnlKrw / 10000)} (${last.returnPct > 0 ? "+" : ""}${last.returnPct.toFixed(2)}%)`, cls: getKrChangeClass(last.pnlKrw) },
    { k: "고 / 저", v: `${Math.round(Math.max(...evalSeries)).toLocaleString("ko-KR")} / ${Math.round(Math.min(...evalSeries)).toLocaleString("ko-KR")}만` }
  ]);

  const trajDatasets = [];
  if (!evalOnlyMode) {
    trajDatasets.push({
      label: "총 매입원금 (만원)",
      data: buySeries,
      borderColor: ct.buyLine,
      borderDash: [5, 5],
      borderWidth: 1.8,
      pointRadius: pointRad,
      pointHoverRadius: 5,
      pointBackgroundColor: ct.buyLine,
      tension: 0.22
    });
  }
  trajDatasets.push({
    label: "총 평가금액 (만원)",
    data: evalSeries,
    borderColor: ct.linePrimary,
    backgroundColor: buildEvalFillGradient,
    borderWidth: 2.5,
    pointRadius: pointRad,
    pointHoverRadius: 6,
    pointBackgroundColor: ct.pointFill,
    pointBorderColor: ct.pointBorder,
    pointBorderWidth: 1,
    fill: true,
    tension: 0.24
  });

  chartInstances.trajectory = new Chart(canvasEl, {
    type: "line",
    data: { labels: allLabels, datasets: trajDatasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { labels: { color: ct.legend, font: { size: 11 } } },
        tooltip: {
          callbacks: {
            title(items) {
              if (!items || !items.length) return "";
              const row = dailySeries[items[0].dataIndex];
              return `${row.fullDate} (${getKoreanWeekday(row.fullDate)})`;
            },
            label(ctx) {
              const val = Number(ctx.parsed.y);
              if (!Number.isFinite(val)) return "";
              return `${ctx.dataset.label}: ${Math.round(val).toLocaleString("ko-KR")}만원`;
            },
            afterBody(items) {
              if (!items || !items.length) return "";
              const row = dailySeries[items[0].dataIndex];
              const diff = Math.round(row.eval - row.buy);
              return `평가손익: ${diff > 0 ? "+" : ""}${diff.toLocaleString("ko-KR")}만원 (${row.returnPct > 0 ? "+" : ""}${row.returnPct.toFixed(2)}%)`;
            }
          }
        }
      },
      scales: {
        x: {
          grid: commonGrid,
          ticks: { color: ct.tick, font: { size: 11 }, autoSkip: true, maxTicksLimit: 9 }
        },
        y: {
          beginAtZero: false,
          min: bounds.yMin,
          max: bounds.yMax,
          grid: commonGrid,
          ticks: {
            color: ct.tick,
            font: { size: 11 },
            maxTicksLimit: 8,
            callback: v => `${Number(v).toLocaleString("ko-KR")}만`
          }
        }
      }
    }
  });
}

function renderPortfolioCharts(snap, maxAbsPct = null) {
  Object.values(chartInstances).forEach(ch => ch && ch.destroy());
  chartInstances = {};

  lastRenderedPortfolioSnap = snap;
  lastRenderedMaxAbsPct = maxAbsPct;

  renderTrajectoryChart(snap, maxAbsPct);

  const holdings = snap.holdings || [];
  const scaleMax = (maxAbsPct && maxAbsPct > 0) ? maxAbsPct : computePortfolioMaxAbsPct(snap);

  const ct = getReportChartTheme();
  const commonGrid = { color: ct.grid };
  const commonTicks = { color: ct.tick, font: { size: 11 } };
  const monochromePalette = ct.donutPalette;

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
        borderColor: ct.donutBorder,
        borderWidth: 2
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: "right", labels: { color: ct.legend, font: { size: 11 } } },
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

window.addEventListener("bc-theme-change", () => {
  if (lastRenderedPortfolioSnap) {
    renderPortfolioCharts(lastRenderedPortfolioSnap, lastRenderedMaxAbsPct);
  }
});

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

// =========================================================
// LOCALHOST-ONLY PREVIEW FIXTURE (?preview_stock_demo=1)
// =========================================================
(function initLocalStockChartDemo() {
  const isLocal = ["localhost", "127.0.0.1"].includes(window.location.hostname);
  const qs = new URLSearchParams(window.location.search);
  if (!isLocal || qs.get("preview_stock_demo") !== "1") return;

  function buildDemoStockReports() {
    const dates = [
      "2026-10-12", "2026-10-14", "2026-10-16", "2026-10-19", "2026-10-21",
      "2026-10-23", "2026-10-26", "2026-10-28", "2026-10-30",
      "2026-11-02", "2026-11-04", "2026-11-06", "2026-11-09", "2026-11-11",
      "2026-11-13", "2026-11-16", "2026-11-18", "2026-11-20", "2026-11-23",
      "2026-11-25", "2026-11-27", "2026-11-30",
      "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-07",
      "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-14",
      "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"
    ];
    const evalsMan = [
      1680, 1705, 1692, 1730, 1748, 1720, 1765, 1790, 1775,
      1802, 1825, 1798, 1840, 1862, 1850, 1895, 1872, 1910, 1938, 1924, 1955, 1982,
      1995, 1974, 2012, 2038, 2020, 2055, 2084, 2068, 2102, 2126, 2098, 2135, 2162, 2188
    ];
    const buysMan = [
      1550, 1550, 1550, 1585, 1585, 1585, 1585, 1620, 1620,
      1620, 1655, 1655, 1655, 1655, 1690, 1690, 1690, 1690, 1725, 1725, 1725, 1760,
      1760, 1760, 1760, 1795, 1795, 1795, 1795, 1830, 1830, 1830, 1830, 1850, 1850, 1850
    ];

    return dates.map((d, idx) => {
      const buyKrw = buysMan[idx] * 10000;
      const evalKrw = evalsMan[idx] * 10000;
      const pnlKrw = evalKrw - buyKrw;
      const retPct = Number(((pnlKrw / buyKrw) * 100).toFixed(2));
      const usBuy = Math.round(buyKrw * 0.65);
      const usEval = Math.round(evalKrw * 0.67);
      const krBuy = buyKrw - usBuy;
      const krEval = evalKrw - usEval;
      return {
        report_key: `${d}_CLOSE`,
        report_date: d,
        session_slot: "CLOSE",
        headline: `[LOCAL DEMO] ${d} 포트폴리오 스냅샷`,
        strategy_action: "[A. 핵심 대응 전략]\n• 비중·매매 포지션: 단일 종목 40% 이하 원칙 유지\n→ 장기 적립식 흐름 지속 관찰",
        market_summary: `[1. 테스트 요약]\n• 총 평가금액 ${(evalKrw).toLocaleString("ko-KR")}원 (${retPct > 0 ? "+" : ""}${retPct.toFixed(2)}%)`,
        kiwoom_synced: true,
        generated_model: "gemini-4-hydrogen",
        updated_at: `${d}T07:00:00+09:00`,
        portfolio_snapshot: {
          usdkrw: 1384.5,
          total_buy_krw: buyKrw,
          total_eval_krw: evalKrw,
          total_pnl_krw: pnlKrw,
          total_return_pct: retPct,
          us_buy_krw: usBuy,
          us_eval_krw: usEval,
          us_return_pct: Number((((usEval - usBuy) / usBuy) * 100).toFixed(2)),
          kr_buy_krw: krBuy,
          kr_eval_krw: krEval,
          kr_return_pct: Number((((krEval - krBuy) / krBuy) * 100).toFixed(2)),
          holdings: [
            { ticker: "QLD", account_type: "US", currency: "USD", quantity: 50, unit_price_krw: 158000, avg_price_krw: 128000, buy_krw: 6400000, eval_krw: 7900000, pnl_krw: 1500000, return_pct: 23.44, weight_pct: 36.1 },
            { ticker: "GOOGL", account_type: "US", currency: "USD", quantity: 16, unit_price_krw: 268000, avg_price_krw: 222000, buy_krw: 3552000, eval_krw: 4288000, pnl_krw: 736000, return_pct: 20.72, weight_pct: 19.6 },
            { ticker: "JEPQ", account_type: "US", currency: "USD", quantity: 32, unit_price_krw: 77250, avg_price_krw: 70000, buy_krw: 2240000, eval_krw: 2472000, pnl_krw: 232000, return_pct: 10.36, weight_pct: 11.3 },
            { ticker: "TIGER 미국나스닥100", account_type: "KR_ISA", currency: "KRW", quantity: 50, unit_price_krw: 144400, avg_price_krw: 126160, buy_krw: 6308000, eval_krw: 7220000, pnl_krw: 912000, return_pct: 14.46, weight_pct: 33.0 }
          ],
          daily_picks: {
            daily_catalyst: "AI 인프라와 중소형 우주항공·로보틱스 섹터로 수급이 확산된 흐름입니다.",
            recommended_stocks: [
              { ticker: "MSFT", name: "Microsoft", market: "US", catalyst: "클라우드", reason: "AI 인프라 수요 견조 및 대형주 방어력 확보." },
              { ticker: "AVGO", name: "Broadcom", market: "US", catalyst: "커스텀칩", reason: "데이터센터 ASIC·네트워크 수주 모멘텀 지속." },
              { ticker: "RKLB", name: "Rocket Lab", market: "US", catalyst: "발사체 수주", reason: "중소형 우주항공 성장주 수주 잔고 확대 주목." },
              { ticker: "ALAB", name: "Astera Labs", market: "US", catalyst: "AI 인터커넥트", reason: "고속 연결칩 채택 확대에 따른 실적 탄력성." },
              { ticker: "277810", name: "레인보우로보틱스", market: "KR", catalyst: "로봇 수급", reason: "협동로봇·휴머노이드 모멘텀과 국내 성장주 순환매." }
            ],
            recommended_etfs: [
              { ticker: "SCHD", name: "Schwab US Dividend", market: "US", category: "배당성장", reason: "기술주 쏠림 완화 및 변동성 방어 역할." },
              { ticker: "TLT", name: "iShares 20+ Treasury", market: "US", category: "채권헤지", reason: "금리 하락 국면 포트폴리오 헤지 보완." },
              { ticker: "360750", name: "TIGER 미국S&P500", market: "KR", category: "코어지수", reason: "중개형 ISA 장기 분산 적립 비중 보강." }
            ]
          }
        }
      };
    }).reverse();
  }

  function buildDemoIntraday(dateStr) {
    const times = [
      "09:00", "09:15", "09:30", "10:00", "10:30", "11:00", "11:30",
      "12:00", "12:30", "13:00", "13:30", "14:00", "14:30", "15:15"
    ];
    const evalsMan = [
      2184, 2179, 2186, 2192, 2188, 2195, 2201,
      2198, 2204, 2210, 2206, 2214, 2218, 2221
    ];
    const buyKrw = 18500000;
    return times.map((hm, idx) => {
      const evalKrw = evalsMan[idx] * 10000;
      const pnlKrw = evalKrw - buyKrw;
      return {
        snapshot_date: dateStr,
        snapshot_at: `${dateStr}T${hm}:00+09:00`,
        snapshot_hm: hm,
        market_session: "KR_REGULAR",
        total_buy_krw: buyKrw,
        total_eval_krw: evalKrw,
        total_pnl_krw: pnlKrw,
        total_return_pct: Number(((pnlKrw / buyKrw) * 100).toFixed(2)),
        us_eval_krw: Math.round(evalKrw * 0.67),
        kr_eval_krw: evalKrw - Math.round(evalKrw * 0.67),
        usdkrw: Number((1384.2 + idx * 0.15).toFixed(2))
      };
    });
  }

  async function mountDemo() {
    isDemoStockMode = true;
    const today = typeof getTodayKST === "function" ? getTodayKST() : "2026-12-19";
    cachedStockReports = buildDemoStockReports();
    demoIntradaySnapshotsBackup = buildDemoIntraday(today);
    const startEmpty = qs.get("demo_intraday_empty") === "1";
    cachedIntradaySnapshots = startEmpty ? [] : [...demoIntradaySnapshotsBackup];
    if (startEmpty) trajectoryPeriod = "today";
    intradayFetchDate = today;
    trajectorySelectedMonth = "2026-12";

    window.__setDemoIntradayEmpty = (isEmpty) => {
      cachedIntradaySnapshots = isEmpty ? [] : [...demoIntradaySnapshotsBackup];
      trajectoryPeriod = "today";
      if (lastRenderedPortfolioSnap) {
        renderTrajectoryChart(lastRenderedPortfolioSnap, lastRenderedMaxAbsPct);
      }
    };

    if (typeof ensureChartJs === "function") {
      await ensureChartJs();
    }
    const navReport = document.getElementById("nav-report");
    if (navReport) navReport.style.display = "inline-block";
    document.querySelectorAll(".section").forEach(s => s.classList.remove("active"));
    const reportSec = document.getElementById("sec-report");
    if (reportSec) reportSec.classList.add("active");
    document.querySelectorAll(".report-subpanel").forEach(p => p.classList.remove("active"));
    const stocksPanel = document.getElementById("sub-stocks");
    if (stocksPanel) stocksPanel.classList.add("active");

    const selectEl = document.getElementById("stock-report-select");
    if (selectEl) {
      selectEl.innerHTML = cachedStockReports.map(r =>
        `<option value="${escapeHtml(r.report_key)}">${escapeHtml(r.report_date)} [장 마감]</option>`
      ).join("");
    }
    selectStockReport(cachedStockReports[0].report_key);
  }

  window.addEventListener("DOMContentLoaded", () => {
    setTimeout(() => { mountDemo().catch(err => console.error("[DEMO]", err)); }, 120);
  });
})();



// =========================================================
// LEGACY ARCHIVE TOGGLE & DAILY BRIEF VISUAL DASHBOARD (v2)
// =========================================================
function toggleLegacyReportArchive() {
  const nav = document.getElementById("legacy-archive-nav");
  const btn = document.getElementById("btn-toggle-legacy-archive");
  if (!nav || !btn) return;
  const opening = nav.style.display === "none" || !nav.style.display;
  nav.style.display = opening ? "flex" : "none";
  const span = btn.querySelector("span");
  if (span) span.textContent = opening ? "과거 일지 (ARCHIVE) ▴" : "과거 일지 (ARCHIVE) ▾";
}

async function renderMorningVisualDashboard(brief) {
  const host = document.getElementById("brief-visual-dashboard");
  if (!host) return;
  if (chartInstances.briefCommits) {
    try { chartInstances.briefCommits.destroy(); } catch (_) {}
    chartInstances.briefCommits = null;
  }

  let meta = null;
  try {
    const raw = String(brief && brief.market_summary || "").trim();
    if (raw.startsWith("{")) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.v === 2) meta = parsed;
    }
  } catch (_) {}

  if (!meta) {
    host.innerHTML = "";
    return;
  }

  const gh = meta.github_7d || { labels: [], counts: [], total_7d: 0, last_24h: 0 };
  const w = meta.weather || {};
  const pipes = Array.isArray(meta.pipeline_status) ? meta.pipeline_status : [];
  const actions = Array.isArray(meta.action_table) ? meta.action_table : [];
  const nc = meta.news_counts || {};
  const totalNews = Object.values(nc).reduce((a, b) => a + Number(b || 0), 0);

  const weatherVal = (w.min_c !== undefined && w.min_c !== null)
    ? `${w.min_c}° / ${w.max_c}°C`
    : "-";
  const weatherSub = (w.rain_pct !== undefined && w.rain_pct !== null)
    ? `강수 ${w.rain_pct}% · ${w.desc || ""}`
    : "기상 정보 없음";

  const activePipes = pipes.filter(p => String(p.status || "").toUpperCase() === "ACTIVE").length;
  const avgPct = pipes.length
    ? Math.round(pipes.reduce((s, p) => s + Number(p.progress_pct || 0), 0) / pipes.length)
    : 0;

  const kpiHtml = `
    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(170px, 1fr)); gap:10px; margin-bottom:14px;">
      <div style="border:1px solid var(--line); background:var(--bg); padding:12px 14px;">
        <div style="font-size:0.68rem; color:var(--muted); letter-spacing:0.08em;">24H COMMITS</div>
        <div style="font-size:1.35rem; font-weight:700; margin:4px 0 2px;">${gh.last_24h || 0} <span style="font-size:0.75rem; font-weight:400; color:var(--muted);">건</span></div>
        <div style="font-size:0.72rem; color:var(--muted);">최근 7일 합계 ${gh.total_7d || 0}건</div>
      </div>
      <div style="border:1px solid var(--line); background:var(--bg); padding:12px 14px;">
        <div style="font-size:0.68rem; color:var(--muted); letter-spacing:0.08em;">ACTIVE PIPELINES</div>
        <div style="font-size:1.35rem; font-weight:700; margin:4px 0 2px;">${activePipes} / ${pipes.length}</div>
        <div style="font-size:0.72rem; color:var(--muted);">평균 진행률 ${avgPct}%</div>
      </div>
      <div style="border:1px solid var(--line); background:var(--bg); padding:12px 14px;">
        <div style="font-size:0.68rem; color:var(--muted); letter-spacing:0.08em;">PYEONGTAEK WEATHER</div>
        <div style="font-size:1.25rem; font-weight:700; margin:4px 0 2px;">${escapeHtml(weatherVal)}</div>
        <div style="font-size:0.72rem; color:var(--muted);">${escapeHtml(weatherSub)}</div>
      </div>
      <div style="border:1px solid var(--line); background:var(--bg); padding:12px 14px;">
        <div style="font-size:0.68rem; color:var(--muted); letter-spacing:0.08em;">NEWS FEED POOL</div>
        <div style="font-size:1.35rem; font-weight:700; margin:4px 0 2px;">${totalNews} <span style="font-size:0.75rem; font-weight:400; color:var(--muted);">건 스캔</span></div>
        <div style="font-size:0.72rem; color:var(--muted);">경제·IT·정치·세계 큐레이션</div>
      </div>
    </div>
  `;

  const pipeRowsHtml = pipes.length
    ? pipes.map(p => {
        const pct = Math.max(0, Math.min(100, Number(p.progress_pct || 0)));
        const st = String(p.status || "ACTIVE").toUpperCase();
        const stColor = st === "DONE" ? "#9ee2b5" : (st === "HOLD" ? "#888" : "#ffffff");
        return `
          <div style="margin-bottom:10px;">
            <div style="display:flex; justify-content:space-between; align-items:center; font-size:0.76rem; margin-bottom:4px;">
              <span><strong>${escapeHtml(p.name || "")}</strong> <span style="font-size:0.66rem; border:1px solid var(--line); padding:1px 5px; margin-left:4px; color:${stColor};">${escapeHtml(st)}</span></span>
              <span style="color:var(--muted); font-variant-numeric:tabular-nums;">${pct}%</span>
            </div>
            <div style="height:5px; background:#1c1c1c; border:1px solid #2b2b2b; overflow:hidden;">
              <div style="height:100%; width:${pct}%; background:${st === "HOLD" ? "#555" : "#e6e6e6"};"></div>
            </div>
            <div style="font-size:0.71rem; color:var(--muted); margin-top:3px;">${escapeHtml(p.note || "")}</div>
          </div>
        `;
      }).join("")
    : `<div style="font-size:0.78rem; color:var(--muted);">파이프라인 데이터 없음</div>`;

  const actionRowsHtml = actions.length
    ? `
      <div class="brief-card" style="margin-top:14px;">
        <h3>00. TODAY PRIORITY ACTION MATRIX</h3>
        <div style="overflow-x:auto;">
          <table style="width:100%; border-collapse:collapse; font-size:0.8rem;">
            <thead>
              <tr style="border-bottom:1px solid var(--line); color:var(--muted); text-align:left; font-size:0.72rem; letter-spacing:0.06em;">
                <th style="padding:8px 10px; width:56px;">PRI</th>
                <th style="padding:8px 10px; width:150px;">PROJECT</th>
                <th style="padding:8px 10px;">ACTION ITEM</th>
                <th style="padding:8px 10px;">EXPECTED IMPACT</th>
              </tr>
            </thead>
            <tbody>
              ${actions.map(a => {
                const pri = String(a.priority || "P1").toUpperCase();
                const priStyle = pri === "P0"
                  ? "background:#fff; color:#000; font-weight:700;"
                  : "border:1px solid var(--line); color:#ddd;";
                return `
                  <tr style="border-bottom:1px solid #1e1e1e;">
                    <td style="padding:9px 10px;"><span style="display:inline-block; padding:1px 6px; font-size:0.7rem; ${priStyle}">${escapeHtml(pri)}</span></td>
                    <td style="padding:9px 10px; font-weight:600; white-space:nowrap;">${escapeHtml(a.project || "")}</td>
                    <td style="padding:9px 10px;">${escapeHtml(a.task || "")}</td>
                    <td style="padding:9px 10px; color:var(--muted);">${escapeHtml(a.impact || "")}</td>
                  </tr>
                `;
              }).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `
    : "";

  host.innerHTML = `
    ${kpiHtml}
    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(300px, 1fr)); gap:14px;">
      <div class="brief-card" style="margin:0;">
        <h3>7-DAY GITHUB COMMIT VELOCITY</h3>
        <div style="height:175px; position:relative;">
          <canvas id="chart-brief-commits"></canvas>
        </div>
      </div>
      <div class="brief-card" style="margin:0;">
        <h3>ACTIVE PIPELINE PROGRESS</h3>
        <div style="margin-top:6px;">${pipeRowsHtml}</div>
      </div>
    </div>
    ${actionRowsHtml}
  `;

  if (typeof ensureChartJs === "function") {
    try { await ensureChartJs(); } catch (_) {}
  }
  const canvas = document.getElementById("chart-brief-commits");
  if (canvas && typeof Chart !== "undefined") {
    chartInstances.briefCommits = new Chart(canvas.getContext("2d"), {
      type: "bar",
      data: {
        labels: gh.labels || [],
        datasets: [{
          label: "Commits",
          data: gh.counts || [],
          backgroundColor: (gh.counts || []).map((_, idx, arr) =>
            idx === arr.length - 1 ? "#ffffff" : "rgba(255,255,255,0.35)"
          ),
          borderColor: "#ffffff",
          borderWidth: 1,
          barPercentage: 0.55,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: {
            grid: { color: "rgba(255,255,255,0.06)" },
            ticks: { color: "#9a9a9a", font: { size: 11 } },
          },
          y: {
            beginAtZero: true,
            grid: { color: "rgba(255,255,255,0.08)" },
            ticks: { color: "#9a9a9a", precision: 0, font: { size: 11 } },
          },
        },
      },
    });
  }
}


// =========================================================
// HOURLY STOCK PULSE FEED + CONTRIBUTION + FX/US DUAL CHART
// =========================================================
function renderPnlContributionChart(snap) {
  const canvas = document.getElementById("chart-contribution");
  if (!canvas || typeof Chart === "undefined") return;
  if (chartInstances.contribution) {
    try { chartInstances.contribution.destroy(); } catch (_) {}
    chartInstances.contribution = null;
  }
  const holdings = (snap && Array.isArray(snap.holdings)) ? snap.holdings : [];
  if (!holdings.length) return;

  const sorted = [...holdings]
    .map(h => ({
      label: h.ticker || h.raw_ticker || "-",
      pnlMan: Number(((Number(h.pnl_krw || 0)) / 10000).toFixed(1)),
    }))
    .sort((a, b) => b.pnlMan - a.pnlMan);

  chartInstances.contribution = new Chart(canvas.getContext("2d"), {
    type: "bar",
    data: {
      labels: sorted.map(x => x.label),
      datasets: [{
        label: "누적 손익 (만원)",
        data: sorted.map(x => x.pnlMan),
        backgroundColor: sorted.map(x => x.pnlMan >= 0 ? "rgba(255,95,95,0.75)" : "rgba(102,166,255,0.75)"),
        borderColor: sorted.map(x => x.pnlMan >= 0 ? "#ff6b6b" : "#6ea8ff"),
        borderWidth: 1,
        barPercentage: 0.6,
      }],
    },
    options: {
      indexAxis: "y",
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: ctx => `${ctx.parsed.x >= 0 ? "+" : ""}${ctx.parsed.x} 만원`,
          },
        },
      },
      scales: {
        x: {
          grid: { color: "rgba(255,255,255,0.08)" },
          ticks: { color: "#9a9a9a", font: { size: 11 } },
        },
        y: {
          grid: { display: false },
          ticks: { color: "#d8d8d8", font: { size: 11 } },
        },
      },
    },
  });
}

function renderFxVsUsChart(rows) {
  const canvas = document.getElementById("chart-fx-us");
  const emptyEl = document.getElementById("fx-us-empty-state");
  if (!canvas || typeof Chart === "undefined") return;
  if (chartInstances.fxUs) {
    try { chartInstances.fxUs.destroy(); } catch (_) {}
    chartInstances.fxUs = null;
  }
  const valid = (Array.isArray(rows) ? rows : []).filter(r => r && r.snapshot_hm && (r.usdkrw || r.us_return_pct !== null));
  if (valid.length < 2) {
    if (emptyEl) {
      emptyEl.style.display = "flex";
      emptyEl.innerHTML = `<div style="text-align:center; color:var(--muted); font-size:0.76rem;">오늘 장중 스냅샷이 2건 이상 누적되면<br/>환율(USD/KRW) vs 해외계좌 수익률 추이가 표시됩니다.</div>`;
    }
    return;
  }
  if (emptyEl) emptyEl.style.display = "none";

  chartInstances.fxUs = new Chart(canvas.getContext("2d"), {
    type: "line",
    data: {
      labels: valid.map(r => r.snapshot_hm),
      datasets: [
        {
          label: "해외계좌 수익률 (%)",
          data: valid.map(r => r.us_return_pct !== undefined && r.us_return_pct !== null ? Number(r.us_return_pct) : null),
          borderColor: "#ffffff",
          backgroundColor: "rgba(255,255,255,0.08)",
          borderWidth: 2,
          tension: 0.25,
          yAxisID: "y",
          pointRadius: 3,
        },
        {
          label: "USD/KRW 환율",
          data: valid.map(r => (r.usdkrw && Number(r.usdkrw) > 500) ? Number(r.usdkrw) : null),
          borderColor: "#8a8a8a",
          borderDash: [4, 4],
          borderWidth: 1.5,
          tension: 0.25,
          yAxisID: "y1",
          pointRadius: 2,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { labels: { color: "#b5b5b5", font: { size: 11 } } },
      },
      scales: {
        x: {
          grid: { color: "rgba(255,255,255,0.05)" },
          ticks: { color: "#9a9a9a", font: { size: 11 } },
        },
        y: {
          type: "linear",
          position: "left",
          grid: { color: "rgba(255,255,255,0.08)" },
          ticks: { color: "#e6e6e6", font: { size: 11 }, callback: v => `${v}%` },
        },
        y1: {
          type: "linear",
          position: "right",
          grid: { drawOnChartArea: false },
          ticks: { color: "#8a8a8a", font: { size: 11 }, callback: v => `${v}원` },
        },
      },
    },
  });
}

function renderStockHourlyPulsePanel(rows) {
  const host = document.getElementById("stock-hourly-pulse-feed");
  if (!host) return;
  const pulses = [];
  (Array.isArray(rows) ? rows : []).forEach(r => {
    const arr = Array.isArray(r.holdings_json) ? r.holdings_json : [];
    const p = arr.find(x => x && x._pulse);
    if (p) {
      pulses.push({
        hm: p.hm || r.snapshot_hm || "-",
        session: p.session || r.market_session || "",
        headline: p.headline || "",
        summary: p.summary || "",
        focus: p.focus_ticker || "",
        signal: String(p.signal || "NEUTRAL").toUpperCase(),
        evalKrw: r.total_eval_krw,
        retPct: r.total_return_pct,
        deltaTxt: p.delta_txt || "",
      });
    }
  });

  if (!pulses.length) {
    host.style.display = "none";
    return;
  }

  host.style.display = "block";
  const itemsHtml = [...pulses].reverse().map(p => {
    const sigColor = p.signal === "BULL" ? "#ff7a7a" : (p.signal === "BEAR" ? "#7ab3ff" : "#aaaaaa");
    return `
      <div style="border-top:1px solid #222; padding:10px 0;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:4px;">
          <div style="display:flex; align-items:center; gap:8px;">
            <strong style="font-variant-numeric:tabular-nums;">${escapeHtml(p.hm)} KST</strong>
            <span style="font-size:0.68rem; border:1px solid var(--line); padding:1px 6px; color:${sigColor};">${escapeHtml(p.signal)}</span>
            ${p.focus ? `<span style="font-size:0.7rem; color:var(--muted);">FOCUS: ${escapeHtml(p.focus)}</span>` : ""}
          </div>
          <span style="font-size:0.74rem; color:var(--muted); font-variant-numeric:tabular-nums;">
            ${p.evalKrw ? `${Number(p.evalKrw).toLocaleString()}원 (${Number(p.retPct || 0) >= 0 ? "+" : ""}${p.retPct}%)` : ""}
          </span>
        </div>
        <div style="font-size:0.84rem; font-weight:600; margin-bottom:3px;">${escapeHtml(p.headline)}</div>
        <div style="font-size:0.78rem; color:#b8b8b8; line-height:1.5;">${escapeHtml(p.summary)}</div>
        ${p.deltaTxt ? `<div style="font-size:0.71rem; color:var(--muted); margin-top:3px;">${escapeHtml(p.deltaTxt)}</div>` : ""}
      </div>
    `;
  }).join("");

  host.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
      <h3 style="margin:0;">HOURLY MARKET PULSE TIMELINE (오늘 장중 실시간 피드 · ${pulses.length}건)</h3>
    </div>
    <div>${itemsHtml}</div>
  `;
}

if (typeof renderPortfolioCharts === "function") {
  const _origRenderPortfolioCharts = renderPortfolioCharts;
  renderPortfolioCharts = function(snap, maxAbsPct = null) {
    _origRenderPortfolioCharts(snap, maxAbsPct);
    renderPnlContributionChart(snap);
    renderFxVsUsChart(cachedIntradaySnapshots);
    renderStockHourlyPulsePanel(cachedIntradaySnapshots);
  };
}

if (typeof loadTodayIntradaySnapshots === "function") {
  const _origLoadTodayIntradaySnapshots = loadTodayIntradaySnapshots;
  loadTodayIntradaySnapshots = async function(targetDate = null) {
    const rows = await _origLoadTodayIntradaySnapshots(targetDate);
    renderFxVsUsChart(rows);
    renderStockHourlyPulsePanel(rows);
    return rows;
  };
}


// =========================================================
// DEDICATED 02. LIVE PULSE FULL-PAGE VIEW
// =========================================================
renderStockHourlyPulsePanel = function(rows) {
  const host = document.getElementById("stock-hourly-pulse-feed");
  if (!host) return;
  const pulses = [];
  (Array.isArray(rows) ? rows : []).forEach(r => {
    const arr = Array.isArray(r.holdings_json) ? r.holdings_json : [];
    const p = arr.find(x => x && x._pulse);
    if (p) pulses.push({ ...p, hm: p.hm || r.snapshot_hm });
  });
  if (!pulses.length) {
    host.style.display = "none";
    return;
  }
  const last = pulses[pulses.length - 1];
  host.style.display = "block";
  host.innerHTML = `
    <div style="border:1px solid var(--line); background:#0a0a0a; padding:12px 16px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
      <div style="font-size:0.82rem;">
        <span style="display:inline-block; background:#fff; color:#000; font-size:0.66rem; font-weight:700; padding:1px 6px; margin-right:8px;">LIVE ${escapeHtml(last.hm || "")}</span>
        <strong>${escapeHtml(last.headline || "최신 실시간 분석 도착")}</strong>
      </div>
      <button type="button" class="btn-outline" onclick="switchReportSubTab('livepulse')">실시간 분석 풀페이지 열기 →</button>
    </div>
  `;
};

async function loadLivePulseView(dateOverride = null) {
  if (!currentUser || currentUser.email !== ADMIN_EMAIL || typeof sb === "undefined" || !sb) return;
  const picker = document.getElementById("livepulse-date-picker");
  let targetDate = dateOverride || (picker && picker.value) || getTodayKST();
  if (picker && !picker.value) picker.value = targetDate;

  const headEl = document.getElementById("livepulse-headline");
  if (headEl) headEl.textContent = "실시간 장중 데이터 불러오는 중...";

  let rows = [];
  try {
    const { data } = await sb
      .from("stock_intraday_snapshots")
      .select("snapshot_date,snapshot_at,snapshot_hm,market_session,total_buy_krw,total_eval_krw,total_pnl_krw,total_return_pct,us_eval_krw,us_return_pct,kr_eval_krw,kr_return_pct,usdkrw,holdings_json")
      .eq("snapshot_date", targetDate)
      .order("snapshot_at", { ascending: true });
    rows = Array.isArray(data) ? data : [];

    // 선택한 날짜(기본 오늘)에 아직 데이터가 없으면 가장 최근 스냅샷 날짜로 자동 폴백
    if (!rows.length && !dateOverride) {
      const { data: latestRow } = await sb
        .from("stock_intraday_snapshots")
        .select("snapshot_date")
        .order("snapshot_date", { ascending: false })
        .limit(1);
      if (latestRow && latestRow[0] && latestRow[0].snapshot_date) {
        targetDate = latestRow[0].snapshot_date;
        if (picker) picker.value = targetDate;
        const { data: fbData } = await sb
          .from("stock_intraday_snapshots")
          .select("snapshot_date,snapshot_at,snapshot_hm,market_session,total_buy_krw,total_eval_krw,total_pnl_krw,total_return_pct,us_eval_krw,us_return_pct,kr_eval_krw,kr_return_pct,usdkrw,holdings_json")
          .eq("snapshot_date", targetDate)
          .order("snapshot_at", { ascending: true });
        rows = Array.isArray(fbData) ? fbData : [];
      }
    }
  } catch (e) {
    console.warn("loadLivePulseView failed:", e);
  }

  await renderLivePulseDashboard(rows, targetDate);
}

async function renderLivePulseDashboard(rows, targetDate) {
  const headEl = document.getElementById("livepulse-headline");
  const metaEl = document.getElementById("livepulse-meta");
  const kpiEl = document.getElementById("livepulse-kpi-grid");
  const deepEl = document.getElementById("livepulse-deep-analysis");
  const listEl = document.getElementById("livepulse-timeline-list");

  if (!rows.length) {
    if (headEl) headEl.textContent = `${targetDate} 실시간 분석 기록 없음`;
    if (metaEl) metaEl.textContent = "한국장(09~15시) · 미국장(23~06시) 매시 정각 자동 수집됩니다.";
    if (kpiEl) kpiEl.innerHTML = "";
    if (deepEl) deepEl.innerHTML = `<div class="brief-card"><div class="brief-text">선택한 날짜에 저장된 실시간 펄스 데이터가 없습니다.</div></div>`;
    if (listEl) listEl.innerHTML = `<div style="font-size:0.8rem; color:var(--muted);">기록 없음</div>`;
    return;
  }

  const latest = rows[rows.length - 1];
  const prev = rows.length >= 2 ? rows[rows.length - 2] : null;
  const pulses = [];
  rows.forEach(r => {
    const arr = Array.isArray(r.holdings_json) ? r.holdings_json : [];
    const p = arr.find(x => x && x._pulse);
    if (p) pulses.push({ row: r, p });
  });
  const latestPulseWrap = pulses.length ? pulses[pulses.length - 1] : null;
  const lp = latestPulseWrap ? latestPulseWrap.p : null;

  const sig = String((lp && lp.signal) || "NEUTRAL").toUpperCase();
  const sigColor = sig === "BULL" ? "#ff7a7a" : (sig === "BEAR" ? "#7ab3ff" : "#aaaaaa");
  const modelTag = (lp && lp.model)
    ? `<span class="tool-chip" style="margin-left:8px; font-weight:400;">MODEL : ${escapeHtml(String(lp.model).toUpperCase())}</span>`
    : "";

  if (headEl) {
    headEl.innerHTML = `<span style="display:inline-block; border:1px solid ${sigColor}; color:${sigColor}; font-size:0.7rem; padding:1px 6px; margin-right:8px; vertical-align:middle;">${escapeHtml(sig)}</span>${escapeHtml((lp && lp.headline) || `${targetDate} ${latest.snapshot_hm} 실시간 스냅샷`)}${modelTag}`;
  }
  if (metaEl) {
    metaEl.textContent = `DATE : ${targetDate} · LATEST : ${latest.snapshot_hm} KST [${latest.market_session || "-"}] · 누적 스냅샷 ${rows.length}건 / AI 펄스 ${pulses.length}건`;
  }

  // KPI 4종
  const evalKrw = Number(latest.total_eval_krw || 0);
  const pnlKrw = Number(latest.total_pnl_krw || 0);
  const retPct = Number(latest.total_return_pct || 0);
  const dEval = prev ? evalKrw - Number(prev.total_eval_krw || 0) : 0;
  const dRet = prev ? retPct - Number(prev.total_return_pct || 0) : 0;
  const fxVal = (latest.usdkrw && Number(latest.usdkrw) > 500) ? `${Number(latest.usdkrw).toLocaleString()}원` : "-";
  const pnlColor = pnlKrw >= 0 ? "#ff7a7a" : "#7ab3ff";
  const dColor = dEval >= 0 ? "#ff7a7a" : "#7ab3ff";

  if (kpiEl) {
    kpiEl.innerHTML = `
      <div class="kpi-card">
        <div class="kpi-label">LIVE TOTAL VALUE</div>
        <div class="kpi-value">${evalKrw.toLocaleString()}원</div>
        <div class="kpi-sub">매입원금 ${Number(latest.total_buy_krw || 0).toLocaleString()}원</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">1H DELTA (직전 대비)</div>
        <div class="kpi-value" style="color:${dColor};">${prev ? `${dEval >= 0 ? "+" : ""}${dEval.toLocaleString()}원` : "-"}</div>
        <div class="kpi-sub">${prev ? `${prev.snapshot_hm} 대비 ${dRet >= 0 ? "+" : ""}${dRet.toFixed(2)}%p` : "오늘 첫 스냅샷"}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">TOTAL PNL &amp; RETURN</div>
        <div class="kpi-value" style="color:${pnlColor};">${pnlKrw >= 0 ? "+" : ""}${pnlKrw.toLocaleString()}원</div>
        <div class="kpi-sub">누적 수익률 ${retPct >= 0 ? "+" : ""}${retPct.toFixed(2)}%</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">LIVE USD / KRW</div>
        <div class="kpi-value">${escapeHtml(fxVal)}</div>
        <div class="kpi-sub">US ${Number(latest.us_return_pct || 0) >= 0 ? "+" : ""}${Number(latest.us_return_pct || 0).toFixed(2)}% · KR ${Number(latest.kr_return_pct || 0) >= 0 ? "+" : ""}${Number(latest.kr_return_pct || 0).toFixed(2)}%</div>
      </div>
    `;
  }

  // 심층 3단 분석 카드
  if (deepEl) {
    if (lp) {
      const flowTxt = lp.market_flow || lp.summary || "데이터 없음";
      const impactTxt = lp.holdings_impact || "다음 매시간 펄스부터 보유 종목별 심층 영향 분석이 표시됩니다.";
      const checkTxt = lp.next_checkpoint || "다음 매시간 펄스부터 향후 1~2시간 핵심 체크포인트가 표시됩니다.";
      deepEl.innerHTML = `
        <div class="brief-card">
          <h3>01. MARKET &amp; FX FLOW (현재 장세 · 환율 흐름) ${lp.focus_ticker ? `<span class="tool-chip" style="margin-left:8px;">FOCUS : ${escapeHtml(lp.focus_ticker)}</span>` : ""}</h3>
          ${lp.macro_line ? `<div style="font-size:0.75rem; color:var(--muted); margin-bottom:10px; border-bottom:1px solid #1f1f1f; padding-bottom:8px;">${escapeHtml(lp.macro_line)}</div>` : ""}
          <div class="brief-text">${formatReportText(flowTxt)}</div>
        </div>
        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(300px, 1fr)); gap:14px;">
          <div class="brief-card" style="margin:0;">
            <h3>02. PORTFOLIO IMPACT (보유 종목 실시간 영향)</h3>
            <div class="brief-text">${formatReportText(impactTxt)}</div>
          </div>
          <div class="brief-card" style="margin:0;">
            <h3>03. NEXT 1~2H CHECKPOINT (단기 대응 가이드)</h3>
            <div class="brief-text">${formatReportText(checkTxt)}</div>
          </div>
        </div>
      `;
    } else {
      deepEl.innerHTML = `<div class="brief-card"><h3>LIVE SNAPSHOT ONLY</h3><div class="brief-text">시세 스냅샷만 수집된 상태입니다. 매시 정각 AI 펄스가 실행되면 3단 심층 분석이 표시됩니다.</div></div>`;
    }
  }

  // 차트 3종 렌더링
  if (typeof ensureChartJs === "function") {
    try { await ensureChartJs(); } catch (_) {}
  }
  if (typeof Chart !== "undefined") {
    // 1) 장중 평가 추이
    ["livepulseEval", "livepulseFx", "livepulseContrib"].forEach(k => {
      if (chartInstances[k]) { try { chartInstances[k].destroy(); } catch (_) {} chartInstances[k] = null; }
    });

    const evalCanvas = document.getElementById("chart-livepulse-eval");
    const evalEmpty = document.getElementById("livepulse-eval-empty");
    if (evalCanvas) {
      if (rows.length < 2) {
        if (evalEmpty) { evalEmpty.style.display = "flex"; evalEmpty.innerHTML = `<div style="color:var(--muted); font-size:0.78rem;">스냅샷 2건 이상 누적 시 장중 평가 곡선이 표시됩니다.</div>`; }
      } else {
        if (evalEmpty) evalEmpty.style.display = "none";
        chartInstances.livepulseEval = new Chart(evalCanvas.getContext("2d"), {
          type: "line",
          data: {
            labels: rows.map(r => r.snapshot_hm),
            datasets: [{
              label: "총 평가금액 (만원)",
              data: rows.map(r => Number((Number(r.total_eval_krw || 0) / 10000).toFixed(1))),
              borderColor: "#ffffff",
              backgroundColor: "rgba(255,255,255,0.08)",
              fill: true,
              borderWidth: 2,
              tension: 0.25,
              pointRadius: 3,
            }],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
              x: { grid: { color: "rgba(255,255,255,0.05)" }, ticks: { color: "#9a9a9a" } },
              y: { grid: { color: "rgba(255,255,255,0.08)" }, ticks: { color: "#d8d8d8", callback: v => `${v}만` } },
            },
          },
        });
      }
    }

    // 2) 실시간 환율 vs 해외수익률 (500원 이상 유효 환율만 사용)
    const fxCanvas = document.getElementById("chart-livepulse-fx");
    const fxEmpty = document.getElementById("livepulse-fx-empty");
    const fxValid = rows.filter(r => r.snapshot_hm && (Number(r.usdkrw || 0) > 500 || r.us_return_pct !== null));
    if (fxCanvas) {
      if (fxValid.length < 2) {
        if (fxEmpty) { fxEmpty.style.display = "flex"; fxEmpty.innerHTML = `<div style="color:var(--muted); font-size:0.78rem;">스냅샷 2건 이상 누적 시 표시됩니다.</div>`; }
      } else {
        if (fxEmpty) fxEmpty.style.display = "none";
        chartInstances.livepulseFx = new Chart(fxCanvas.getContext("2d"), {
          type: "line",
          data: {
            labels: fxValid.map(r => r.snapshot_hm),
            datasets: [
              {
                label: "해외계좌 수익률 (%)",
                data: fxValid.map(r => r.us_return_pct !== null && r.us_return_pct !== undefined ? Number(r.us_return_pct) : null),
                borderColor: "#ffffff",
                borderWidth: 2,
                tension: 0.25,
                yAxisID: "y",
                pointRadius: 3,
              },
              {
                label: "USD/KRW 환율",
                data: fxValid.map(r => Number(r.usdkrw || 0) > 500 ? Number(r.usdkrw) : null),
                borderColor: "#9a9a9a",
                borderDash: [4, 4],
                borderWidth: 1.5,
                tension: 0.25,
                yAxisID: "y1",
                pointRadius: 2,
                spanGaps: true,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: "index", intersect: false },
            plugins: { legend: { labels: { color: "#b5b5b5", font: { size: 11 } } } },
            scales: {
              x: { grid: { color: "rgba(255,255,255,0.05)" }, ticks: { color: "#9a9a9a" } },
              y: { type: "linear", position: "left", grid: { color: "rgba(255,255,255,0.08)" }, ticks: { color: "#e6e6e6", callback: v => `${v}%` } },
              y1: { type: "linear", position: "right", grid: { drawOnChartArea: false }, ticks: { color: "#8a8a8a", callback: v => `${v}원` } },
            },
          },
        });
      }
    }

    // 3) 종목별 실시간 손익 기여
    const cCanvas = document.getElementById("chart-livepulse-contrib");
    const cleanH = (Array.isArray(latest.holdings_json) ? latest.holdings_json : []).filter(x => x && !x._pulse);
    if (cCanvas && cleanH.length) {
      const sorted = [...cleanH]
        .map(h => ({ label: h.ticker || h.raw_ticker || "-", pnlMan: Number((Number(h.pnl_krw || 0) / 10000).toFixed(1)) }))
        .sort((a, b) => b.pnlMan - a.pnlMan);
      chartInstances.livepulseContrib = new Chart(cCanvas.getContext("2d"), {
        type: "bar",
        data: {
          labels: sorted.map(x => x.label),
          datasets: [{
            label: "누적 손익 (만원)",
            data: sorted.map(x => x.pnlMan),
            backgroundColor: sorted.map(x => x.pnlMan >= 0 ? "rgba(255,95,95,0.75)" : "rgba(102,166,255,0.75)"),
            borderColor: sorted.map(x => x.pnlMan >= 0 ? "#ff6b6b" : "#6ea8ff"),
            borderWidth: 1,
            barPercentage: 0.6,
          }],
        },
        options: {
          indexAxis: "y",
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { grid: { color: "rgba(255,255,255,0.08)" }, ticks: { color: "#9a9a9a" } },
            y: { grid: { display: false }, ticks: { color: "#d8d8d8" } },
          },
        },
      });
    }
  }

  // 전체 타임라인 로그
  if (listEl) {
    if (!pulses.length) {
      listEl.innerHTML = `<div style="font-size:0.8rem; color:var(--muted);">아직 생성된 AI 펄스 타임라인이 없습니다.</div>`;
    } else {
      listEl.innerHTML = [...pulses].reverse().map(({ row, p }) => {
        const s = String(p.signal || "NEUTRAL").toUpperCase();
        const sc = s === "BULL" ? "#ff7a7a" : (s === "BEAR" ? "#7ab3ff" : "#aaa");
        return `
          <div style="border-top:1px solid #222; padding:12px 0;">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:5px;">
              <div style="display:flex; align-items:center; gap:8px;">
                <strong style="font-variant-numeric:tabular-nums;">${escapeHtml(p.hm || row.snapshot_hm)} KST</strong>
                <span style="font-size:0.68rem; border:1px solid ${sc}; color:${sc}; padding:1px 6px;">${escapeHtml(s)}</span>
                ${p.focus_ticker ? `<span style="font-size:0.72rem; color:var(--muted);">FOCUS: ${escapeHtml(p.focus_ticker)}</span>` : ""}
              </div>
              <span style="font-size:0.75rem; color:var(--muted); font-variant-numeric:tabular-nums;">${Number(row.total_eval_krw || 0).toLocaleString()}원 (${Number(row.total_return_pct || 0) >= 0 ? "+" : ""}${row.total_return_pct}%)</span>
            </div>
            <div style="font-size:0.86rem; font-weight:700; margin-bottom:4px;">${escapeHtml(p.headline || "")}</div>
            <div style="font-size:0.8rem; color:#c8c8c8; line-height:1.55;">${escapeHtml(p.market_flow || p.summary || "")}</div>
            ${p.holdings_impact ? `<div style="font-size:0.78rem; color:#a8a8a8; margin-top:4px; line-height:1.5;">• 종목 영향: ${escapeHtml(p.holdings_impact)}</div>` : ""}
            ${p.next_checkpoint ? `<div style="font-size:0.78rem; color:#9a9a9a; margin-top:3px; line-height:1.5;">→ 체크포인트: ${escapeHtml(p.next_checkpoint)}</div>` : ""}
          </div>
        `;
      }).join("");
    }
  }
}

if (typeof switchReportSubTab === "function") {
  const _origSwitchReportSubTab = switchReportSubTab;
  switchReportSubTab = function(subName) {
    _origSwitchReportSubTab(subName);
    if (subName === "livepulse") {
      loadLivePulseView();
    }
  };
}
