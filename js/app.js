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

function openKnotStudyModal() {
  const modal = document.getElementById("sec-anatomy");
  if (!modal) return;
  modal.classList.add("active");
  ensureSculptureEngine()
    .then(() => {
      if (typeof resizeAnatomyViewport === "function") {
        requestAnimationFrame(() => resizeAnatomyViewport());
      }
    })
    .catch(err => console.warn("[SCULPTURE] Lazy load failed:", err));
}

function closeKnotStudyModal() {
  const modal = document.getElementById("sec-anatomy");
  if (modal) modal.classList.remove("active");
}

window.openKnotStudyModal = openKnotStudyModal;
window.closeKnotStudyModal = closeKnotStudyModal;
window.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape") closeKnotStudyModal();
});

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
// 2. NAVIGATION & MOBILE HAMBURGER DRAWER
// =========================================================
function setMobileMenuOpen(open) {
  const toggleBtn = document.getElementById("mobile-menu-toggle");
  const drawer = document.getElementById("mobile-nav-drawer");
  const backdrop = document.getElementById("mobile-nav-backdrop");
  if (!drawer || !backdrop) return;

  const next = Boolean(open);
  drawer.classList.toggle("is-open", next);
  backdrop.classList.toggle("is-open", next);
  drawer.setAttribute("aria-hidden", next ? "false" : "true");
  backdrop.setAttribute("aria-hidden", next ? "false" : "true");
  if (toggleBtn) {
    toggleBtn.classList.toggle("is-open", next);
    toggleBtn.setAttribute("aria-expanded", next ? "true" : "false");
    toggleBtn.setAttribute("aria-label", next ? "메뉴 닫기" : "메뉴 열기");
  }
  document.body.classList.toggle("mobile-nav-open", next);
}

function openMobileMenu() {
  setMobileMenuOpen(true);
}

function closeMobileMenu() {
  setMobileMenuOpen(false);
}

function toggleMobileMenu() {
  const drawer = document.getElementById("mobile-nav-drawer");
  setMobileMenuOpen(!(drawer && drawer.classList.contains("is-open")));
}

window.openMobileMenu = openMobileMenu;
window.closeMobileMenu = closeMobileMenu;
window.toggleMobileMenu = toggleMobileMenu;

(function initMobileNavDrawer() {
  const bind = () => {
    const toggleBtn = document.getElementById("mobile-menu-toggle");
    const closeBtn = document.getElementById("mobile-menu-close");
    const backdrop = document.getElementById("mobile-nav-backdrop");
    if (toggleBtn && !toggleBtn.dataset.mobileBound) {
      toggleBtn.dataset.mobileBound = "1";
      toggleBtn.addEventListener("click", toggleMobileMenu);
    }
    if (closeBtn && !closeBtn.dataset.mobileBound) {
      closeBtn.dataset.mobileBound = "1";
      closeBtn.addEventListener("click", closeMobileMenu);
    }
    if (backdrop && !backdrop.dataset.mobileBound) {
      backdrop.dataset.mobileBound = "1";
      backdrop.addEventListener("click", closeMobileMenu);
    }
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bind, { once: true });
  } else {
    bind();
  }
  window.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") {
      const drawer = document.getElementById("mobile-nav-drawer");
      if (drawer && drawer.classList.contains("is-open")) {
        closeMobileMenu();
      }
    }
  });
})();

function switchTab(tabName) {
  const secEl = document.getElementById("sec-" + tabName);
  const navEl = document.getElementById("nav-" + tabName);
  if (!secEl || !navEl) {
    tabName = "anatomy3d";
  }

  document.querySelectorAll(".section").forEach(sec => sec.classList.remove("active"));
  document.querySelectorAll(".nav-btn").forEach(btn => btn.classList.remove("active"));
  const targetSec = document.getElementById("sec-" + tabName);
  const targetNav = document.getElementById("nav-" + tabName);
  if (targetSec) targetSec.classList.add("active");
  if (targetNav) targetNav.classList.add("active");
  document.querySelectorAll("[data-mobile-tab]").forEach((btn) => {
    btn.classList.toggle("active", btn.getAttribute("data-mobile-tab") === tabName);
  });
  closeMobileMenu();

  if (tabName === "anatomy3d" && typeof window.resizeAnatomy3dViewer === "function") {
    window.resizeAnatomy3dViewer();
  }
  if (tabName === "anatomy") {
    openKnotStudyModal();
    return;
  }
  closeKnotStudyModal();
  if (tabName === "archive") loadArchives();
  if (tabName === "bio") updateBioTelemetry();
  if (tabName === "guestbook") loadGuestbook();
  if (tabName === "footprints") {
    if (typeof loadFootprintsHub === "function") {
      loadFootprintsHub();
    }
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
  const mobileAuthStatus = document.getElementById("mobile-auth-status");
  const loggedOutBox = document.getElementById("auth-logged-out");
  const loggedInBox = document.getElementById("auth-logged-in");
  const userInfo = document.getElementById("auth-user-info");
  const gbLoginPrompt = document.getElementById("gb-login-prompt");
  const adminArchiveBox = document.getElementById("admin-archive-box");
  const badgePanel = document.getElementById("badge-panel");
  const adminGrantBox = document.getElementById("admin-badge-grant-box");
  const adminNavEls = document.querySelectorAll(".admin-only");

  if (user) {
    const isAdmin = user.email === ADMIN_EMAIL;
    headerStatus.classList.add("signed-in");
    headerStatus.innerHTML = `${escapeHtml(user.email)} ${isAdmin ? '<span class="badge-admin">ADMIN</span>' : ''}`;
    if (mobileAuthStatus) {
      mobileAuthStatus.classList.add("signed-in");
      mobileAuthStatus.innerHTML = `${escapeHtml(user.email)} ${isAdmin ? '<span class="badge-admin">ADMIN</span>' : ''}`;
    }
    loggedOutBox.style.display = "none";
    loggedInBox.style.display = "flex";
    userInfo.innerHTML = `SIGNED IN AS <strong>${escapeHtml(user.email)}</strong> ${isAdmin ? '<span class="badge-admin">ADMIN</span>' : ''}`;
    if (gbLoginPrompt) gbLoginPrompt.style.display = "none";
    if (adminArchiveBox) adminArchiveBox.style.display = isAdmin ? "block" : "none";
    if (badgePanel) badgePanel.style.display = "block";
    if (adminGrantBox) adminGrantBox.style.display = isAdmin ? "block" : "none";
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
  } else {
    currentUserProfile = null;
    headerStatus.classList.remove("signed-in");
    headerStatus.innerText = "SIGN IN";
    if (mobileAuthStatus) {
      mobileAuthStatus.classList.remove("signed-in");
      mobileAuthStatus.innerText = "SIGN IN";
    }
    loggedOutBox.style.display = "block";
    loggedInBox.style.display = "none";
    if (gbLoginPrompt) gbLoginPrompt.style.display = "flex";
    if (adminArchiveBox) adminArchiveBox.style.display = "none";
    if (badgePanel) badgePanel.style.display = "none";
    if (adminGrantBox) adminGrantBox.style.display = "none";
    adminNavEls.forEach(el => el.style.display = "none");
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

const ARCHIVE_DEFAULT_CATEGORIES = ["TRAVEL", "EXHIBITION", "STUDY", "WORK", "DAILY", "여행", "전시회", "공부·물리치료", "작업", "일상"];
let arcPublishDates = [];
let editArchiveDates = [];
let editMediaDraft = []; // [{ url, type: 'image'|'video', location }]
let editRemovedUrls = [];
let editReplaceTargetIdx = -1;

function getArchiveCategoryLabel(catCode) {
  const raw = String(catCode || "DAILY").trim();
  const key = raw.toUpperCase();
  if (ARCHIVE_CATEGORY_META[key] && ARCHIVE_CATEGORY_META[key].label) {
    return ARCHIVE_CATEGORY_META[key].label;
  }
  return raw || "일상";
}

function getArchiveCategoryKey(catCode) {
  return String(catCode || "DAILY").trim().toUpperCase();
}

function getArchiveDates(item) {
  if (!item) return [];
  const set = new Set();
  if (Array.isArray(item.dates)) {
    item.dates.forEach(d => {
      const s = String(d || "").trim().slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(s)) set.add(s);
    });
  }
  if (set.size === 0) {
    const base = getArchiveRecordDate(item);
    if (base) set.add(base);
  }
  return [...set].sort();
}

function formatArchiveDateDisplay(item) {
  const dates = getArchiveDates(item);
  if (dates.length === 0) return "";
  if (dates.length === 1) return dates[0];
  // Check consecutive days
  let consecutive = true;
  for (let i = 1; i < dates.length; i++) {
    const prev = new Date(dates[i - 1] + "T00:00:00Z").getTime();
    const cur = new Date(dates[i] + "T00:00:00Z").getTime();
    if (Math.round((cur - prev) / 86400000) !== 1) {
      consecutive = false;
      break;
    }
  }
  if (consecutive) {
    return `${dates[0]} ~ ${dates[dates.length - 1]} (${dates.length}일)`;
  }
  return `${dates[0]} 외 ${dates.length - 1}일`;
}

function renderArchiveDateChips(prefix) {
  const arr = prefix === "edit-arc" ? editArchiveDates : arcPublishDates;
  const el = document.getElementById(prefix + "-dates-chips");
  if (!el) return;
  if (!arr || arr.length === 0) {
    el.innerHTML = `<span style="font-size:0.68rem; color:var(--muted);">선택된 날짜 없음 (기본: 입력란 날짜)</span>`;
    return;
  }
  el.innerHTML = arr.map(d => `
    <span class="arc-date-chip">
      <span>${escapeHtml(d)}</span>
      <button type="button" onclick="removeArchiveDateChip('${prefix}', '${escapeHtml(d)}')" aria-label="${escapeHtml(d)} 제거">×</button>
    </span>
  `).join("");
}

function addArchiveDateChip(prefix) {
  const input = document.getElementById(prefix + "-date");
  if (!input || !input.value) return;
  const val = input.value.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) return;
  const arr = prefix === "edit-arc" ? editArchiveDates : arcPublishDates;
  if (!arr.includes(val)) {
    arr.push(val);
    arr.sort();
  }
  renderArchiveDateChips(prefix);
}

function removeArchiveDateChip(prefix, dateStr) {
  if (prefix === "edit-arc") {
    editArchiveDates = editArchiveDates.filter(d => d !== dateStr);
  } else {
    arcPublishDates = arcPublishDates.filter(d => d !== dateStr);
  }
  renderArchiveDateChips(prefix);
}

function isVideoUrl(url) {
  if (!url) return false;
  const s = String(url).split("?")[0].toLowerCase();
  return /\.(mp4|webm|mov|m4v|ogv)$/.test(s) || /^data:video\//.test(String(url).toLowerCase());
}

function isVideoFile(file) {
  if (!file) return false;
  if (file.type && file.type.startsWith("video/")) return true;
  return /\.(mp4|webm|mov|m4v)$/i.test(file.name || "");
}

function getVideoMetadata(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    v.preload = "metadata";
    v.muted = true;
    const cleanup = () => URL.revokeObjectURL(url);
    v.onloadedmetadata = () => {
      const info = { duration: v.duration || 0, width: v.videoWidth || 0, height: v.videoHeight || 0 };
      cleanup();
      resolve(info);
    };
    v.onerror = () => {
      cleanup();
      reject(new Error("동영상 메타데이터를 읽을 수 없습니다."));
    };
    v.src = url;
  });
}

async function compressArchiveVideo(rawFile, statusEl, labelPrefix = "") {
  const meta = await getVideoMetadata(rawFile);
  if (meta.duration > 30.5) {
    throw new Error(`30초 초과 영상은 업로드할 수 없습니다 (${Math.ceil(meta.duration)}초). 30초 이하로 자른 뒤 다시 올려 주세요.`);
  }
  // If browser supports Canvas + MediaRecorder WebM re-encode, downscale longest edge to 720p & cap bitrate
  const canRecord = typeof MediaRecorder !== "undefined" && typeof HTMLCanvasElement !== "undefined";
  const mimeCandidates = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
  const chosenMime = canRecord ? mimeCandidates.find(m => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) : null;

  if (!chosenMime || rawFile.size <= 1.2 * 1024 * 1024) {
    if (rawFile.size > 4.1 * 1024 * 1024) {
      throw new Error(`브라우저 영상 압축 미지원 환경에서 4MB 초과 영상은 올릴 수 없습니다 (${(rawFile.size / 1024 / 1024).toFixed(1)}MB).`);
    }
    return rawFile;
  }

  if (statusEl) statusEl.innerText = `${labelPrefix} 영상 경량화 중 (720p · ${Math.ceil(meta.duration)}초)...`;
  return new Promise(resolve => {
    const objUrl = URL.createObjectURL(rawFile);
    const video = document.createElement("video");
    video.src = objUrl;
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";

    const finishFallback = () => {
      URL.revokeObjectURL(objUrl);
      if (rawFile.size > 4.1 * 1024 * 1024) {
        resolve(null);
      } else {
        resolve(rawFile);
      }
    };

    video.onloadedmetadata = async () => {
      try {
        const maxDim = 720;
        let tw = video.videoWidth || 640;
        let th = video.videoHeight || 360;
        if (Math.max(tw, th) > maxDim) {
          const s = maxDim / Math.max(tw, th);
          tw = Math.max(2, Math.round((tw * s) / 2) * 2);
          th = Math.max(2, Math.round((th * s) / 2) * 2);
        }
        const canvas = document.createElement("canvas");
        canvas.width = tw;
        canvas.height = th;
        const ctx = canvas.getContext("2d");
        const stream = canvas.captureStream(24);
        const rec = new MediaRecorder(stream, { mimeType: chosenMime, videoBitsPerSecond: 750000 });
        const chunks = [];
        rec.ondataavailable = e => { if (e.data && e.data.size > 0) chunks.push(e.data); };
        rec.onstop = () => {
          URL.revokeObjectURL(objUrl);
          const blob = new Blob(chunks, { type: "video/webm" });
          const baseName = (rawFile.name || "clip").replace(/\.[^.]+$/, "");
          const outFile = new File([blob], baseName + ".webm", { type: "video/webm" });
          resolve(outFile.size < rawFile.size ? outFile : rawFile);
        };
        rec.start(250);
        await video.play();
        const drawFrame = () => {
          if (video.paused || video.ended) {
            if (rec.state !== "inactive") rec.stop();
            return;
          }
          ctx.drawImage(video, 0, 0, tw, th);
          requestAnimationFrame(drawFrame);
        };
        drawFrame();
        video.onended = () => {
          if (rec.state !== "inactive") rec.stop();
        };
      } catch (_) {
        finishFallback();
      }
    };
    video.onerror = finishFallback;
  });
}

function renderArchiveCategoryFilterChips() {
  const wrap = document.getElementById("arc-category-filters");
  const datalist = document.getElementById("arc-category-datalist");
  const seen = new Map();
  (cachedArchives || []).forEach(item => {
    const raw = String(item.category || "DAILY").trim();
    const key = getArchiveCategoryKey(raw);
    if (key && !seen.has(key)) seen.set(key, getArchiveCategoryLabel(raw));
  });

  if (datalist) {
    const suggestions = new Set(ARCHIVE_DEFAULT_CATEGORIES);
    (cachedArchives || []).forEach(item => {
      const raw = String(item.category || "").trim();
      if (raw) suggestions.add(raw);
    });
    datalist.innerHTML = [...suggestions].map(c => `<option value="${escapeHtml(c)}"></option>`).join("");
  }

  if (!wrap) return;
  const btns = [`<button type="button" class="btn-outline ${currentArchiveCategory === "ALL" ? "active" : ""}" data-cat="ALL" onclick="setArchiveCategory('ALL')">전체</button>`];
  for (const [key, label] of seen.entries()) {
    const isAct = currentArchiveCategory === key;
    btns.push(`<button type="button" class="btn-outline ${isAct ? "active" : ""}" data-cat="${escapeHtml(key)}" onclick="setArchiveCategory('${escapeHtml(key)}')">${escapeHtml(label)}</button>`);
  }
  wrap.innerHTML = btns.join("");
}

function getArchiveLocations(item) {
  if (!item) return [];
  const out = [];
  const seen = new Set();
  const pushLoc = (loc) => {
    if (!loc || typeof loc !== "object") return;
    const lat = Number(loc.lat ?? loc.latitude);
    const lng = Number(loc.lng ?? loc.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return;
    const gridId = loc.grid_id
      || (window.KOREA_DOT_GRID && window.KOREA_DOT_GRID.snapToLandCell(lat, lng))
      || null;
    const dedupKey = gridId || `${lat.toFixed(3)},${lng.toFixed(3)}`;
    if (seen.has(dedupKey)) return;
    seen.add(dedupKey);
    out.push({
      lat: Number(lat.toFixed(5)),
      lng: Number(lng.toFixed(5)),
      taken_at: loc.taken_at || null,
      source: loc.source || "manual",
      grid_id: gridId
    });
  };
  if (Array.isArray(item.locations)) {
    item.locations.forEach(pushLoc);
  }
  if (item.lat !== null && item.lat !== undefined && item.lng !== null && item.lng !== undefined) {
    pushLoc({ lat: item.lat, lng: item.lng, source: "manual" });
  }
  return out;
}

function applyArchiveLocationPreset(prefix, val) {
  const latEl = document.getElementById(prefix + "-lat");
  const lngEl = document.getElementById(prefix + "-lng");
  const nameEl = document.getElementById(prefix + "-location");
  if (!val) return;
  const parts = String(val).split(",");
  if (parts.length >= 2) {
    if (latEl) latEl.value = parts[0];
    if (lngEl) lngEl.value = parts[1];
    if (parts[2] && nameEl && !nameEl.value.trim()) {
      nameEl.value = parts[2];
    }
  }
}

let exifrLoadPromise = null;
function ensureExifr() {
  if (typeof window !== "undefined" && window.exifr && typeof window.exifr.parse === "function") {
    return Promise.resolve(window.exifr);
  }
  if (exifrLoadPromise) return exifrLoadPromise;
  exifrLoadPromise = new Promise(resolve => {
    const s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/exifr@7.1.3/dist/lite.umd.js";
    s.async = true;
    const timer = setTimeout(() => resolve(null), 3500);
    s.onload = () => {
      clearTimeout(timer);
      resolve(window.exifr || null);
    };
    s.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    document.head.appendChild(s);
  });
  return exifrLoadPromise;
}

function parseJpegExifGpsFallback(arrayBuffer) {
  if (!arrayBuffer || arrayBuffer.byteLength < 12) return null;
  const view = new DataView(arrayBuffer);
  if (view.getUint16(0, false) !== 0xFFD8) return null;

  let offset = 2;
  while (offset + 4 <= view.byteLength) {
    const marker = view.getUint16(offset, false);
    offset += 2;
    if (marker === 0xFFDA || marker === 0xFFD9) break;
    const segLen = view.getUint16(offset, false);
    if (segLen < 2 || offset + segLen > view.byteLength) break;

    if (marker === 0xFFE1 && segLen >= 16) {
      const sig = String.fromCharCode(
        view.getUint8(offset + 2),
        view.getUint8(offset + 3),
        view.getUint8(offset + 4),
        view.getUint8(offset + 5)
      );
      if (sig === "Exif") {
        const tiffStart = offset + 8;
        if (tiffStart + 8 > view.byteLength) return null;
        const endian = view.getUint16(tiffStart, false);
        const le = endian === 0x4949;
        if (!le && endian !== 0x4D4D) return null;
        if (view.getUint16(tiffStart + 2, le) !== 42) return null;

        const readAscii = (valOffset, count) => {
          let s = "";
          const abs = tiffStart + valOffset;
          if (abs + count > view.byteLength) return "";
          for (let i = 0; i < count; i++) {
            const ch = view.getUint8(abs + i);
            if (ch === 0) break;
            s += String.fromCharCode(ch);
          }
          return s.trim();
        };

        const readRationals = (valOffset, count) => {
          const out = [];
          const abs = tiffStart + valOffset;
          for (let i = 0; i < count; i++) {
            if (abs + i * 8 + 8 > view.byteLength) return null;
            const num = view.getUint32(abs + i * 8, le);
            const den = view.getUint32(abs + i * 8 + 4, le);
            out.push(den ? num / den : 0);
          }
          return out;
        };

        const parseIfd = (ifdRelOffset) => {
          const map = {};
          const abs = tiffStart + ifdRelOffset;
          if (abs + 2 > view.byteLength) return map;
          const entries = view.getUint16(abs, le);
          for (let i = 0; i < entries; i++) {
            const eo = abs + 2 + i * 12;
            if (eo + 12 > view.byteLength) break;
            const tag = view.getUint16(eo, le);
            const type = view.getUint16(eo + 2, le);
            const count = view.getUint32(eo + 4, le);
            const rawVal = view.getUint32(eo + 8, le);
            map[tag] = { type, count, rawVal, eo };
          }
          return map;
        };

        const ifd0 = parseIfd(view.getUint32(tiffStart + 4, le));
        let takenAt = null;
        if (ifd0[0x8769]) {
          const exifIfd = parseIfd(ifd0[0x8769].rawVal);
          const dtTag = exifIfd[0x9003] || exifIfd[0x9004];
          if (dtTag && dtTag.count >= 10) {
            const rawDt = readAscii(dtTag.rawVal, Math.min(dtTag.count, 32));
            if (/^\d{4}:\d{2}:\d{2}/.test(rawDt)) {
              takenAt = rawDt.slice(0, 10).replace(/:/g, "-") + "T" + rawDt.slice(11, 19);
            }
          }
        }
        if (!ifd0[0x8825]) return null;
        const gpsIfd = parseIfd(ifd0[0x8825].rawVal);
        if (!gpsIfd[0x0002] || !gpsIfd[0x0004]) return null;

        const readRef = (entry) => {
          if (!entry) return "";
          if (entry.count <= 4) {
            return String.fromCharCode(view.getUint8(entry.eo + 8)).toUpperCase();
          }
          return readAscii(entry.rawVal, entry.count).toUpperCase().slice(0, 1);
        };
        const latRef = readRef(gpsIfd[0x0001]) || "N";
        const lngRef = readRef(gpsIfd[0x0003]) || "E";
        const latDms = readRationals(gpsIfd[0x0002].rawVal, 3);
        const lngDms = readRationals(gpsIfd[0x0004].rawVal, 3);
        if (!latDms || !lngDms) return null;

        let lat = latDms[0] + latDms[1] / 60 + latDms[2] / 3600;
        let lng = lngDms[0] + lngDms[1] / 60 + lngDms[2] / 3600;
        if (latRef === "S") lat = -lat;
        if (lngRef === "W") lng = -lng;
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) return null;
        return { lat, lng, taken_at: takenAt };
      }
    }
    offset += segLen;
  }
  return null;
}

async function extractImageExifLocation(rawFile) {
  if (!rawFile) return null;
  let lat = null;
  let lng = null;
  let takenAt = null;

  try {
    const exifr = await ensureExifr();
    if (exifr && typeof exifr.parse === "function") {
      const meta = await exifr.parse(rawFile, { gps: true, pick: ["DateTimeOriginal", "CreateDate"] });
      if (meta && Number.isFinite(Number(meta.latitude)) && Number.isFinite(Number(meta.longitude))) {
        lat = Number(meta.latitude);
        lng = Number(meta.longitude);
        const dt = meta.DateTimeOriginal || meta.CreateDate;
        if (dt instanceof Date && !Number.isNaN(dt.getTime())) {
          takenAt = dt.toISOString();
        } else if (typeof dt === "string") {
          takenAt = dt;
        }
      }
    }
  } catch (_) {}

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    try {
      const buf = await rawFile.arrayBuffer();
      const fb = parseJpegExifGpsFallback(buf);
      if (fb) {
        lat = fb.lat;
        lng = fb.lng;
        takenAt = takenAt || fb.taken_at;
      }
    } catch (_) {}
  }

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const gridId = window.KOREA_DOT_GRID ? window.KOREA_DOT_GRID.snapToLandCell(lat, lng) : null;
  return {
    lat: Number(lat.toFixed(5)),
    lng: Number(lng.toFixed(5)),
    taken_at: takenAt,
    source: "exif",
    grid_id: gridId
  };
}

function updateArchiveFileHint(inputId, hintId, isSingleCover = false) {
  const input = document.getElementById(inputId);
  const hint = document.getElementById(hintId);
  if (!input || !hint) return;
  const files = input.files ? Array.from(input.files) : [];
  if (files.length === 0) {
    hint.innerText = "";
    return;
  }
  const baseText = isSingleCover
    ? `대표 썸네일 선택됨: ${files[0].name}`
    : `선택된 이미지: ${files.length}장 (업로드 시 2048px WebP 고화질 최적화)`;
  hint.innerText = baseText;

  Promise.all(files.map(f => extractImageExifLocation(f))).then(results => {
    const gpsCount = results.filter(Boolean).length;
    if (gpsCount > 0 && hint.innerText.startsWith(isSingleCover ? "대표 썸네일" : "선택된 이미지")) {
      hint.innerText = `${baseText} · GPS EXIF ${gpsCount}장 감지`;
    }
  }).catch(() => {});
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
  const media = [];
  const locations = [];
  const files = Array.from(fileList || []);
  let totalRawBytes = 0;
  let totalCompBytes = 0;
  const tag = labelPrefix ? `${labelPrefix} ` : "";

  for (let i = 0; i < files.length; i++) {
    const rawFile = files[i];
    totalRawBytes += rawFile.size || 0;
    const isVid = isVideoFile(rawFile);

    let file = rawFile;
    let exifLoc = null;
    if (isVid) {
      if (statusEl) statusEl.innerText = `${tag}동영상 길이 검사 중 (${i + 1}/${files.length})...`;
      const compressedVid = await compressArchiveVideo(rawFile, statusEl, tag);
      if (!compressedVid) {
        throw new Error(`VIDEO UPLOAD ERROR : ${i + 1}번째 영상이 용량 제한(4.1MB)을 초과합니다.`);
      }
      file = compressedVid;
    } else {
      // Extract EXIF GPS from original file BEFORE canvas compression strips metadata
      exifLoc = await extractImageExifLocation(rawFile);
      if (exifLoc) locations.push(exifLoc);
      if (statusEl) statusEl.innerText = `${tag}최적화 중 (${i + 1}/${files.length})...`;
      file = await compressArchiveImage(rawFile);
    }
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
    media.push({
      url: uploadedUrl,
      type: isVid ? "video" : "image",
      location: exifLoc || null
    });
  }

  return { urls, media, locations, totalRawBytes, totalCompBytes };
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
  renderArchiveCategoryFilterChips();
  renderArchives();
}

function renderArchives() {
  const listEl = document.getElementById("archive-list");
  const countEl = document.getElementById("arc-count-label");
  if (!listEl) return;

  let filtered = cachedArchives.filter(item => {
    if (currentArchiveCategory === "ALL") return true;
    return getArchiveCategoryKey(item.category) === getArchiveCategoryKey(currentArchiveCategory);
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

    const dateDisplay = formatArchiveDateDisplay(item);
    const catLabel = getArchiveCategoryLabel(item.category);
    const locationText = (item.location_name || "").trim();
    const itemLocs = getArchiveLocations(item);
    const hasGps = itemLocs.length > 0;
    const curUrl = imgs[curIdx] || "";
    const curIsVid = isVideoUrl(curUrl);

    const mediaHtml = imgs.length > 0 ? `
      <div class="arc-media-wrap">
        ${curIsVid
          ? `<video id="arc-img-${item.id}" class="arc-slide-video" src="${escapeHtml(curUrl)}" muted loop playsinline controls preload="metadata" onclick="event.stopPropagation()"></video><span class="arc-video-badge">VIDEO</span>`
          : `<img id="arc-img-${item.id}" class="arc-slide-img" src="${escapeHtml(curUrl)}" alt="${escapeHtml(item.title)}" onclick="openArchiveLightbox(${item.id})" />`}
        ${imgs.length > 1 ? `
          <button type="button" class="arc-slide-btn prev" onclick="stepArchiveCardSlide(event, ${item.id}, -1)" aria-label="이전 미디어">‹</button>
          <button type="button" class="arc-slide-btn next" onclick="stepArchiveCardSlide(event, ${item.id}, 1)" aria-label="다음 미디어">›</button>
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
              <span class="archive-meta">${escapeHtml(dateDisplay)}</span>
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
          ${(locationText || hasGps) ? `<div class="arc-location-line">◎ ${escapeHtml(locationText || "위치 기록")}${hasGps ? ` <span class="arc-gps-chip">GPS ${itemLocs.length}</span>` : ""}</div>` : ""}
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
  const locs = getArchiveLocations(item);

  lightboxState = {
    archiveId: item.id,
    archiveItem: item,
    images: imgs,
    index: startIdx,
    title: item.title || "",
    meta: `${recordDate} · ${catLabel}${loc ? ` · ${loc}` : ""}`,
    desc: (item.description || "").trim(),
    locations: locs
  };

  renderLightboxThumbnails();
  renderArchiveLightbox(0);

  const locStrip = document.getElementById("lb-location-strip");
  const locSummary = document.getElementById("lb-loc-summary");
  const locCoords = document.getElementById("lb-loc-coords");
  const miniCanvas = document.getElementById("lb-mini-map");
  if (locStrip) {
    if (locs.length > 0) {
      locStrip.style.display = "flex";
      const regionNames = [...new Set(locs.map(l =>
        window.KOREA_DOT_GRID ? window.KOREA_DOT_GRID.getRegionLabel(l.lat, l.lng) : "대한민국"
      ))];
      if (locSummary) {
        locSummary.innerText = loc ? `${loc} (${regionNames.join(", ")})` : regionNames.join(", ");
      }
      if (locCoords) {
        const first = locs[0];
        locCoords.innerText = locs.length > 1
          ? `위치 ${locs.length}곳 기록 · 대표 ${first.lat.toFixed(3)}, ${first.lng.toFixed(3)}`
          : `좌표 ${first.lat.toFixed(3)}, ${first.lng.toFixed(3)} · ${first.source === "exif" ? "EXIF GPS" : "MANUAL"}`;
      }
      if (miniCanvas && typeof window.renderArchiveMiniDotMap === "function") {
        window.renderArchiveMiniDotMap(miniCanvas, locs);
      }
    } else {
      locStrip.style.display = "none";
    }
  }

  document.getElementById("archive-lightbox").classList.add("open");
}

function openCurrentLightboxInFootprints() {
  const item = lightboxState && lightboxState.archiveItem;
  if (!item) return;
  closeArchiveLightbox();
  if (typeof window.focusArchiveOnFootprints === "function") {
    window.focusArchiveOnFootprints(item);
  } else {
    switchTab("footprints");
  }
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
  const vidEl = document.getElementById("lb-video");
  const titleEl = document.getElementById("lb-title");
  const metaEl = document.getElementById("lb-meta");
  const descEl = document.getElementById("lb-desc");
  const prevBtn = document.getElementById("lb-prev");
  const nextBtn = document.getElementById("lb-next");

  const nextUrl = images[index] || "";
  const isVid = isVideoUrl(nextUrl);
  if (isVid && vidEl) {
    if (imgEl) imgEl.style.display = "none";
    vidEl.style.display = "block";
    vidEl.src = nextUrl;
    vidEl.load();
  } else {
    if (vidEl) {
      vidEl.pause();
      vidEl.removeAttribute("src");
      vidEl.style.display = "none";
    }
    if (imgEl) {
      imgEl.style.display = "block";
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
  const baseDate = document.getElementById("arc-date").value || getTodayKST();
  const finalDates = arcPublishDates.length > 0 ? [...arcPublishDates].sort() : [baseDate];
  const recordDate = finalDates[0];
  const category = (document.getElementById("arc-category").value || "").trim() || "DAILY";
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
    let extractedLocs = [];
    let totalRawBytes = 0;
    let totalCompBytes = 0;

    if (thumbInput && thumbInput.files && thumbInput.files.length > 0) {
      const thumbRes = await uploadArchiveImageFiles([thumbInput.files[0]], statusEl, "[대표 썸네일]");
      uploadedUrls.push(...thumbRes.urls);
      if (Array.isArray(thumbRes.locations)) extractedLocs.push(...thumbRes.locations);
      totalRawBytes += thumbRes.totalRawBytes;
      totalCompBytes += thumbRes.totalCompBytes;
    }

    if (fileInput.files && fileInput.files.length > 0) {
      const res = await uploadArchiveImageFiles(fileInput.files, statusEl);
      uploadedUrls.push(...res.urls);
      if (Array.isArray(res.locations)) extractedLocs.push(...res.locations);
      totalRawBytes += res.totalRawBytes;
      totalCompBytes += res.totalCompBytes;
    }

    const manLat = parseFloat((document.getElementById("arc-lat") || {}).value);
    const manLng = parseFloat((document.getElementById("arc-lng") || {}).value);
    if (Number.isFinite(manLat) && Number.isFinite(manLng)) {
      extractedLocs.push({
        lat: Number(manLat.toFixed(5)),
        lng: Number(manLng.toFixed(5)),
        taken_at: recordDate,
        source: "manual",
        grid_id: window.KOREA_DOT_GRID ? window.KOREA_DOT_GRID.snapToLandCell(manLat, manLng) : null
      });
    }
    const finalLocs = getArchiveLocations({ locations: extractedLocs });

    let sizeSummary = "";
    if (totalRawBytes > 0) {
      const rawMB = (totalRawBytes / 1024 / 1024).toFixed(1);
      const compMB = (totalCompBytes / 1024 / 1024).toFixed(1);
      sizeSummary = ` · ${rawMB}MB → ${compMB}MB`;
    }

    const payload = {
      title,
      description,
      record_date: recordDate,
      dates: finalDates,
      category,
      location_name: locationName || null,
      image_url: uploadedUrls[0] || "",
      image_urls: uploadedUrls,
      media: uploadedUrls.map(u => ({ url: u, type: isVideoUrl(u) ? "video" : "image" })),
      lat: finalLocs[0] ? finalLocs[0].lat : null,
      lng: finalLocs[0] ? finalLocs[0].lng : null,
      locations: finalLocs
    };

    let { error } = await sb.from("archives").insert(payload);
    if (error && /locations|dates|media|column|schema cache/i.test(String(error.message || ""))) {
      delete payload.locations;
      delete payload.dates;
      delete payload.media;
      ({ error } = await sb.from("archives").insert(payload));
    }

    if (error) {
      statusEl.innerText = "PUBLISH ERROR : " + error.message;
    } else {
      const gpsNote = finalLocs.length > 0 ? ` · GPS ${finalLocs.length}곳` : "";
      statusEl.innerText = `PUBLISHED (${uploadedUrls.length}개${sizeSummary}${gpsNote}).`;
      arcPublishDates = [];
      renderArchiveDateChips("arc");
      document.getElementById("arc-title").value = "";
      document.getElementById("arc-desc").value = "";
      document.getElementById("arc-location").value = "";
      const latEl = document.getElementById("arc-lat");
      const lngEl = document.getElementById("arc-lng");
      const presetEl = document.getElementById("arc-loc-preset");
      if (latEl) latEl.value = "";
      if (lngEl) lngEl.value = "";
      if (presetEl) presetEl.value = "";
      if (thumbInput) thumbInput.value = "";
      fileInput.value = "";
      updateArchiveFileHint("arc-thumb-file", "arc-thumb-hint", true);
      updateArchiveFileHint("arc-file", "arc-file-hint");
      await loadArchives();
      if (typeof window.syncArchiveDotsToPublicMap === "function") {
        window.syncArchiveDotsToPublicMap(cachedArchives);
      }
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

function renderEditArchiveMediaList() {
  const listEl = document.getElementById("edit-arc-media-list");
  if (!listEl) return;
  if (!editMediaDraft || editMediaDraft.length === 0) {
    listEl.innerHTML = `<span style="font-size:0.74rem; color:var(--muted);">등록된 사진/영상이 없습니다.</span>`;
    return;
  }
  listEl.innerHTML = editMediaDraft.map((m, idx) => {
    const isCover = idx === 0;
    const isVid = m.type === "video" || isVideoUrl(m.url);
    return `
      <div class="arc-edit-media-card ${isCover ? "is-cover" : ""}">
        <div class="arc-edit-media-preview">
          ${isVid
            ? `<video src="${escapeHtml(m.url)}" muted preload="metadata"></video><span class="arc-video-badge">VIDEO</span>`
            : `<img src="${escapeHtml(m.url)}" alt="${idx + 1}" loading="lazy" />`}
        </div>
        <button type="button" class="arc-edit-media-cover-btn ${isCover ? "active" : ""}" onclick="setEditMediaCover(${idx})">${isCover ? "COVER" : `SET COVER #${idx + 1}`}</button>
        <div class="arc-edit-media-actions">
          <button type="button" onclick="moveEditMedia(${idx}, -1)" ${idx === 0 ? "disabled" : ""} title="앞으로 이동">◀</button>
          <button type="button" onclick="moveEditMedia(${idx}, 1)" ${idx === editMediaDraft.length - 1 ? "disabled" : ""} title="뒤로 이동">▶</button>
          <button type="button" onclick="triggerReplaceEditMedia(${idx})" title="새 파일로 교체">교체</button>
          <button type="button" class="is-danger" onclick="removeEditMedia(${idx})" title="삭제">✕</button>
        </div>
      </div>
    `;
  }).join("");
  const curInfo = document.getElementById("edit-arc-current-info");
  if (curInfo) curInfo.innerText = `현재 미디어: ${editMediaDraft.length}개 (삭제 대기: ${editRemovedUrls.length}개)`;
}

function setEditMediaCover(idx) {
  if (idx <= 0 || idx >= editMediaDraft.length) return;
  const [picked] = editMediaDraft.splice(idx, 1);
  editMediaDraft.unshift(picked);
  const coverEl = document.getElementById("edit-arc-cover-url");
  if (coverEl) coverEl.value = picked.url;
  renderEditArchiveMediaList();
}

function moveEditMedia(idx, delta) {
  const target = idx + delta;
  if (target < 0 || target >= editMediaDraft.length) return;
  const tmp = editMediaDraft[idx];
  editMediaDraft[idx] = editMediaDraft[target];
  editMediaDraft[target] = tmp;
  const coverEl = document.getElementById("edit-arc-cover-url");
  if (coverEl && editMediaDraft[0]) coverEl.value = editMediaDraft[0].url;
  renderEditArchiveMediaList();
}

function removeEditMedia(idx) {
  if (idx < 0 || idx >= editMediaDraft.length) return;
  const [removed] = editMediaDraft.splice(idx, 1);
  if (removed && removed.url) editRemovedUrls.push(removed.url);
  const coverEl = document.getElementById("edit-arc-cover-url");
  if (coverEl) coverEl.value = (editMediaDraft[0] && editMediaDraft[0].url) || "";
  renderEditArchiveMediaList();
}

function triggerReplaceEditMedia(idx) {
  editReplaceTargetIdx = idx;
  const inp = document.getElementById("edit-arc-replace-file");
  if (inp) {
    inp.value = "";
    inp.click();
  }
}

async function handleEditArchiveReplaceSelected(input) {
  const idx = editReplaceTargetIdx;
  if (idx < 0 || !input.files || !input.files[0]) return;
  const statusEl = document.getElementById("edit-arc-status");
  if (statusEl) statusEl.innerText = `#${idx + 1} 미디어 교체 업로드 중...`;
  try {
    const res = await uploadArchiveImageFiles([input.files[0]], statusEl, "[교체]");
    const newUrl = res.urls[0];
    if (newUrl && editMediaDraft[idx]) {
      editRemovedUrls.push(editMediaDraft[idx].url);
      editMediaDraft[idx] = {
        url: newUrl,
        type: isVideoUrl(newUrl) ? "video" : "image",
        location: (res.locations && res.locations[0]) || null
      };
      renderEditArchiveMediaList();
      if (statusEl) statusEl.innerText = `#${idx + 1} 미디어 교체 준비 완료 (SAVE CHANGES 클릭 시 저장).`;
    }
  } catch (err) {
    if (statusEl) statusEl.innerText = err.message || String(err);
  }
  editReplaceTargetIdx = -1;
}

function openArchiveEditModal(id) {
  const item = cachedArchives.find(a => a.id === id);
  if (!item) return;
  const imgs = getArchiveImages(item);
  const currentCover = imgs[0] || "";
  editRemovedUrls = [];
  editMediaDraft = imgs.map(u => ({ url: u, type: isVideoUrl(u) ? "video" : "image", location: null }));
  editArchiveDates = getArchiveDates(item);

  document.getElementById("edit-arc-id").value = item.id;
  document.getElementById("edit-arc-cover-url").value = currentCover;
  document.getElementById("edit-arc-date").value = editArchiveDates[0] || getArchiveRecordDate(item) || getTodayKST();
  renderArchiveDateChips("edit-arc");
  document.getElementById("edit-arc-category").value = String(item.category || "DAILY").trim();
  document.getElementById("edit-arc-location").value = item.location_name || "";
  const editLatEl = document.getElementById("edit-arc-lat");
  const editLngEl = document.getElementById("edit-arc-lng");
  const editPresetEl = document.getElementById("edit-arc-loc-preset");
  const existingLocs = getArchiveLocations(item);
  if (editLatEl) editLatEl.value = existingLocs[0] ? existingLocs[0].lat : "";
  if (editLngEl) editLngEl.value = existingLocs[0] ? existingLocs[0].lng : "";
  if (editPresetEl) editPresetEl.value = "";
  document.getElementById("edit-arc-title").value = item.title || "";
  document.getElementById("edit-arc-desc").value = item.description || "";
  document.getElementById("edit-arc-file").value = "";
  const thumbFileEl = document.getElementById("edit-arc-thumb-file");
  if (thumbFileEl) thumbFileEl.value = "";
  document.getElementById("edit-arc-append").checked = true;
  document.getElementById("edit-arc-thumb-hint").innerText = "";
  document.getElementById("edit-arc-file-hint").innerText = "";
  document.getElementById("edit-arc-status").innerText = "";

  renderEditArchiveMediaList();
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

  const baseDate = document.getElementById("edit-arc-date").value || getTodayKST();
  const finalDates = editArchiveDates.length > 0 ? [...editArchiveDates].sort() : [baseDate];
  const recordDate = finalDates[0];
  const category = (document.getElementById("edit-arc-category").value || "").trim() || "DAILY";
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
    const oldUrls = editMediaDraft.map(m => m.url);
    let finalUrls = [...oldUrls];
    let mergedLocs = [...getArchiveLocations(item)];
    editMediaDraft.forEach(m => { if (m.location) mergedLocs.push(m.location); });

    if (fileInput.files && fileInput.files.length > 0) {
      const res = await uploadArchiveImageFiles(fileInput.files, statusEl);
      const newUrls = res.urls;
      if (shouldAppend) {
        finalUrls = [...finalUrls, ...newUrls];
        if (Array.isArray(res.locations)) mergedLocs.push(...res.locations);
      } else {
        editRemovedUrls.push(...finalUrls);
        finalUrls = newUrls;
        mergedLocs = Array.isArray(res.locations) ? [...res.locations] : [];
      }
    }

    if (thumbInput && thumbInput.files && thumbInput.files.length > 0) {
      const thumbRes = await uploadArchiveImageFiles([thumbInput.files[0]], statusEl, "[대표 썸네일]");
      if (Array.isArray(thumbRes.locations)) mergedLocs.push(...thumbRes.locations);
      const newCover = thumbRes.urls[0];
      if (newCover) {
        finalUrls = [newCover, ...finalUrls.filter(u => u !== newCover)];
      }
    } else if (selectedCoverUrl && finalUrls.includes(selectedCoverUrl)) {
      finalUrls = [selectedCoverUrl, ...finalUrls.filter(u => u !== selectedCoverUrl)];
    }

    // Delete removed Supabase Storage objects safely
    const toRemovePaths = [...new Set(editRemovedUrls)]
      .filter(u => u && u.includes("/archive-images/") && !finalUrls.includes(u))
      .map(u => u.split("/archive-images/").pop())
      .filter(Boolean);
    if (toRemovePaths.length > 0) {
      await sb.storage.from("archive-images").remove(toRemovePaths).catch(() => {});
    }

    const editLat = parseFloat((document.getElementById("edit-arc-lat") || {}).value);
    const editLng = parseFloat((document.getElementById("edit-arc-lng") || {}).value);
    if (Number.isFinite(editLat) && Number.isFinite(editLng)) {
      mergedLocs.unshift({
        lat: Number(editLat.toFixed(5)),
        lng: Number(editLng.toFixed(5)),
        taken_at: recordDate,
        source: "manual",
        grid_id: window.KOREA_DOT_GRID ? window.KOREA_DOT_GRID.snapToLandCell(editLat, editLng) : null
      });
    }
    const finalLocs = getArchiveLocations({ locations: mergedLocs });

    const updatePayload = {
      title,
      description,
      record_date: recordDate,
      dates: finalDates,
      category,
      location_name: locationName || null,
      image_url: finalUrls[0] || "",
      image_urls: finalUrls,
      media: finalUrls.map(u => ({ url: u, type: isVideoUrl(u) ? "video" : "image" })),
      lat: finalLocs[0] ? finalLocs[0].lat : null,
      lng: finalLocs[0] ? finalLocs[0].lng : null,
      locations: finalLocs
    };

    let { error } = await sb
      .from("archives")
      .update(updatePayload)
      .eq("id", id);
    if (error && /locations|dates|media|column|schema cache/i.test(String(error.message || ""))) {
      delete updatePayload.locations;
      delete updatePayload.dates;
      delete updatePayload.media;
      ({ error } = await sb.from("archives").update(updatePayload).eq("id", id));
    }

    if (error) {
      statusEl.innerText = "UPDATE ERROR : " + error.message;
    } else {
      archiveCardSlideIdx[id] = 0;
      closeArchiveEditModal();
      await loadArchives();
      if (typeof window.syncArchiveDotsToPublicMap === "function") {
        window.syncArchiveDotsToPublicMap(cachedArchives);
      }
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
  if (rawHash === "sculpture" || rawHash === "anatomy") {
    switchTab("anatomy3d");
    openKnotStudyModal();
  } else if (["anatomy3d", "archive", "bio", "guestbook", "footprints"].includes(rawHash)) {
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


// =========================================================
// ADMIN EXIF BACKFILL SCANNER (SAFE SKIP ON EXIF-STRIPPED IMAGES)
// =========================================================
async function runArchiveExifBackfillUI() {
  if (!currentUser || currentUser.email !== ADMIN_EMAIL) return;
  const statusEl = document.getElementById("arc-backfill-status");
  const btn = document.getElementById("btn-arc-exif-backfill");
  if (statusEl) {
    statusEl.style.display = "block";
    statusEl.innerText = "기존 아카이브 사진 EXIF GPS 일괄 스캔 중...";
  }
  if (btn) btn.disabled = true;

  let totalImgs = 0;
  let exifFound = 0;
  let skippedNoExif = 0;
  let updatedPosts = 0;

  try {
    if (!cachedArchives || cachedArchives.length === 0) {
      await loadArchives();
    }
    for (const item of cachedArchives) {
      const urls = getArchiveImages(item).filter(u => !isVideoUrl(u));
      const existingLocs = getArchiveLocations(item);
      const foundLocs = [];
      for (const u of urls) {
        totalImgs += 1;
        try {
          const res = await fetch(u, { mode: "cors" });
          if (!res.ok) { skippedNoExif += 1; continue; }
          const buf = await res.arrayBuffer();
          const parsed = parseJpegExifGpsFallback(buf);
          if (parsed && Number.isFinite(parsed.lat) && Number.isFinite(parsed.lng)) {
            exifFound += 1;
            foundLocs.push({
              lat: Number(parsed.lat.toFixed(5)),
              lng: Number(parsed.lng.toFixed(5)),
              taken_at: parsed.taken_at || getArchiveRecordDate(item),
              source: "exif",
              grid_id: window.KOREA_DOT_GRID ? window.KOREA_DOT_GRID.snapToLandCell(parsed.lat, parsed.lng) : null
            });
          } else {
            skippedNoExif += 1;
          }
        } catch (_) {
          skippedNoExif += 1;
        }
      }
      if (foundLocs.length > 0) {
        const merged = getArchiveLocations({ locations: [...existingLocs, ...foundLocs] });
        const { error } = await sb.from("archives").update({
          lat: merged[0].lat,
          lng: merged[0].lng,
          locations: merged
        }).eq("id", item.id);
        if (!error) updatedPosts += 1;
      }
    }
    if (statusEl) {
      statusEl.innerText = `EXIF 일괄 동기화 완료 — 총 사진 ${totalImgs}장 / EXIF 추출 성공 ${exifFound}장 / 누락(압축됨·CORS 등) ${skippedNoExif}장 · 갱신 게시물 ${updatedPosts}건`;
    }
    await loadArchives();
    if (typeof window.syncArchiveDotsToPublicMap === "function") {
      await window.syncArchiveDotsToPublicMap(cachedArchives);
    }
  } catch (err) {
    if (statusEl) statusEl.innerText = "EXIF 백필 오류: " + (err.message || err);
  } finally {
    if (btn) btn.disabled = false;
  }
}

// =========================================================
// LOCALHOST-ONLY ARCHIVE ADMIN DEMO (?preview_arc_demo=admin)
// =========================================================
(function initLocalhostArchiveDemo() {
  if (typeof window === "undefined") return;
  if (!["localhost", "127.0.0.1"].includes(window.location.hostname)) return;
  const qs = new URLSearchParams(window.location.search);
  if (qs.get("preview_arc_demo") !== "admin") return;

  window.addEventListener("DOMContentLoaded", () => {
    setTimeout(() => {
      const mkSvg = (t, s) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(
        `<svg xmlns='http://www.w3.org/2000/svg' width='640' height='420'><rect width='640' height='420' fill='#0a0a0d'/><rect x='20' y='20' width='600' height='380' fill='none' stroke='#32323a'/><text x='320' y='204' text-anchor='middle' fill='#f4f4f5' font-family='monospace' font-size='22'>${t}</text><text x='320' y='234' text-anchor='middle' fill='#71717a' font-family='monospace' font-size='13'>${s}</text></svg>`
      );
      currentUser = { email: ADMIN_EMAIL, id: "demo-admin" };
      const adminBox = document.getElementById("admin-archive-box");
      if (adminBox) adminBox.style.display = "block";
      const arcDate = document.getElementById("arc-date");
      if (arcDate) arcDate.value = "2026-12-18";
      arcPublishDates = ["2026-12-18", "2026-12-19"];
      renderArchiveDateChips("arc");

      cachedArchives = [
        {
          id: 8801,
          title: "[DEMO] 겨울 여행 2박 3일",
          description: "다중 날짜, 커스텀 카테고리, 사진 순서 변경/삭제 데모 게시물입니다.",
          record_date: "2026-12-18",
          dates: ["2026-12-18", "2026-12-19", "2026-12-20"],
          category: "겨울여행",
          location_name: "전남 무안·목포",
          image_url: mkSvg("WINTER TRIP #1", "2026-12-18"),
          image_urls: [mkSvg("WINTER TRIP #1", "2026-12-18"), mkSvg("WINTER TRIP #2", "2026-12-19")],
          lat: 34.8084, lng: 126.4859,
          locations: [{ lat: 34.8084, lng: 126.4859, source: "exif" }]
        },
        {
          id: 8802,
          title: "[DEMO] 모노크롬 전시 기록",
          description: "커스텀 카테고리 필터 분류 테스트용 게시물입니다.",
          record_date: "2026-12-10",
          dates: ["2026-12-10"],
          category: "아카이브전시",
          location_name: "서울 종로구",
          image_url: mkSvg("EXHIBITION #1", "2026-12-10"),
          image_urls: [mkSvg("EXHIBITION #1", "2026-12-10")],
          lat: 37.5700, lng: 126.9780,
          locations: [{ lat: 37.5700, lng: 126.9780, source: "manual" }]
        }
      ];
      switchTab("archive");
      const reRender = () => {
        if (!cachedArchives.some(a => a.id === 8801)) return;
        renderArchiveCategoryFilterChips();
        renderArchives();
      };
      setTimeout(reRender, 200);
      setTimeout(() => {
        // Re-apply in case loadArchives returned live DB rows
        if (!cachedArchives.some(a => a.id === 8801)) {
          cachedArchives = [
            {
              id: 8801,
              title: "[DEMO] 겨울 여행 2박 3일",
              description: "다중 날짜, 커스텀 카테고리, 사진 순서 변경/삭제 데모 게시물입니다.",
              record_date: "2026-12-18",
              dates: ["2026-12-18", "2026-12-19", "2026-12-20"],
              category: "겨울여행",
              location_name: "전남 무안·목포",
              image_url: mkSvg("WINTER TRIP #1", "2026-12-18"),
              image_urls: [mkSvg("WINTER TRIP #1", "2026-12-18"), mkSvg("WINTER TRIP #2", "2026-12-19")],
              lat: 34.8084, lng: 126.4859,
              locations: [{ lat: 34.8084, lng: 126.4859, source: "exif" }]
            },
            {
              id: 8802,
              title: "[DEMO] 모노크롬 전시 기록",
              description: "커스텀 카테고리 필터 분류 테스트용 게시물입니다.",
              record_date: "2026-12-10",
              dates: ["2026-12-10"],
              category: "아카이브전시",
              location_name: "서울 종로구",
              image_url: mkSvg("EXHIBITION #1", "2026-12-10"),
              image_urls: [mkSvg("EXHIBITION #1", "2026-12-10")],
              lat: 37.5700, lng: 126.9780,
              locations: [{ lat: 37.5700, lng: 126.9780, source: "manual" }]
            },
            ...cachedArchives
          ];
          renderArchiveCategoryFilterChips();
          renderArchives();
        }
      }, 900);
    }, 150);
  });
})();


// =========================================================
// BATCH 1: ARCHIVE PHOTO UPLOAD -> AUTO EXIF DATE SYNC
// =========================================================
function _formatLocalYmd(dateObj) {
  if (!(dateObj instanceof Date) || Number.isNaN(dateObj.getTime())) return null;
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  if (y < 1990 || y > 2100) return null;
  return `${y}-${m}-${d}`;
}

function _parseExifDateToYmd(rawVal) {
  if (!rawVal) return null;
  if (rawVal instanceof Date) return _formatLocalYmd(rawVal);
  const s = String(rawVal).trim();
  const m = s.match(/^(\d{4})[:\-/.](\d{2})[:\-/.](\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const d = new Date(s);
  return _formatLocalYmd(d);
}

async function syncArchiveDatesFromSelectedFiles(files, hintId) {
  if (!files || !files.length) return;
  const exifDates = [];
  const fallbackDates = [];

  let exifr = null;
  if (typeof ensureExifr === "function") {
    try { exifr = await ensureExifr(); } catch (_) {}
  }

  for (const file of Array.from(files)) {
    let foundExif = null;
    if (exifr && typeof exifr.parse === "function" && file.type && file.type.startsWith("image/")) {
      try {
        const meta = await exifr.parse(file, { pick: ["DateTimeOriginal", "CreateDate", "ModifyDate"] });
        if (meta) {
          foundExif = _parseExifDateToYmd(meta.DateTimeOriginal || meta.CreateDate || meta.ModifyDate);
        }
      } catch (_) {}
    }
    if (foundExif) {
      exifDates.push(foundExif);
    } else if (file.lastModified) {
      const fb = _formatLocalYmd(new Date(file.lastModified));
      if (fb) fallbackDates.push(fb);
    }
  }

  const picked = exifDates.length > 0 ? exifDates : fallbackDates;
  const uniqueSorted = [...new Set(picked)].sort();
  if (!uniqueSorted.length) return;

  const dateInput = document.getElementById("arc-date") || document.querySelector("#sec-archive input[type='date']");
  if (dateInput) {
    dateInput.value = uniqueSorted[0];
  }

  if (typeof arcPublishDates !== "undefined" && Array.isArray(arcPublishDates)) {
    arcPublishDates.length = 0;
    uniqueSorted.forEach(d => arcPublishDates.push(d));
    const chipsHost = document.getElementById("arc-dates-chips");
    if (chipsHost && typeof renderArchiveDateChips === "function") {
      renderArchiveDateChips("arc");
    }
  }

  const hintEl = hintId ? document.getElementById(hintId) : null;
  if (hintEl) {
    const srcLabel = exifDates.length > 0 ? "EXIF 촬영일" : "파일 수정일";
    const dateLabel = uniqueSorted.length === 1 ? uniqueSorted[0] : `${uniqueSorted[0]} 외 ${uniqueSorted.length - 1}일`;
    const tag = ` · 📅 ${srcLabel} 자동 동기화 (${dateLabel})`;
    if (!hintEl.innerText.includes("자동 동기화")) {
      hintEl.innerText = (hintEl.innerText || "").trim() + tag;
    }
  }
}

if (typeof updateArchiveFileHint === "function" && !updateArchiveFileHint.__exifDateWrapped) {
  const _origUpdateArchiveFileHint = updateArchiveFileHint;
  updateArchiveFileHint = function(inputId, hintId, isSingle = false) {
    const res = _origUpdateArchiveFileHint(inputId, hintId, isSingle);
    try {
      const idStr = String(inputId || "");
      // 신규 아카이브 메인 미디어 업로드 시에만 날짜 자동 동기화 (수정 모달·썸네일 교체는 기존 날짜 보존)
      if (!idStr.startsWith("edit-") && !idStr.includes("thumb")) {
        const inp = document.getElementById(idStr);
        if (inp && inp.files && inp.files.length > 0) {
          syncArchiveDatesFromSelectedFiles(inp.files, hintId);
        }
      }
    } catch (_) {}
    return res;
  };
  updateArchiveFileHint.__exifDateWrapped = true;
}
