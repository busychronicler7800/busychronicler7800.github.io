// =========================================================
// 1. SUPABASE & CONSTANTS CONFIGURATION
// =========================================================
const SUPABASE_URL = "https://busychronicler7800-github-io-delta.vercel.app";
const SUPABASE_ANON_KEY = "sb_publishable_A3BcYO4bYJZGBbKmFivEaw_vTQqYIae";
const ADMIN_EMAIL = "kangsihoo0530@gmail.com";

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
window.__bcSupabase = sb;
let currentUser = null;
let currentUserProfile = null;
let currentReportSubTab = "stocks";
let cachedArchives = [];
let cooldownInterval = null;

// Archive UI states
let currentArchiveCategory = "ALL";
let currentArchiveSort = "desc";
let archiveCardSlideIdx = {};
let lightboxState = { images: [], index: 0, title: "", meta: "", desc: "" };

// Bio live telemetry state
const bioTelemetry = {
  archives: null,
  guestbook: null,
  visitsTotal: null
};
let bioClockTimer = null;

const ARCHIVE_CATEGORY_META = {
  TRAVEL:     { label: "여행",          tag: "TRAVEL" },
  EXHIBITION: { label: "전시회",        tag: "EXHIBITION" },
  STUDY:      { label: "공부·물리치료", tag: "STUDY" },
  WORK:       { label: "3D·작업",       tag: "WORK" },
  DAILY:      { label: "일상",          tag: "DAILY" }
};

const BADGE_CATALOG = [
  { code: "guest",     label: "GUEST",       desc: "기본 제공 배지" },
  { code: "chronicle", label: "OBSERVER",    desc: "기본 제공 배지" },
  { code: "visit_3",   label: "VISITOR III", desc: "서로 다른 날 3회 접속" },
  { code: "visit_10",  label: "REGULAR",     desc: "서로 다른 날 10회 접속" },
  { code: "scribe_1",  label: "FIRST LOG",   desc: "방명록 첫 글 작성" },
  { code: "admin",     label: "ARCHITECT",   desc: "관리자 전용 배지" }
];

function getTodayKST() {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

function getYesterdayKST() {
  return new Date(Date.now() + 9 * 3600 * 1000 - 24 * 3600 * 1000).toISOString().slice(0, 10);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// =========================================================
// BIO LIVE TELEMETRY & CONNECT HELPERS
// =========================================================
function updateBioTelemetry() {
  const arcEl = document.getElementById("bio-stat-archives");
  const gbEl = document.getElementById("bio-stat-guestbook");
  const visEl = document.getElementById("bio-stat-visits");

  if (arcEl && bioTelemetry.archives !== null) {
    arcEl.innerText = `${bioTelemetry.archives.toLocaleString("ko-KR")} ENTRIES`;
  }
  if (gbEl && bioTelemetry.guestbook !== null) {
    gbEl.innerText = `${bioTelemetry.guestbook.toLocaleString("ko-KR")} LOGS`;
  }
  if (visEl && bioTelemetry.visitsTotal !== null) {
    visEl.innerText = bioTelemetry.visitsTotal.toLocaleString("ko-KR");
  }
}

function startBioLiveClock() {
  const renderClock = () => {
    const el = document.getElementById("bio-live-clock");
    if (!el) return;
    const kstIso = new Date(Date.now() + 9 * 3600 * 1000).toISOString();
    el.innerText = `${kstIso.slice(0, 10)} ${kstIso.slice(11, 19)}`;
  };
  renderClock();
  if (bioClockTimer) clearInterval(bioClockTimer);
  bioClockTimer = setInterval(renderClock, 1000);
}

async function copyBioEmail() {
  const msgEl = document.getElementById("bio-copy-msg");
  const btnEl = document.getElementById("btn-bio-copy-email");
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(ADMIN_EMAIL);
    } else {
      const ta = document.createElement("textarea");
      ta.value = ADMIN_EMAIL;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    if (btnEl) btnEl.innerText = "COPIED ✓";
    if (msgEl) msgEl.innerText = "이메일 주소가 클립보드에 복사되었습니다.";
    setTimeout(() => {
      if (btnEl) btnEl.innerText = `COPY EMAIL (${ADMIN_EMAIL})`;
      if (msgEl) msgEl.innerText = "";
    }, 2200);
  } catch (e) {
    if (msgEl) msgEl.innerText = `복사 실패 — 직접 복사: ${ADMIN_EMAIL}`;
  }
}

// =========================================================
// SITE VISITOR COUNTER (BOT-FILTERED TODAY / TOTAL)
// =========================================================
function isLikelyBotVisitor() {
  const ua = (navigator.userAgent || "").toLowerCase();
  if (navigator.webdriver) return true;
  if (!ua) return true;
  return /bot|crawl|spider|slurp|mediapartners|headless|lighthouse|pingdom|uptime|kakaotalk|facebookexternalhit|twitterbot|slackbot|discordbot|whatsapp|telegrambot|preview|curl|wget|python-requests/.test(ua);
}

async function trackAndRenderSiteVisits() {
  const counterEl = document.getElementById("footer-visit-counter");
  if (!counterEl) return;

  const today = getTodayKST();
  const storageKey = "bc7800_last_visit_kst";
  const alreadyCountedToday =
    localStorage.getItem(storageKey) === today ||
    sessionStorage.getItem(storageKey) === today;
  const isBot = isLikelyBotVisitor();

  const renderCount = row => {
    if (!row) return;
    const todayNum = Number(row.today_count || 0);
    const totalNum = Number(row.total_count || 0);
    counterEl.innerText = `TODAY ${todayNum.toLocaleString("ko-KR")} · TOTAL ${totalNum.toLocaleString("ko-KR")}`;
    bioTelemetry.visitsTotal = totalNum;
    updateBioTelemetry();
  };

  try {
    if (isBot || alreadyCountedToday) {
      const { data, error } = await sb.rpc("get_site_visits");
      if (!error) renderCount(Array.isArray(data) ? data[0] : data);
      return;
    }

    setTimeout(async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const { data, error } = await sb.rpc("increment_site_visit");
        if (error) {
          console.error("Visit counter error:", error.message);
          return;
        }
        const row = Array.isArray(data) ? data[0] : data;
        if (row) {
          localStorage.setItem(storageKey, today);
          sessionStorage.setItem(storageKey, today);
          renderCount(row);
        }
      } catch (e) {
        console.error("Visit counter increment exception:", e);
      }
    }, 1500);
  } catch (e) {
    console.error("Visit counter exception:", e);
  }
}

// =========================================================
// 1B. ON-DEMAND LAZY LOADERS (NON-LANDING HEAVY ASSETS)
// =========================================================
const __scriptLoadCache = new Map();
const __styleLoadCache = new Map();

function loadScriptOnce(src) {
  if (__scriptLoadCache.has(src)) return __scriptLoadCache.get(src);
  const p = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.async = false;
    s.onload = () => resolve();
    s.onerror = () => {
      __scriptLoadCache.delete(src);
      reject(new Error(`Failed to load script: ${src}`));
    };
    document.head.appendChild(s);
  });
  __scriptLoadCache.set(src, p);
  return p;
}

function loadStylesheetOnce(href) {
  if (__styleLoadCache.has(href)) return __styleLoadCache.get(href);
  const p = new Promise((resolve, reject) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    link.onload = () => resolve();
    link.onerror = () => {
      __styleLoadCache.delete(href);
      reject(new Error(`Failed to load stylesheet: ${href}`));
    };
    document.head.appendChild(link);
  });
  __styleLoadCache.set(href, p);
  return p;
}

let __sculptureInitPromise = null;
function ensureSculptureEngine() {
  if (window.__sculptureEngineInitialized) return Promise.resolve();
  if (__sculptureInitPromise) return __sculptureInitPromise;
  __sculptureInitPromise = (async () => {
    if (typeof window.THREE === "undefined") {
      await loadScriptOnce("https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js");
    }
    if (typeof window.initAnatomyEngine !== "function") {
      await loadScriptOnce("js/sculpture.js?v=2r");
    }
    if (!window.__sculptureEngineInitialized && typeof window.initAnatomyEngine === "function") {
      window.initAnatomyEngine();
      window.__sculptureEngineInitialized = true;
    }
    if (typeof window.resizeAnatomyViewport === "function") {
      window.resizeAnatomyViewport();
    }
  })().catch((err) => {
    __sculptureInitPromise = null;
    throw err;
  });
  return __sculptureInitPromise;
}

function ensureChartJs() {
  if (typeof window.Chart !== "undefined") return Promise.resolve();
  return loadScriptOnce("https://cdn.jsdelivr.net/npm/chart.js");
}

function ensureLeaflet() {
  if (typeof window.L !== "undefined") return Promise.resolve();
  return Promise.all([
    loadStylesheetOnce("https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"),
    loadScriptOnce("https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"),
  ]);
}

// =========================================================
// 2. NAVIGATION & REPORT SUB-TABS
// =========================================================
function switchTab(tabName) {
  if ((tabName === "report" || tabName === "footprints") && (!currentUser || currentUser.email !== ADMIN_EMAIL)) {
    tabName = "anatomy3d";
  }

  document.querySelectorAll(".section").forEach(sec => sec.classList.remove("active"));
  document.querySelectorAll(".nav-btn").forEach(btn => btn.classList.remove("active"));
  document.getElementById("sec-" + tabName).classList.add("active");
  document.getElementById("nav-" + tabName).classList.add("active");

  if (tabName === "anatomy3d" && typeof window.resizeAnatomy3dViewer === "function") {
    window.resizeAnatomy3dViewer();
  }
  if (tabName === "anatomy") {
    ensureSculptureEngine()
      .then(() => {
        if (typeof resizeAnatomyViewport === "function") resizeAnatomyViewport();
      })
      .catch(err => console.warn("[SCULPTURE] Lazy load failed:", err));
  }
  if (tabName === "archive") loadArchives();
  if (tabName === "bio") updateBioTelemetry();
  if (tabName === "guestbook") loadGuestbook();
  if (tabName === "report") switchReportSubTab(currentReportSubTab);
  if (tabName === "footprints") {
    Promise.all([ensureLeaflet(), ensureChartJs()])
      .then(() => {
        if (typeof loadFootprintsHub === "function") loadFootprintsHub();
      })
      .catch(err => console.warn("[FOOTPRINTS] Lazy load failed:", err));
  }
}

function switchReportSubTab(subName) {
  if (!currentUser || currentUser.email !== ADMIN_EMAIL) return;
  currentReportSubTab = subName;

  document.querySelectorAll(".report-subpanel").forEach(el => el.classList.remove("active"));
  document.querySelectorAll(".report-subnav .btn-outline").forEach(btn => {
    if (btn.id !== "btn-toggle-report-config") {
      btn.classList.remove("active");
    }
  });

  document.getElementById("sub-" + subName).classList.add("active");
  document.getElementById("subnav-" + subName).classList.add("active");

  if (subName === "morningbrief") loadMorningBriefs();
  if (subName === "dailyreview") loadDailyReviews();
  if (subName === "worklog") loadWorkLogs();
  if (subName === "stocks") {
    ensureChartJs()
      .then(() => loadStockReports())
      .catch(err => console.warn("[REPORT] Chart.js load failed:", err));
  }
}

// =========================================================
// 3. STANDALONE AUTH MODAL & PRIVATE SPECIAL BADGE SYSTEM
// =========================================================
function openAuthModal(defaultMode = "signin") {
  const modal = document.getElementById("auth-modal");
  if (!modal) return;
  const msgEl = document.getElementById("auth-msg");
  if (msgEl) msgEl.innerText = "";
  if (!currentUser) {
    setAuthMode(defaultMode);
  }
  modal.classList.add("open");
  if (!currentUser) {
    setTimeout(() => {
      const inputId = defaultMode === "signup" ? "signup-email" : "signin-email";
      const el = document.getElementById(inputId);
      if (el) el.focus();
    }, 60);
  }
}

function closeAuthModal() {
  const modal = document.getElementById("auth-modal");
  if (modal) modal.classList.remove("open");
}

function setAuthMode(mode) {
  const isSignIn = mode === "signin";
  document.getElementById("tab-auth-signin").classList.toggle("active", isSignIn);
  document.getElementById("tab-auth-signup").classList.toggle("active", !isSignIn);
  document.getElementById("form-signin").style.display = isSignIn ? "block" : "none";
  document.getElementById("form-signup").style.display = isSignIn ? "none" : "block";
  document.getElementById("auth-msg").innerText = "";
}

async function updateAuthUI(user) {
  currentUser = user;
  const headerStatus = document.getElementById("header-auth-status");
  const loggedOutBox = document.getElementById("auth-logged-out");
  const loggedInBox = document.getElementById("auth-logged-in");
  const userInfo = document.getElementById("auth-user-info");
  const gbLoginPrompt = document.getElementById("gb-login-prompt");
  const adminArchiveBox = document.getElementById("admin-archive-box");
  const badgePanel = document.getElementById("badge-panel");
  const adminGrantBox = document.getElementById("admin-badge-grant-box");
  const adminNavEls = document.querySelectorAll(".admin-only");
  const reportConfigPanel = document.getElementById("report-config-panel");

  if (user) {
    const isAdmin = user.email === ADMIN_EMAIL;
    headerStatus.classList.add("signed-in");
    headerStatus.innerHTML = `${escapeHtml(user.email)} ${isAdmin ? '<span class="badge-admin">ADMIN</span>' : ''}`;
    loggedOutBox.style.display = "none";
    loggedInBox.style.display = "flex";
    userInfo.innerHTML = `SIGNED IN AS <strong>${escapeHtml(user.email)}</strong> ${isAdmin ? '<span class="badge-admin">ADMIN</span>' : ''}`;
    if (gbLoginPrompt) gbLoginPrompt.style.display = "none";
    adminArchiveBox.style.display = isAdmin ? "block" : "none";
    badgePanel.style.display = "block";
    adminGrantBox.style.display = isAdmin ? "block" : "none";
    adminNavEls.forEach(el => {
      el.style.display = isAdmin ? (el.classList.contains("nav-divider") ? "inline-block" : "inline-flex") : "none";
    });

    const arcDateEl = document.getElementById("arc-date");
    if (isAdmin && arcDateEl && !arcDateEl.value) {
      arcDateEl.value = getTodayKST();
    }

    const savedName = localStorage.getItem("gb_display_name_" + user.id);
    if (savedName && !document.getElementById("gb-name").value) {
      document.getElementById("gb-name").value = savedName;
    }

    await syncUserProfileAndBadges(user);
    if (isAdmin && typeof preloadReportDataForUnreadBadges === "function") {
      await preloadReportDataForUnreadBadges();
    }
  } else {
    currentUserProfile = null;
    headerStatus.classList.remove("signed-in");
    headerStatus.innerText = "SIGN IN";
    loggedOutBox.style.display = "block";
    loggedInBox.style.display = "none";
    if (gbLoginPrompt) gbLoginPrompt.style.display = "flex";
    adminArchiveBox.style.display = "none";
    badgePanel.style.display = "none";
    adminGrantBox.style.display = "none";
    if (reportConfigPanel) reportConfigPanel.style.display = "none";
    adminNavEls.forEach(el => el.style.display = "none");
    if (typeof resetReportViewState === "function") {
      resetReportViewState();
    }
    if (typeof resetFootprintsViewState === "function") {
      resetFootprintsViewState();
    }
  }
}

async function syncUserProfileAndBadges(user) {
  const today = getTodayKST();
  const isAdmin = user.email === ADMIN_EMAIL;
  const defaultBadges = isAdmin ? ["guest", "chronicle", "admin"] : ["guest", "chronicle"];

  const { data, error } = await sb
    .from("user_profiles")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    currentUserProfile = {
      user_id: user.id,
      email: user.email,
      visit_count: 1,
      post_count: 0,
      unlocked_badges: defaultBadges,
      selected_badge: isAdmin ? "admin" : "guest",
      show_badge: true,
      read_daily_reviews: [],
      read_work_logs: []
    };
    renderBadgePanel();
    return;
  }

  if (!data) {
    const newProfile = {
      user_id: user.id,
      email: user.email,
      visit_count: 1,
      last_visit_date: today,
      post_count: 0,
      unlocked_badges: defaultBadges,
      selected_badge: isAdmin ? "admin" : "guest",
      show_badge: true,
      read_daily_reviews: [],
      read_work_logs: []
    };
    const { data: inserted } = await sb.from("user_profiles").insert(newProfile).select().single();
    currentUserProfile = inserted || newProfile;
  } else {
    let visitCount = data.visit_count || 1;
    let lastDate = data.last_visit_date;
    let unlocked = Array.isArray(data.unlocked_badges)
      ? data.unlocked_badges.filter(c => c !== "scribe_5")
      : [...defaultBadges];
    let changed = (Array.isArray(data.unlocked_badges) && data.unlocked_badges.includes("scribe_5")) || !data.email;

    if (lastDate !== today) {
      visitCount += 1;
      lastDate = today;
      changed = true;
    }
    if (isAdmin && !unlocked.includes("admin")) { unlocked.push("admin"); changed = true; }
    if (visitCount >= 3 && !unlocked.includes("visit_3")) { unlocked.push("visit_3"); changed = true; }
    if (visitCount >= 10 && !unlocked.includes("visit_10")) { unlocked.push("visit_10"); changed = true; }

    let nextSelected = data.selected_badge === "scribe_5" ? null : data.selected_badge;
    let nextShow = data.selected_badge === "scribe_5" ? false : data.show_badge;

    if (changed) {
      const { data: updated } = await sb
        .from("user_profiles")
        .update({
          email: user.email,
          visit_count: visitCount,
          last_visit_date: lastDate,
          unlocked_badges: unlocked,
          selected_badge: nextSelected,
          show_badge: nextShow,
          updated_at: new Date().toISOString()
        })
        .eq("user_id", user.id)
        .select()
        .single();
      currentUserProfile = updated || {
        ...data,
        email: user.email,
        visit_count: visitCount,
        unlocked_badges: unlocked,
        selected_badge: nextSelected,
        show_badge: nextShow
      };
    } else {
      currentUserProfile = data;
    }

    if (!Array.isArray(currentUserProfile.read_daily_reviews)) {
      currentUserProfile.read_daily_reviews = [];
    }
    if (!Array.isArray(currentUserProfile.read_work_logs)) {
      currentUserProfile.read_work_logs = [];
    }
  }
  renderBadgePanel();
}

function getUserPrivateSpecialBadges(profile) {
  if (!profile || !Array.isArray(profile.unlocked_badges)) return [];
  return profile.unlocked_badges
    .filter(code => typeof code === "string" && code.startsWith("custom:"))
    .map(code => {
      const label = code.slice("custom:".length).trim();
      return {
        code,
        label,
        desc: "지정 계정 전용 특수 배지"
      };
    })
    .filter(item => item.label.length > 0);
}

function resolveBadgeLabelByCode(code) {
  if (!code) return null;
  if (typeof code === "string" && code.startsWith("custom:")) {
    return code.slice("custom:".length).trim() || null;
  }
  const found = BADGE_CATALOG.find(b => b.code === code);
  return found ? found.label : null;
}

function renderBadgePanel() {
  if (!currentUserProfile) return;
  const statsEl = document.getElementById("badge-stats-text");
  const clearBtn = document.getElementById("btn-clear-badge");
  const gridEl = document.getElementById("badge-selector-grid");

  const unlocked = (currentUserProfile.unlocked_badges || ["guest", "chronicle"]).filter(c => c !== "scribe_5");
  const privateSpecials = getUserPrivateSpecialBadges(currentUserProfile);
  const totalUnlockedCount = BADGE_CATALOG.filter(b => unlocked.includes(b.code)).length + privateSpecials.length;
  const totalCatalogCount = BADGE_CATALOG.length + privateSpecials.length;

  const hasActiveBadge = Boolean(currentUserProfile.selected_badge) && currentUserProfile.show_badge !== false;
  const selected = hasActiveBadge ? currentUserProfile.selected_badge : null;

  statsEl.innerText = `VISITS : ${currentUserProfile.visit_count || 1} · POSTS : ${currentUserProfile.post_count || 0} · BADGES (${totalUnlockedCount}/${totalCatalogCount})`;
  clearBtn.classList.toggle("active", !selected);

  const noneChipHtml = `
    <button
      type="button"
      class="badge-chip ${!selected ? "selected" : ""}"
      onclick="clearUserBadge()"
      title="배지를 표시하지 않고 해제합니다"
    >
      <span>[NONE]</span>
      <span class="sub">배지 없음 (선택 해제)</span>
    </button>
  `;

  const publicBadgesHtml = BADGE_CATALOG.map(b => {
    const isUnlocked = unlocked.includes(b.code);
    const isSelected = selected === b.code;
    return `
      <button
        type="button"
        class="badge-chip ${isSelected ? "selected" : ""} ${!isUnlocked ? "locked" : ""}"
        ${isUnlocked ? `onclick="handleBadgeChipClick('${escapeHtml(b.code)}')"` : "disabled"}
        title="${escapeHtml(b.desc)}"
      >
        <span>[${escapeHtml(b.label)}]</span>
        <span class="sub">${escapeHtml(b.desc)}</span>
      </button>
    `;
  }).join("");

  const privateBadgesHtml = privateSpecials.map(sbItem => {
    const isSelected = selected === sbItem.code;
    return `
      <button
        type="button"
        class="badge-chip special-badge ${isSelected ? "selected" : ""}"
        onclick="handleBadgeChipClick('${escapeHtml(sbItem.code)}')"
        title="${escapeHtml(sbItem.desc)}"
      >
        <span>[${escapeHtml(sbItem.label)}]</span>
        <span class="sub">${escapeHtml(sbItem.desc)}</span>
      </button>
    `;
  }).join("");

  gridEl.innerHTML = noneChipHtml + publicBadgesHtml + privateBadgesHtml;
}

function handleBadgeChipClick(badgeCode) {
  if (!currentUserProfile) return;
  const isAlreadySelected = currentUserProfile.selected_badge === badgeCode && currentUserProfile.show_badge !== false;
  if (isAlreadySelected) {
    clearUserBadge();
  } else {
    selectUserBadge(badgeCode);
  }
}

async function syncMyGuestbookBadgeDB(newLabel) {
  const { error: rpcErr } = await sb.rpc("sync_my_guestbook_badge", {
    p_badge_label: newLabel || null
  });
  if (!rpcErr) return { error: null };

  const { error: fallbackErr } = await sb
    .from("guestbook")
    .update({ badge_label: newLabel || null })
    .eq("user_id", currentUser.id);
  return { error: fallbackErr };
}

async function selectUserBadge(badgeCode) {
  if (!currentUser || !currentUserProfile) return;
  const msgEl = document.getElementById("badge-sync-msg");
  currentUserProfile.selected_badge = badgeCode;
  currentUserProfile.show_badge = true;
  renderBadgePanel();

  const newLabel = resolveBadgeLabelByCode(badgeCode);
  msgEl.innerText = `배지 [${newLabel}] 적용 및 전체 방명록 동기화 중...`;

  const { error: profErr } = await sb
    .from("user_profiles")
    .update({ selected_badge: badgeCode, show_badge: true, updated_at: new Date().toISOString() })
    .eq("user_id", currentUser.id);

  const { error: gbErr } = await syncMyGuestbookBadgeDB(newLabel);

  if (profErr || gbErr) {
    msgEl.innerText = "동기화 오류 : " + (gbErr?.message || profErr?.message);
  } else {
    msgEl.innerText = `완료 : 모든 방명록 댓글에 [${newLabel}] 배지가 반영되었습니다 (로그아웃 상태 및 전체 방문자에게 즉시 표시).`;
  }
  await loadGuestbook();
}

async function clearUserBadge() {
  if (!currentUser || !currentUserProfile) return;
  const msgEl = document.getElementById("badge-sync-msg");
  currentUserProfile.selected_badge = null;
  currentUserProfile.show_badge = false;
  renderBadgePanel();

  msgEl.innerText = "배지 선택 해제 및 전체 방명록 동기화 중...";

  const { error: profErr } = await sb
    .from("user_profiles")
    .update({ selected_badge: null, show_badge: false, updated_at: new Date().toISOString() })
    .eq("user_id", currentUser.id);

  const { error: gbErr } = await syncMyGuestbookBadgeDB(null);

  if (profErr || gbErr) {
    msgEl.innerText = "동기화 오류 : " + (gbErr?.message || profErr?.message);
  } else {
    msgEl.innerText = "완료 : 배지가 해제되었으며 기존 모든 방명록 댓글에서도 제거되었습니다.";
  }
  await loadGuestbook();
}

function getActiveBadgeLabelForPost() {
  if (!currentUserProfile || currentUserProfile.show_badge === false || !currentUserProfile.selected_badge) {
    return null;
  }
  return resolveBadgeLabelByCode(currentUserProfile.selected_badge);
}

async function grantSpecialBadge() {
  if (!currentUser || currentUser.email !== ADMIN_EMAIL) return;
  const targetEmail = document.getElementById("grant-target-email").value.trim().toLowerCase();
  const rawLabel = document.getElementById("grant-badge-label").value.trim() || "테스트용 부여 배지";
  const statusEl = document.getElementById("grant-status-msg");

  if (!targetEmail) {
    statusEl.innerText = "특수 배지를 부여할 대상 계정 이메일을 입력하세요.";
    return;
  }

  const badgeCode = `custom:${rawLabel}`;
  statusEl.innerText = `${targetEmail} 계정에 [${rawLabel}] 배지 부여 중...`;

  const { data: targetProfile, error: fetchErr } = await sb
    .from("user_profiles")
    .select("*")
    .ilike("email", targetEmail)
    .maybeSingle();

  if (fetchErr) {
    statusEl.innerText = "조회 오류 : " + fetchErr.message;
    return;
  }
  if (!targetProfile) {
    statusEl.innerText = "해당 이메일의 프로필을 찾을 수 없습니다. 대상 계정이 1회 이상 로그인한 상태여야 합니다.";
    return;
  }

  const unlocked = Array.isArray(targetProfile.unlocked_badges) ? [...targetProfile.unlocked_badges] : ["guest", "chronicle"];
  if (!unlocked.includes(badgeCode)) {
    unlocked.push(badgeCode);
  }

  const { error: upErr } = await sb
    .from("user_profiles")
    .update({
      unlocked_badges: unlocked,
      updated_at: new Date().toISOString()
    })
    .eq("user_id", targetProfile.user_id);

  if (upErr) {
    statusEl.innerText = "부여 오류 (관리자 user_profiles RLS 정책 확인 필요) : " + upErr.message;
    return;
  }

  if (targetProfile.user_id === currentUser.id) {
    currentUserProfile.unlocked_badges = unlocked;
    renderBadgePanel();
  }

  statusEl.innerText = `완료 : ${targetEmail} 계정에 [${rawLabel}] 특수 배지가 부여되었습니다. (선택창은 해당 계정 본인만, 착용 시 댓글은 모두에게 표시됩니다)`;
}

async function revokeSpecialBadge() {
  if (!currentUser || currentUser.email !== ADMIN_EMAIL) return;
  const targetEmail = document.getElementById("grant-target-email").value.trim().toLowerCase();
  const rawLabel = document.getElementById("grant-badge-label").value.trim() || "테스트용 부여 배지";
  const statusEl = document.getElementById("grant-status-msg");

  if (!targetEmail) {
    statusEl.innerText = "특수 배지를 회수할 대상 계정 이메일을 입력하세요.";
    return;
  }

  const badgeCode = `custom:${rawLabel}`;
  statusEl.innerText = `${targetEmail} 계정에서 [${rawLabel}] 배지 회수 중...`;

  const { data: targetProfile, error: fetchErr } = await sb
    .from("user_profiles")
    .select("*")
    .ilike("email", targetEmail)
    .maybeSingle();

  if (fetchErr || !targetProfile) {
    statusEl.innerText = fetchErr ? "조회 오류 : " + fetchErr.message : "대상 계정 프로필을 찾을 수 없습니다.";
    return;
  }

  const unlocked = (Array.isArray(targetProfile.unlocked_badges) ? targetProfile.unlocked_badges : [])
    .filter(c => c !== badgeCode);
  const isCurrentlyWearing = targetProfile.selected_badge === badgeCode;

  const { error: upErr } = await sb
    .from("user_profiles")
    .update({
      unlocked_badges: unlocked,
      selected_badge: isCurrentlyWearing ? null : targetProfile.selected_badge,
      show_badge: isCurrentlyWearing ? false : targetProfile.show_badge,
      updated_at: new Date().toISOString()
    })
    .eq("user_id", targetProfile.user_id);

  if (upErr) {
    statusEl.innerText = "회수 오류 : " + upErr.message;
    return;
  }

  if (isCurrentlyWearing) {
    await sb
      .from("guestbook")
      .update({ badge_label: null })
      .eq("user_id", targetProfile.user_id);
  }

  if (targetProfile.user_id === currentUser.id) {
    currentUserProfile.unlocked_badges = unlocked;
    if (isCurrentlyWearing) {
      currentUserProfile.selected_badge = null;
      currentUserProfile.show_badge = false;
    }
    renderBadgePanel();
  }

  await loadGuestbook();
  statusEl.innerText = `완료 : ${targetEmail} 계정에서 [${rawLabel}] 특수 배지가 회수되었습니다.`;
}

async function handleSignUp() {
  const email = document.getElementById("signup-email").value.trim();
  const password = document.getElementById("signup-password").value;
  const confirmPw = document.getElementById("signup-password-confirm").value;
  const msgEl = document.getElementById("auth-msg");

  if (!email) { msgEl.innerText = "이메일 주소를 입력하세요."; return; }
  if (password.length < 6) { msgEl.innerText = "비밀번호는 6자 이상이어야 합니다."; return; }
  if (password !== confirmPw) { msgEl.innerText = "비밀번호가 서로 일치하지 않습니다."; return; }

  msgEl.innerText = "CREATING ACCOUNT...";
  const { error } = await sb.auth.signUp({ email, password });
  if (error) {
    msgEl.innerText = "ERROR : " + error.message;
  } else {
    document.getElementById("signin-email").value = email;
    document.getElementById("signup-password").value = "";
    document.getElementById("signup-password-confirm").value = "";
    setAuthMode("signin");
    msgEl.innerText = "계정이 생성되었습니다. 방금 입력한 이메일과 비밀번호로 로그인해 주세요.";
  }
}

async function handleSignIn() {
  const email = document.getElementById("signin-email").value.trim();
  const password = document.getElementById("signin-password").value;
  const msgEl = document.getElementById("auth-msg");
  if (!email || !password) { msgEl.innerText = "이메일과 비밀번호를 입력하세요."; return; }

  msgEl.innerText = "SIGNING IN...";
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) {
    msgEl.innerText = "ERROR : " + error.message;
  } else {
    msgEl.innerText = "";
    document.getElementById("signin-password").value = "";
    closeAuthModal();
    await updateAuthUI(data.user);
    loadArchives();
    loadGuestbook();
  }
}

async function handleSignOut() {
  await sb.auth.signOut();
  closeAuthModal();
  await updateAuthUI(null);
  loadArchives();
  loadGuestbook();
  switchTab("anatomy");
}

// =========================================================
// 4. ARCHIVE (WEBP COMPRESSION + ORACLE CLOUD + SMOOTH GALLERY)
// =========================================================
function getArchiveImages(item) {
  if (!item) return [];
  const list = Array.isArray(item.image_urls) ? item.image_urls.filter(Boolean) : [];
  const cover = (item.image_url || "").trim();
  if (cover) {
    return [cover, ...list.filter(u => u !== cover)];
  }
  return list;
}

function getArchiveRecordDate(item) {
  if (item && item.record_date) return String(item.record_date).slice(0, 10);
  if (item && item.created_at) {
    const ms = new Date(item.created_at).getTime();
    if (!Number.isNaN(ms)) return new Date(ms + 9 * 3600 * 1000).toISOString().slice(0, 10);
  }
  return "";
}

function getArchiveCategoryLabel(catCode) {
  const key = String(catCode || "DAILY").toUpperCase();
  return (ARCHIVE_CATEGORY_META[key] && ARCHIVE_CATEGORY_META[key].label) || "일상";
}

function updateArchiveFileHint(inputId, hintId, isSingleCover = false) {
  const input = document.getElementById(inputId);
  const hint = document.getElementById(hintId);
  if (!input || !hint) return;
  const count = input.files ? input.files.length : 0;
  if (count === 0) {
    hint.innerText = "";
    return;
  }
  hint.innerText = isSingleCover
    ? `대표 썸네일 선택됨: ${input.files[0].name}`
    : `선택된 이미지: ${count}장 (업로드 시 2048px WebP 고화질 최적화)`;
}

function encodeCanvasBlob(canvas, mime, quality) {
  return new Promise(resolve => {
    canvas.toBlob(blob => resolve(blob), mime, quality);
  });
}

async function compressArchiveImage(file, maxDim = 2048, quality = 0.85) {
  if (!file || !file.type.startsWith("image/") || file.type === "image/gif") {
    return file;
  }

  return new Promise(resolve => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = async () => {
      const canvas = document.createElement("canvas");
      try {
        let w = img.naturalWidth;
        let h = img.naturalHeight;
        if (w > maxDim || h > maxDim) {
          if (w >= h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }

        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, w, h);

        let blob = await encodeCanvasBlob(canvas, "image/webp", quality);
        let outType = "image/webp";
        let outExt = "webp";

        if (!blob || blob.type !== "image/webp") {
          blob = await encodeCanvasBlob(canvas, "image/jpeg", quality);
          outType = "image/jpeg";
          outExt = "jpg";
        }

        if (blob && blob.size > 3.8 * 1024 * 1024) {
          const scale = 1600 / Math.max(w, h);
          if (scale < 1) {
            canvas.width = Math.round(w * scale);
            canvas.height = Math.round(h * scale);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          }
          blob = await encodeCanvasBlob(canvas, outType, 0.78);
        }

        if (!blob || (blob.size >= file.size && file.size <= 3.8 * 1024 * 1024)) {
          resolve(file);
          return;
        }

        const baseName = file.name.replace(/\.[^.]+$/, "");
        resolve(new File([blob], `${baseName}.${outExt}`, { type: outType }));
      } catch (e) {
        resolve(file);
      } finally {
        URL.revokeObjectURL(objectUrl);
        canvas.width = 0;
        canvas.height = 0;
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };

    img.src = objectUrl;
  });
}

async function uploadArchiveImageFiles(fileList, statusEl, labelPrefix = "") {
  const { data: sessionData } = await sb.auth.getSession();
  const accessToken = sessionData?.session?.access_token;
  if (!accessToken) {
    throw new Error("로그인 세션이 만료되었습니다. 다시 로그인해 주세요.");
  }

  const urls = [];
  const files = Array.from(fileList || []);
  let totalRawBytes = 0;
  let totalCompBytes = 0;
  const tag = labelPrefix ? `${labelPrefix} ` : "";

  for (let i = 0; i < files.length; i++) {
    const rawFile = files[i];
    totalRawBytes += rawFile.size || 0;

    if (statusEl) statusEl.innerText = `${tag}최적화 중 (${i + 1}/${files.length})...`;
    const file = await compressArchiveImage(rawFile);
    totalCompBytes += file.size || 0;

    if (file.size > 4.2 * 1024 * 1024) {
      throw new Error(`IMAGE UPLOAD ERROR : ${i + 1}번째 파일이 4.2MB를 초과합니다 (${(file.size / 1024 / 1024).toFixed(1)}MB).`);
    }

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const fileName = `arc_${Date.now()}_${i}_${safeName}`;

    let uploadedUrl = null;
    let lastErrMsg = "";

    for (let attempt = 1; attempt <= 3; attempt++) {
      if (statusEl) {
        const retryTag = attempt > 1 ? ` 재시도 ${attempt}/3` : "";
        statusEl.innerText = `${tag}오라클 업로드 중 (${i + 1}/${files.length}${retryTag})...`;
      }
      try {
        const res = await fetch(`${SUPABASE_URL}/api/oracle-upload`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": file.type || "image/webp",
            "X-File-Name": fileName
          },
          body: file
        });

        const payload = await res.json().catch(() => ({}));
        if (res.ok && payload.url) {
          uploadedUrl = payload.url;
          lastErrMsg = "";
          break;
        }
        lastErrMsg = payload.error || `HTTP ${res.status}`;
      } catch (netErr) {
        lastErrMsg = netErr.message || "Network error";
      }
      await new Promise(r => setTimeout(r, 800 * attempt));
    }

    if (!uploadedUrl) {
      throw new Error(`ORACLE UPLOAD ERROR (${i + 1}/${files.length}) : ${lastErrMsg}`);
    }

    urls.push(uploadedUrl);
  }

  return { urls, totalRawBytes, totalCompBytes };
}

function animateImageSwap(imgEl, nextSrc, dir = 1) {
  if (!imgEl || !nextSrc) return;
  if (imgEl.dataset.currentSrc === nextSrc && imgEl.getAttribute("src") === nextSrc) return;

  const token = String((Number(imgEl.dataset.swapToken || 0) + 1));
  imgEl.dataset.swapToken = token;
  imgEl.dataset.currentSrc = nextSrc;

  const outX = dir >= 0 ? -18 : 18;
  const inX = dir >= 0 ? 18 : -18;

  imgEl.style.transition = "opacity 0.16s ease, transform 0.16s ease";
  imgEl.style.opacity = "0";
  imgEl.style.transform = `translate3d(${outX}px, 0, 0)`;

  const preloader = new Image();
  let completed = false;

  const finishSwap = () => {
    if (completed || imgEl.dataset.swapToken !== token) return;
    completed = true;
    imgEl.style.transition = "none";
    imgEl.src = nextSrc;
    imgEl.style.transform = `translate3d(${inX}px, 0, 0)`;
    imgEl.style.opacity = "0";
    void imgEl.offsetWidth;
    requestAnimationFrame(() => {
      if (imgEl.dataset.swapToken !== token) return;
      imgEl.style.transition = "opacity 0.24s cubic-bezier(0.22, 1, 0.36, 1), transform 0.24s cubic-bezier(0.22, 1, 0.36, 1)";
      imgEl.style.transform = "translate3d(0, 0, 0)";
      imgEl.style.opacity = "1";
    });
  };

  preloader.onload = () => setTimeout(finishSwap, 110);
  preloader.onerror = () => setTimeout(finishSwap, 110);
  preloader.src = nextSrc;
  if (preloader.complete) {
    setTimeout(finishSwap, 120);
  }
}

function setArchiveCategory(cat) {
  currentArchiveCategory = cat;
  document.querySelectorAll("#arc-category-filters .btn-outline").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.cat === cat);
  });
  renderArchives();
}

function setArchiveSort(order) {
  currentArchiveSort = order;
  renderArchives();
}

async function loadArchives() {
  const listEl = document.getElementById("archive-list");
  const { data, error } = await sb
    .from("archives")
    .select("*")
    .order("record_date", { ascending: false })
    .order("created_at", { ascending: false });

  if (error) {
    listEl.innerHTML = `<p style="font-size:0.84rem; color:var(--muted);">ARCHIVE LOAD ERROR : ${escapeHtml(error.message)}</p>`;
    return;
  }
  cachedArchives = data || [];
  bioTelemetry.archives = cachedArchives.length;
  updateBioTelemetry();
  renderArchives();
}

function renderArchives() {
  const listEl = document.getElementById("archive-list");
  const countEl = document.getElementById("arc-count-label");
  if (!listEl) return;

  let filtered = cachedArchives.filter(item => {
    if (currentArchiveCategory === "ALL") return true;
    return String(item.category || "DAILY").toUpperCase() === currentArchiveCategory;
  });

  filtered.sort((a, b) => {
    const da = getArchiveRecordDate(a);
    const db = getArchiveRecordDate(b);
    const cmp = da.localeCompare(db) || String(a.created_at || "").localeCompare(String(b.created_at || ""));
    return currentArchiveSort === "asc" ? cmp : -cmp;
  });

  if (countEl) {
    countEl.innerText = `${filtered.length.toLocaleString("ko-KR")} ENTRIES`;
  }

  if (filtered.length === 0) {
    listEl.innerHTML = `<p style="font-size:0.84rem; color:var(--muted);">해당 조건에 등록된 아카이브 게시물이 없습니다.</p>`;
    return;
  }

  const isAdmin = currentUser && currentUser.email === ADMIN_EMAIL;

  listEl.innerHTML = filtered.map(item => {
    const imgs = getArchiveImages(item);
    const curIdx = Math.min(archiveCardSlideIdx[item.id] || 0, Math.max(0, imgs.length - 1));
    archiveCardSlideIdx[item.id] = curIdx;

    const recordDate = getArchiveRecordDate(item);
    const catLabel = getArchiveCategoryLabel(item.category);
    const locationText = (item.location_name || "").trim();

    const mediaHtml = imgs.length > 0 ? `
      <div class="arc-media-wrap">
        <img
          id="arc-img-${item.id}"
          class="arc-slide-img"
          src="${escapeHtml(imgs[curIdx])}"
          alt="${escapeHtml(item.title)}"
          onclick="openArchiveLightbox(${item.id})"
        />
        ${imgs.length > 1 ? `
          <button type="button" class="arc-slide-btn prev" onclick="stepArchiveCardSlide(event, ${item.id}, -1)" aria-label="이전 사진">‹</button>
          <button type="button" class="arc-slide-btn next" onclick="stepArchiveCardSlide(event, ${item.id}, 1)" aria-label="다음 사진">›</button>
          <span class="arc-slide-counter" id="arc-cnt-${item.id}">${curIdx + 1} / ${imgs.length}</span>
        ` : ""}
      </div>
    ` : "";

    return `
      <article class="archive-card">
        ${mediaHtml}
        <div class="archive-body">
          <div class="archive-meta-row">
            <div class="arc-meta-left">
              <span class="archive-meta">${escapeHtml(recordDate)}</span>
              <span class="arc-cat-badge">${escapeHtml(catLabel)}</span>
            </div>
            ${isAdmin ? `
              <div class="archive-admin-actions">
                <button class="btn-sm" onclick="openArchiveEditModal(${item.id})">EDIT</button>
                <button class="btn-sm" onclick="deleteArchive(${item.id})">DELETE</button>
              </div>
            ` : ""}
          </div>
          <div class="archive-title" style="cursor:pointer;" onclick="openArchiveLightbox(${item.id})">${escapeHtml(item.title)}</div>
          ${locationText ? `<div class="arc-location-line">◎ ${escapeHtml(locationText)}</div>` : ""}
          <div class="archive-desc">${escapeHtml(item.description || "")}</div>
        </div>
      </article>
    `;
  }).join("");
}

function stepArchiveCardSlide(ev, id, delta) {
  ev.stopPropagation();
  const item = cachedArchives.find(a => a.id === id);
  if (!item) return;
  const imgs = getArchiveImages(item);
  if (imgs.length <= 1) return;

  const nextIdx = ((archiveCardSlideIdx[id] || 0) + delta + imgs.length) % imgs.length;
  archiveCardSlideIdx[id] = nextIdx;

  const imgEl = document.getElementById("arc-img-" + id);
  const cntEl = document.getElementById("arc-cnt-" + id);
  if (imgEl) animateImageSwap(imgEl, imgs[nextIdx], delta);
  if (cntEl) cntEl.innerText = `${nextIdx + 1} / ${imgs.length}`;
}

function openArchiveLightbox(id) {
  const item = cachedArchives.find(a => a.id === id);
  if (!item) return;
  const imgs = getArchiveImages(item);
  if (imgs.length === 0) return;

  const startIdx = Math.min(archiveCardSlideIdx[id] || 0, imgs.length - 1);
  const recordDate = getArchiveRecordDate(item);
  const catLabel = getArchiveCategoryLabel(item.category);
  const loc = (item.location_name || "").trim();

  lightboxState = {
    images: imgs,
    index: startIdx,
    title: item.title || "",
    meta: `${recordDate} · ${catLabel}${loc ? ` · ${loc}` : ""}`,
    desc: (item.description || "").trim()
  };

  renderLightboxThumbnails();
  renderArchiveLightbox(0);
  document.getElementById("archive-lightbox").classList.add("open");
}

function renderLightboxThumbnails() {
  const thumbsEl = document.getElementById("lb-thumbs");
  if (!thumbsEl) return;
  const { images, index } = lightboxState;

  if (images.length <= 1) {
    thumbsEl.innerHTML = "";
    thumbsEl.style.display = "none";
    return;
  }

  thumbsEl.style.display = "flex";
  thumbsEl.innerHTML = images.map((url, idx) => `
    <button
      type="button"
      class="arc-lb-thumb-btn ${idx === index ? "active" : ""}"
      data-lb-idx="${idx}"
      onclick="jumpArchiveLightbox(${idx})"
      aria-label="${idx + 1}번째 사진"
    >
      <img src="${escapeHtml(url)}" alt="${idx + 1}" loading="lazy" />
      <span class="arc-lb-thumb-num">${idx + 1}</span>
    </button>
  `).join("");
}

function syncLightboxThumbnailActive() {
  const thumbsEl = document.getElementById("lb-thumbs");
  if (!thumbsEl) return;
  const { index } = lightboxState;
  thumbsEl.querySelectorAll(".arc-lb-thumb-btn").forEach(btn => {
    const isActive = Number(btn.dataset.lbIdx) === index;
    btn.classList.toggle("active", isActive);
    if (isActive) {
      btn.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
    }
  });
}

function preloadAdjacentLightboxImages() {
  const { images, index } = lightboxState;
  if (images.length <= 1) return;
  const nextUrl = images[(index + 1) % images.length];
  const prevUrl = images[(index - 1 + images.length) % images.length];
  [nextUrl, prevUrl].forEach(u => {
    if (u) {
      const img = new Image();
      img.src = u;
    }
  });
}

function renderArchiveLightbox(dir = 0) {
  const { images, index, title, meta, desc } = lightboxState;
  const imgEl = document.getElementById("lb-img");
  const titleEl = document.getElementById("lb-title");
  const metaEl = document.getElementById("lb-meta");
  const descEl = document.getElementById("lb-desc");
  const prevBtn = document.getElementById("lb-prev");
  const nextBtn = document.getElementById("lb-next");

  const nextUrl = images[index] || "";
  if (imgEl) {
    if (dir === 0) {
      imgEl.style.transition = "none";
      imgEl.style.opacity = "1";
      imgEl.style.transform = "translate3d(0, 0, 0)";
      imgEl.dataset.currentSrc = nextUrl;
      imgEl.src = nextUrl;
    } else {
      animateImageSwap(imgEl, nextUrl, dir);
    }
  }
  if (titleEl) titleEl.innerText = title;
  if (metaEl) metaEl.innerText = `${meta}${images.length > 1 ? ` (${index + 1} / ${images.length})` : ""}`;
  if (descEl) {
    descEl.innerText = desc || "";
    descEl.style.display = desc ? "block" : "none";
  }
  if (prevBtn) prevBtn.style.display = images.length > 1 ? "flex" : "none";
  if (nextBtn) nextBtn.style.display = images.length > 1 ? "flex" : "none";

  syncLightboxThumbnailActive();
  preloadAdjacentLightboxImages();
}

function stepArchiveLightbox(delta) {
  if (!lightboxState.images.length) return;
  const len = lightboxState.images.length;
  lightboxState.index = (lightboxState.index + delta + len) % len;
  renderArchiveLightbox(delta);
}

function jumpArchiveLightbox(targetIdx) {
  if (!lightboxState.images.length) return;
  if (targetIdx === lightboxState.index) return;
  const dir = targetIdx > lightboxState.index ? 1 : -1;
  lightboxState.index = targetIdx;
  renderArchiveLightbox(dir);
}

function closeArchiveLightbox() {
  document.getElementById("archive-lightbox").classList.remove("open");
}

document.addEventListener("keydown", e => {
  if (e.key === "Escape") {
    const authModal = document.getElementById("auth-modal");
    if (authModal && authModal.classList.contains("open")) {
      closeAuthModal();
      return;
    }
  }
  const lb = document.getElementById("archive-lightbox");
  if (!lb || !lb.classList.contains("open")) return;
  if (e.key === "Escape") closeArchiveLightbox();
  if (e.key === "ArrowLeft") stepArchiveLightbox(-1);
  if (e.key === "ArrowRight") stepArchiveLightbox(1);
});

// 라이트박스 모바일 좌우 스와이프 지원
let lbTouchStartX = null;
document.addEventListener("touchstart", e => {
  const stage = e.target.closest && e.target.closest(".arc-lightbox-stage");
  if (!stage || e.touches.length !== 1) return;
  lbTouchStartX = e.touches[0].clientX;
}, { passive: true });

document.addEventListener("touchend", e => {
  if (lbTouchStartX === null || !e.changedTouches.length) return;
  const dx = e.changedTouches[0].clientX - lbTouchStartX;
  lbTouchStartX = null;
  if (Math.abs(dx) > 45) {
    stepArchiveLightbox(dx < 0 ? 1 : -1);
  }
}, { passive: true });

async function publishArchive() {
  if (!currentUser || currentUser.email !== ADMIN_EMAIL) return;
  const title = document.getElementById("arc-title").value.trim();
  const description = document.getElementById("arc-desc").value.trim();
  const recordDate = document.getElementById("arc-date").value || getTodayKST();
  const category = document.getElementById("arc-category").value || "DAILY";
  const locationName = document.getElementById("arc-location").value.trim();
  const thumbInput = document.getElementById("arc-thumb-file");
  const fileInput = document.getElementById("arc-file");
  const statusEl = document.getElementById("arc-status");
  const btn = document.getElementById("btn-publish-arc");

  if (!title) { statusEl.innerText = "제목을 입력하세요."; return; }

  if (btn) btn.disabled = true;
  statusEl.innerText = "PUBLISHING...";

  try {
    let uploadedUrls = [];
    let totalRawBytes = 0;
    let totalCompBytes = 0;

    if (thumbInput && thumbInput.files && thumbInput.files.length > 0) {
      const thumbRes = await uploadArchiveImageFiles([thumbInput.files[0]], statusEl, "[대표 썸네일]");
      uploadedUrls.push(...thumbRes.urls);
      totalRawBytes += thumbRes.totalRawBytes;
      totalCompBytes += thumbRes.totalCompBytes;
    }

    if (fileInput.files && fileInput.files.length > 0) {
      const res = await uploadArchiveImageFiles(fileInput.files, statusEl);
      uploadedUrls.push(...res.urls);
      totalRawBytes += res.totalRawBytes;
      totalCompBytes += res.totalCompBytes;
    }

    let sizeSummary = "";
    if (totalRawBytes > 0) {
      const rawMB = (totalRawBytes / 1024 / 1024).toFixed(1);
      const compMB = (totalCompBytes / 1024 / 1024).toFixed(1);
      sizeSummary = ` · ${rawMB}MB → ${compMB}MB`;
    }

    const { error } = await sb.from("archives").insert({
      title,
      description,
      record_date: recordDate,
      category,
      location_name: locationName || null,
      image_url: uploadedUrls[0] || "",
      image_urls: uploadedUrls
    });

    if (error) {
      statusEl.innerText = "PUBLISH ERROR : " + error.message;
    } else {
      statusEl.innerText = `PUBLISHED (${uploadedUrls.length}장${sizeSummary}).`;
      document.getElementById("arc-title").value = "";
      document.getElementById("arc-desc").value = "";
      document.getElementById("arc-location").value = "";
      if (thumbInput) thumbInput.value = "";
      fileInput.value = "";
      updateArchiveFileHint("arc-thumb-file", "arc-thumb-hint", true);
      updateArchiveFileHint("arc-file", "arc-file-hint");
      await loadArchives();
    }
  } catch (err) {
    statusEl.innerText = err.message || String(err);
  } finally {
    if (btn) btn.disabled = false;
  }
}

function renderEditArchiveThumbPicker(imgs, selectedUrl) {
  const gridEl = document.getElementById("edit-arc-thumb-grid");
  if (!gridEl) return;

  if (!imgs || imgs.length === 0) {
    gridEl.innerHTML = `<span style="font-size:0.74rem; color:var(--muted);">등록된 사진이 없습니다.</span>`;
    return;
  }

  gridEl.innerHTML = imgs.map((url, idx) => {
    const isCover = url === selectedUrl;
    return `
      <button
        type="button"
        class="arc-edit-thumb-btn ${isCover ? "selected" : ""}"
        onclick="selectEditArchiveCover('${escapeHtml(url)}')"
        title="${idx + 1}번 사진을 대표 썸네일로 지정"
      >
        <img src="${escapeHtml(url)}" alt="${idx + 1}" loading="lazy" />
        ${isCover ? `<span class="arc-cover-tag">COVER</span>` : `<span class="arc-lb-thumb-num">${idx + 1}</span>`}
      </button>
    `;
  }).join("");
}

function selectEditArchiveCover(url) {
  const hiddenEl = document.getElementById("edit-arc-cover-url");
  if (hiddenEl) hiddenEl.value = url;
  const id = Number(document.getElementById("edit-arc-id").value);
  const item = cachedArchives.find(a => a.id === id);
  if (item) {
    renderEditArchiveThumbPicker(getArchiveImages(item), url);
  }
}

function openArchiveEditModal(id) {
  const item = cachedArchives.find(a => a.id === id);
  if (!item) return;
  const imgs = getArchiveImages(item);
  const currentCover = imgs[0] || "";

  document.getElementById("edit-arc-id").value = item.id;
  document.getElementById("edit-arc-cover-url").value = currentCover;
  document.getElementById("edit-arc-date").value = getArchiveRecordDate(item) || getTodayKST();
  document.getElementById("edit-arc-category").value = String(item.category || "DAILY").toUpperCase();
  document.getElementById("edit-arc-location").value = item.location_name || "";
  document.getElementById("edit-arc-title").value = item.title || "";
  document.getElementById("edit-arc-desc").value = item.description || "";
  document.getElementById("edit-arc-file").value = "";
  const thumbFileEl = document.getElementById("edit-arc-thumb-file");
  if (thumbFileEl) thumbFileEl.value = "";
  document.getElementById("edit-arc-append").checked = true;
  document.getElementById("edit-arc-current-info").innerText = `현재 등록된 사진: ${imgs.length}장`;
  document.getElementById("edit-arc-thumb-hint").innerText = "";
  document.getElementById("edit-arc-file-hint").innerText = "";
  document.getElementById("edit-arc-status").innerText = "";

  renderEditArchiveThumbPicker(imgs, currentCover);
  document.getElementById("archive-edit-modal").classList.add("open");
}

function closeArchiveEditModal() {
  document.getElementById("archive-edit-modal").classList.remove("open");
}

async function submitArchiveEdit() {
  if (!currentUser || currentUser.email !== ADMIN_EMAIL) return;
  const id = Number(document.getElementById("edit-arc-id").value);
  const item = cachedArchives.find(a => a.id === id);
  if (!item) return;

  const recordDate = document.getElementById("edit-arc-date").value || getTodayKST();
  const category = document.getElementById("edit-arc-category").value || "DAILY";
  const locationName = document.getElementById("edit-arc-location").value.trim();
  const title = document.getElementById("edit-arc-title").value.trim();
  const description = document.getElementById("edit-arc-desc").value.trim();
  const selectedCoverUrl = (document.getElementById("edit-arc-cover-url").value || "").trim();
  const thumbInput = document.getElementById("edit-arc-thumb-file");
  const fileInput = document.getElementById("edit-arc-file");
  const shouldAppend = document.getElementById("edit-arc-append").checked;
  const statusEl = document.getElementById("edit-arc-status");
  const btn = document.getElementById("btn-submit-arc-edit");

  if (!title) { statusEl.innerText = "제목을 입력하세요."; return; }
  if (btn) btn.disabled = true;
  statusEl.innerText = "SAVING...";

  try {
    const oldUrls = getArchiveImages(item);
    let finalUrls = [...oldUrls];

    if (fileInput.files && fileInput.files.length > 0) {
      const res = await uploadArchiveImageFiles(fileInput.files, statusEl);
      const newUrls = res.urls;
      if (shouldAppend) {
        finalUrls = [...oldUrls, ...newUrls];
      } else {
        finalUrls = newUrls;
        const oldSbPaths = oldUrls
          .filter(u => u && u.includes("/archive-images/"))
          .map(u => u.split("/archive-images/").pop())
          .filter(Boolean);
        if (oldSbPaths.length > 0) {
          await sb.storage.from("archive-images").remove(oldSbPaths);
        }
      }
    }

    if (thumbInput && thumbInput.files && thumbInput.files.length > 0) {
      const thumbRes = await uploadArchiveImageFiles([thumbInput.files[0]], statusEl, "[대표 썸네일]");
      const newCover = thumbRes.urls[0];
      if (newCover) {
        finalUrls = [newCover, ...finalUrls.filter(u => u !== newCover)];
      }
    } else if (selectedCoverUrl && finalUrls.includes(selectedCoverUrl)) {
      finalUrls = [selectedCoverUrl, ...finalUrls.filter(u => u !== selectedCoverUrl)];
    }

    const { error } = await sb
      .from("archives")
      .update({
        title,
        description,
        record_date: recordDate,
        category,
        location_name: locationName || null,
        image_url: finalUrls[0] || "",
        image_urls: finalUrls
      })
      .eq("id", id);

    if (error) {
      statusEl.innerText = "UPDATE ERROR : " + error.message;
    } else {
      archiveCardSlideIdx[id] = 0;
      closeArchiveEditModal();
      await loadArchives();
    }
  } catch (err) {
    statusEl.innerText = err.message || String(err);
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function deleteArchive(id) {
  if (!currentUser || currentUser.email !== ADMIN_EMAIL) return;
  if (!confirm("이 아카이브 게시물을 영구 삭제하시겠습니까?")) return;

  const item = cachedArchives.find(a => a.id === id);
  const { error } = await sb.from("archives").delete().eq("id", id);
  if (error) {
    alert("DELETE ERROR : " + error.message);
    return;
  }

  const urls = getArchiveImages(item);
  const sbPaths = urls
    .filter(u => u && u.includes("/archive-images/"))
    .map(u => u.split("/archive-images/").pop())
    .filter(Boolean);
  if (sbPaths.length > 0) {
    await sb.storage.from("archive-images").remove(sbPaths);
  }
  await loadArchives();
}

// =========================================================
// 5. GUESTBOOK (COOLDOWN + HONEYPOT + DB-SYNCED BADGES)
// =========================================================
function startCooldownTimer(secondsRemaining) {
  const btn = document.getElementById("btn-post-gb");
  const statusEl = document.getElementById("gb-status");
  if (cooldownInterval) clearInterval(cooldownInterval);

  let left = Math.ceil(secondsRemaining);
  if (left <= 0) {
    btn.disabled = false;
    btn.innerText = "POST MESSAGE";
    return;
  }

  btn.disabled = true;
  btn.innerText = `COOLDOWN (${left}S)`;
  cooldownInterval = setInterval(() => {
    left -= 1;
    if (left <= 0) {
      clearInterval(cooldownInterval);
      btn.disabled = false;
      btn.innerText = "POST MESSAGE";
      if (statusEl.innerText.includes("쿨다운")) statusEl.innerText = "";
    } else {
      btn.innerText = `COOLDOWN (${left}S)`;
    }
  }, 1000);
}

async function loadGuestbook() {
  const listEl = document.getElementById("gb-list");
  const { data, error } = await sb
    .from("guestbook")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    listEl.innerHTML = `<p style="font-size:0.84rem; color:var(--muted);">ERROR : ${escapeHtml(error.message)}</p>`;
    return;
  }

  bioTelemetry.guestbook = (data || []).length;
  updateBioTelemetry();

  if (!data || data.length === 0) {
    listEl.innerHTML = `<p style="font-size:0.84rem; color:var(--muted);">첫 번째 방명록을 남겨보세요.</p>`;
    return;
  }

  const isAdmin = currentUser && currentUser.email === ADMIN_EMAIL;

  if (currentUser) {
    const myLatest = data.find(r => r.user_id === currentUser.id);
    if (myLatest) {
      const elapsedSec = (Date.now() - new Date(myLatest.created_at).getTime()) / 1000;
      if (elapsedSec < 60) {
        startCooldownTimer(60 - elapsedSec);
      }
    }
  }

  listEl.innerHTML = data.map(row => {
    const displayName = row.author_name && row.author_name.trim()
      ? row.author_name.trim()
      : row.author_email.split("@")[0];
    const isOwner = currentUser && currentUser.id === row.user_id;
    const canDelete = isAdmin || isOwner;

    const badgeText = row.badge_label ? row.badge_label.trim() : "";
    const isArch = badgeText === "ARCHITECT";

    return `
      <div class="gb-item">
        <div class="gb-head">
          <span class="gb-author">
            <strong>${escapeHtml(displayName)}</strong>
            ${badgeText ? `<span class="user-badge-tag ${isArch ? "architect" : ""}">[${escapeHtml(badgeText)}]</span>` : ""}
            <span style="margin-left:6px;">(${escapeHtml(row.author_email)})</span>
          </span>
          <div class="gb-actions">
            <span>${new Date(row.created_at).toLocaleString("ko-KR")}</span>
            ${canDelete ? `<button class="btn-sm" onclick="deleteGuestbook(${row.id})">DELETE</button>` : ""}
          </div>
        </div>
        <div class="gb-msg">${escapeHtml(row.message)}</div>
      </div>
    `;
  }).join("");
}

async function postGuestbook() {
  const statusEl = document.getElementById("gb-status");
  const nameEl = document.getElementById("gb-name");
  const inputEl = document.getElementById("gb-input");
  const hpVal = document.getElementById("gb-website-hp").value;

  if (hpVal) return;

  const authorName = nameEl.value.trim();
  const message = inputEl.value.trim();

  if (!currentUser) {
    statusEl.innerText = "먼저 로그인해 주세요.";
    openAuthModal("signin");
    return;
  }
  if (!authorName) { statusEl.innerText = "방명록에 표시할 이름을 입력하세요."; nameEl.focus(); return; }
  if (!message) { statusEl.innerText = "메시지를 입력하세요."; inputEl.focus(); return; }

  statusEl.innerText = "POSTING...";
  localStorage.setItem("gb_display_name_" + currentUser.id, authorName);
  const badgeLabel = getActiveBadgeLabelForPost();

  const { error } = await sb.from("guestbook").insert({
    user_id: currentUser.id,
    author_email: currentUser.email,
    author_name: authorName,
    badge_label: badgeLabel,
    message
  });

  if (error) {
    if (error.message.includes("row-level security")) {
      statusEl.innerText = "스팸 방지를 위해 60초 쿨다운이 적용 중입니다. 잠시 후 다시 시도해 주세요.";
      startCooldownTimer(60);
    } else {
      statusEl.innerText = "ERROR : " + error.message;
    }
    return;
  }

  if (currentUserProfile) {
    const nextPosts = (currentUserProfile.post_count || 0) + 1;
    const unlocked = [...(currentUserProfile.unlocked_badges || ["guest", "chronicle"])].filter(c => c !== "scribe_5");
    if (nextPosts >= 1 && !unlocked.includes("scribe_1")) unlocked.push("scribe_1");

    currentUserProfile.post_count = nextPosts;
    currentUserProfile.unlocked_badges = unlocked;
    renderBadgePanel();

    await sb
      .from("user_profiles")
      .update({ post_count: nextPosts, unlocked_badges: unlocked, updated_at: new Date().toISOString() })
      .eq("user_id", currentUser.id);
  }

  statusEl.innerText = "";
  inputEl.value = "";
  startCooldownTimer(60);
  loadGuestbook();
}

async function deleteGuestbook(id) {
  if (!currentUser) return;
  if (!confirm("이 방명록 댓글을 삭제하시겠습니까?")) return;

  const statusEl = document.getElementById("gb-status");
  const { error } = await sb.from("guestbook").delete().eq("id", id);
  if (error) {
    statusEl.innerText = "DELETE ERROR : " + error.message;
  } else {
    statusEl.innerText = "";
    loadGuestbook();
  }
}

// =========================================================
// INITIALIZE ON LOAD & MOBILE ORIENTATION RECOVERY
// =========================================================
window.addEventListener("DOMContentLoaded", async () => {
  startBioLiveClock();
  trackAndRenderSiteVisits();
  const arcDateEl = document.getElementById("arc-date");
  if (arcDateEl && !arcDateEl.value) arcDateEl.value = getTodayKST();
  const { data } = await sb.auth.getSession();
  await updateAuthUI(data?.session?.user || null);

  const rawHash = (window.location.hash || "").replace(/^#/, "").toLowerCase();
  if (rawHash === "report-stocks") {
    currentReportSubTab = "stocks";
    switchTab("report");
  } else if (rawHash === "sculpture") {
    switchTab("anatomy");
  } else if (["anatomy3d", "anatomy", "archive", "bio", "guestbook", "report", "footprints"].includes(rawHash)) {
    switchTab(rawHash);
  }

  const runDeferredSecondaryLoads = () => {
    if (rawHash !== "archive") loadArchives();
    if (rawHash !== "guestbook") loadGuestbook();
  };
  if (!rawHash || rawHash === "anatomy3d") {
    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(runDeferredSecondaryLoads, { timeout: 1800 });
    } else {
      setTimeout(runDeferredSecondaryLoads, 900);
    }
  } else {
    runDeferredSecondaryLoads();
  }
});

let viewportRecoverTimer = null;
function recoverViewportAfterRotate() {
  if (viewportRecoverTimer) clearTimeout(viewportRecoverTimer);
  viewportRecoverTimer = setTimeout(() => {
    document.documentElement.scrollLeft = 0;
    document.body.scrollLeft = 0;
    if (typeof resizeAnatomyViewport === "function") {
      resizeAnatomyViewport();
    }
    if (typeof fpMap !== "undefined" && fpMap) {
      fpMap.invalidateSize();
    }
  }, 260);
}

window.addEventListener("orientationchange", recoverViewportAfterRotate);
window.addEventListener("resize", recoverViewportAfterRotate);
