// =========================================================
// 06. FOOTPRINTS — GOOGLE TIMELINE MAP & CHRONICLE HUB
// =========================================================
let fpVisits = [];
let fpActivities = [];
let fpPlacesMap = new Map();
let fpLoaded = false;

let fpScope = "all"; // 'all' | 'year' | 'month' | 'day'
let fpSelectedYear = "";
let fpSelectedMonth = "";
let fpSelectedDay = "";
let fpModeFilter = "ALL";
let fpShowRoutes = true;
let fpMapStyle = "osm"; // 'osm' (최신 한국 지명·오룡지구 반영) | 'esri' (미니멀 영문)

let fpMap = null;
let fpBaseLayerGroup = null;
let fpRouteLayer = null;
let fpMarkerLayer = null;
let fpCharts = {};
let fpCurrentFiltered = { visits: [], activities: [] };

// Public Dot-Matrix Map state (safe anonymous grid cells only)
let fpViewMode = "dot"; // 'dot' (public) | 'detail' (admin only)
let fpDotAccent = false;
let fpDotCanvasEventsBound = false;
let fpDotPulseRaf = null;
let fpDotPulseStart = 0;
let fpDotDemoMode = false;
let fpDotState = {
  cellLevels: new Map(), // cellId -> 1 | 2 | 3
  archiveCells: new Set(),
  timelineCount: 0,
  archiveCount: 0,
  highlightCells: new Set(),
  highlightLabel: "",
  loadedPublic: false,
  publicTableMissing: false
};
let fpDotTransform = {
  scale: 1,
  tx: 0,
  ty: 0,
  dragging: false,
  dragStartX: 0,
  dragStartY: 0,
  originTx: 0,
  originTy: 0,
  baseScale: 1,
  baseOx: 0,
  baseOy: 0
};

const FP_MODE_META = {
  walking:                { label: "도보",     color: "#e4e4e7", weight: 2.0, dash: null },
  running:                { label: "러닝",     color: "#f4f4f5", weight: 2.2, dash: null },
  cycling:                { label: "자전거",   color: "#86efac", weight: 2.3, dash: null },
  skiing:                 { label: "스키",     color: "#bae6fd", weight: 2.3, dash: null },
  motorcycling:           { label: "오토바이", color: "#fde68a", weight: 2.4, dash: "4 3" },
  "in bus":               { label: "버스",     color: "#fcd34d", weight: 2.5, dash: null },
  "in subway":            { label: "지하철",   color: "#7dd3fc", weight: 2.7, dash: null },
  "in train":             { label: "기차",     color: "#c4b5fd", weight: 2.7, dash: null },
  "in ferry":             { label: "선박",     color: "#99f6e4", weight: 2.5, dash: "5 4" },
  "in passenger vehicle": { label: "차량",     color: "#ffffff", weight: 2.4, dash: "5 4" },
  flying:                 { label: "비행",     color: "#fca5a5", weight: 2.0, dash: "6 6" },
  unknown:                { label: "고속/기타", color: "#a1a1aa", weight: 2.0, dash: "3 5" }
};

const FP_CATEGORY_LABELS = {
  HOME: "자택",
  SCHOOL: "학교",
  WORK: "근무/알바",
  CAFE: "카페",
  FOOD: "식당",
  TRANSIT: "역/터미널",
  TRAVEL: "여행",
  ETC: "기타"
};

function fpToKstIso(isoStr) {
  const ms = new Date(isoStr).getTime();
  if (Number.isNaN(ms)) return null;
  return new Date(ms + 9 * 3600 * 1000).toISOString();
}

function fpKstDate(isoStr) {
  const k = fpToKstIso(isoStr);
  return k ? k.slice(0, 10) : "";
}

function fpKstTime(isoStr) {
  const k = fpToKstIso(isoStr);
  return k ? k.slice(11, 16) : "--:--";
}

function fpFormatDuration(mins) {
  const m = Math.max(0, Math.round(Number(mins) || 0));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h >= 24) {
    const d = Math.floor(h / 24);
    const rh = h % 24;
    return `${d}일 ${rh}시간`;
  }
  if (h > 0) return r > 0 ? `${h}시간 ${r}분` : `${h}시간`;
  return `${r}분`;
}

function fpFormatKm(meters) {
  const km = (Number(meters) || 0) / 1000;
  return km >= 100
    ? `${Math.round(km).toLocaleString("ko-KR")} km`
    : `${km.toFixed(1)} km`;
}

function fpNormalizeActivityType(rawType) {
  const norm = String(rawType || "")
    .trim()
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/\s+/g, " ");
  if (!norm || norm === "unknown activity type" || norm === "still") {
    return "unknown";
  }
  const map = {
    "in passenger vehicle": "in passenger vehicle",
    "in vehicle": "in passenger vehicle",
    "in bus": "in bus",
    "in subway": "in subway",
    "in train": "in train",
    "in tram": "in subway",
    "in ferry": "in ferry",
    "walking": "walking",
    "on foot": "walking",
    "running": "running",
    "cycling": "cycling",
    "on bicycle": "cycling",
    "flying": "flying",
    "skiing": "skiing",
    "motorcycling": "motorcycling"
  };
  return map[norm] || norm;
}

function fpModeLabel(type) {
  const key = fpNormalizeActivityType(type);
  return (FP_MODE_META[key] && FP_MODE_META[key].label) || key;
}

function fpParseGeo(raw) {
  if (!raw) return null;
  if (typeof raw === "object") {
    if (Number.isFinite(Number(raw.latitudeE7)) && Number.isFinite(Number(raw.longitudeE7))) {
      return { lat: Number(raw.latitudeE7) / 1e7, lng: Number(raw.longitudeE7) / 1e7 };
    }
    if (Number.isFinite(Number(raw.latE7)) && Number.isFinite(Number(raw.lngE7))) {
      return { lat: Number(raw.latE7) / 1e7, lng: Number(raw.lngE7) / 1e7 };
    }
    if (raw.lat !== undefined && raw.lng !== undefined && Number.isFinite(Number(raw.lat)) && Number.isFinite(Number(raw.lng))) {
      return { lat: Number(raw.lat), lng: Number(raw.lng) };
    }
    if (raw.latitude !== undefined && raw.longitude !== undefined && Number.isFinite(Number(raw.latitude)) && Number.isFinite(Number(raw.longitude))) {
      return { lat: Number(raw.latitude), lng: Number(raw.longitude) };
    }
  }
  const str = typeof raw === "string" ? raw : (raw.latLng || "");
  const m = String(str).match(/(-?\d+(?:\.\d+)?)[°]?\s*,\s*(-?\d+(?:\.\d+)?)/);
  if (!m) return null;
  const lat = parseFloat(m[1]);
  const lng = parseFloat(m[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng };
}

function fpHaversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = d => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function fpResolvePlaceInfo(visit) {
  const pid = visit.place_id || `coord:${Number(visit.lat).toFixed(4)},${Number(visit.lng).toFixed(4)}`;
  const saved = fpPlacesMap.get(pid);
  if (saved && saved.custom_name) {
    return {
      placeId: pid,
      name: saved.custom_name,
      category: saved.category || "ETC",
      note: saved.note || "",
      isNamed: true
    };
  }
  const sem = String(visit.semantic_type || "").trim().toUpperCase();
  if (sem === "INFERRED HOME" || sem === "INFERRED_HOME" || sem === "HOME" || sem === "TYPE_HOME") {
    return { placeId: pid, name: "추정 자택 (미지정)", category: "HOME", note: "", isNamed: false };
  }
  if (sem === "INFERRED WORK" || sem === "INFERRED_WORK" || sem === "WORK" || sem === "TYPE_WORK") {
    return { placeId: pid, name: "추정 직장/학교 (미지정)", category: "WORK", note: "", isNamed: false };
  }
  const shortCoord = `${Number(visit.lat).toFixed(4)}, ${Number(visit.lng).toFixed(4)}`;
  return { placeId: pid, name: `미지정 장소 (${shortCoord})`, category: "ETC", note: "", isNamed: false };
}

// =========================================================
// LIFECYCLE & DATA LOADING (PAGINATED FOR >1000 ROWS)
// =========================================================
function resetFootprintsViewState() {
  fpVisits = [];
  fpActivities = [];
  fpPlacesMap.clear();
  fpLoaded = false;
  fpViewMode = "dot";
  fpCurrentFiltered = { visits: [], activities: [] };
  Object.values(fpCharts).forEach(ch => ch && ch.destroy());
  fpCharts = {};
  if (fpMap) {
    fpMap.remove();
    fpMap = null;
    fpBaseLayerGroup = null;
    fpRouteLayer = null;
    fpMarkerLayer = null;
  }
  const detailPanel = document.getElementById("fp-detail-admin-panel");
  if (detailPanel) detailPanel.style.display = "none";
  const dotView = document.getElementById("fp-dot-view");
  if (dotView) dotView.style.display = "flex";
  const uploadPanel = document.getElementById("fp-upload-panel");
  if (uploadPanel) uploadPanel.style.display = "none";
  const dotBtn = document.getElementById("btn-fp-view-dot");
  const detBtn = document.getElementById("btn-fp-view-detail");
  if (dotBtn) dotBtn.classList.add("active");
  if (detBtn) detBtn.classList.remove("active");
}

function fpIsAdminSession() {
  return Boolean(currentUser && currentUser.email === ADMIN_EMAIL);
}

function setFootprintViewMode(mode) {
  const target = (mode === "detail" && (fpIsAdminSession() || fpDotDemoMode === "admin")) ? "detail" : "dot";
  fpViewMode = target;

  const dotView = document.getElementById("fp-dot-view");
  const detailPanel = document.getElementById("fp-detail-admin-panel");
  const dotBtn = document.getElementById("btn-fp-view-dot");
  const detBtn = document.getElementById("btn-fp-view-detail");

  if (dotBtn) dotBtn.classList.toggle("active", target === "dot");
  if (detBtn) detBtn.classList.toggle("active", target === "detail");
  if (dotView) dotView.style.display = target === "dot" ? "flex" : "none";
  if (detailPanel) detailPanel.style.display = target === "detail" ? "block" : "none";

  if (target === "dot") {
    requestAnimationFrame(() => renderFootprintDotMap());
  } else {
    const loadLibs = (typeof ensureLeaflet === "function" && typeof ensureChartJs === "function")
      ? Promise.all([ensureLeaflet(), ensureChartJs()])
      : Promise.resolve();
    if (fpDotDemoMode === "admin") {
      loadLibs
        .then(() => {
          initFootprintsMapIfNeeded();
          setTimeout(() => fpMap && fpMap.invalidateSize(), 120);
          if (typeof renderFootprintsView === "function") renderFootprintsView();
        })
        .catch(err => console.warn("[FOOTPRINTS] Demo detail libs load failed:", err));
      return;
    }
    loadLibs
      .then(() => loadFootprintsDetailAdmin(false))
      .catch(err => console.warn("[FOOTPRINTS] Detail libs load failed:", err));
  }
}

async function loadFootprintsHub(forceReload = false) {
  const isAdmin = fpIsAdminSession();
  const adminActions = document.getElementById("fp-admin-header-actions");
  if (adminActions) adminActions.style.display = (isAdmin || fpDotDemoMode === "admin") ? "flex" : "none";
  const visBadge = document.getElementById("fp-visibility-badge");
  if (visBadge) visBadge.innerText = (isAdmin || fpDotDemoMode === "admin") ? "PUBLIC + ADMIN" : "PUBLIC";

  initFootprintDotCanvasEvents();
  if (fpDotDemoMode) {
    setFootprintViewMode(fpViewMode);
    renderFootprintDotMap();
    return;
  }

  await loadPublicFootprintsDotMap(forceReload);
  if (fpViewMode === "detail" && isAdmin) {
    await loadFootprintsDetailAdmin(forceReload);
  } else {
    setFootprintViewMode("dot");
  }
}

async function loadFootprintsDetailAdmin(forceReload = false) {
  if (!fpIsAdminSession()) return;

  initFootprintsMapIfNeeded();
  setTimeout(() => fpMap && fpMap.invalidateSize(), 100);

  if (fpLoaded && !forceReload) {
    renderFootprintsView();
    return;
  }

  const metaEl = document.getElementById("fp-map-meta");
  if (metaEl) metaEl.innerText = "LOADING TIMELINE DATA...";

  try {
    const [places, visits, activities] = await Promise.all([
      fpFetchAllRows("footprint_places", null),
      fpFetchAllRows("footprint_visits", "start_time"),
      fpFetchAllRows("footprint_activities", "start_time")
    ]);

    fpPlacesMap = new Map((places || []).map(p => [p.place_id, p]));
    fpVisits = visits || [];
    fpActivities = activities || [];
    fpLoaded = true;

    if (!cachedArchives || cachedArchives.length === 0) {
      const { data: arcData } = await sb
        .from("archives")
        .select("*")
        .order("record_date", { ascending: false })
        .order("created_at", { ascending: false });
      if (arcData) cachedArchives = arcData;
    }

    // Union local admin timeline cells into Dot Map immediately
    mergeAdminTimelineIntoDotState(fpVisits, fpActivities, cachedArchives);
    populateFootprintDateControls();
    renderFootprintsView();
    renderFootprintDotMap();
  } catch (err) {
    console.error("Footprints load error:", err);
    if (metaEl) metaEl.innerText = "LOAD ERROR : " + (err.message || err);
  }
}

function initFootprintsMapIfNeeded() {
  if (fpMap || typeof L === "undefined") return;
  const mapEl = document.getElementById("fp-map");
  if (!mapEl) return;

  fpMap = L.map("fp-map", {
    center: [37.4256, 126.6813],
    zoom: 10,
    preferCanvas: true,
    zoomControl: true
  });

  fpBaseLayerGroup = L.layerGroup().addTo(fpMap);
  fpRouteLayer = L.layerGroup().addTo(fpMap);
  fpMarkerLayer = L.layerGroup().addTo(fpMap);

  applyFootprintBaseMap();

  fpMap.on("moveend", () => {
    if (fpLoaded) {
      drawFootprintMapLayers(fpCurrentFiltered.visits, fpCurrentFiltered.activities);
    }
  });
}

function applyFootprintBaseMap() {
  if (!fpMap || !fpBaseLayerGroup) return;
  fpBaseLayerGroup.clearLayers();

  const mapEl = document.getElementById("fp-map");
  const styleBtn = document.getElementById("btn-fp-map-style");

  if (fpMapStyle === "osm") {
    if (mapEl) mapEl.classList.add("fp-map-osm");
    if (styleBtn) styleBtn.innerText = "지도 : OSM 최신";
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19
    }).addTo(fpBaseLayerGroup);
  } else {
    if (mapEl) mapEl.classList.remove("fp-map-osm");
    if (styleBtn) styleBtn.innerText = "지도 : Esri 미니멀";
    L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
      { attribution: "Tiles &copy; Esri", maxZoom: 16 }
    ).addTo(fpBaseLayerGroup);
    L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
      { maxZoom: 16, opacity: 0.85 }
    ).addTo(fpBaseLayerGroup);
  }
}

function toggleFootprintMapStyle() {
  fpMapStyle = fpMapStyle === "osm" ? "esri" : "osm";
  applyFootprintBaseMap();
}

function toggleFootprintRoutes() {
  fpShowRoutes = !fpShowRoutes;
  const btn = document.getElementById("btn-fp-routes-toggle");
  if (btn) {
    btn.innerText = fpShowRoutes ? "이동선 : 핵심 ON" : "이동선 : OFF";
    btn.classList.toggle("active", fpShowRoutes);
  }
  drawFootprintMapLayers(fpCurrentFiltered.visits, fpCurrentFiltered.activities);
}

// =========================================================
// TIMELINE.JSON PARSER & CHUNKED UPSERT UPLOADER
// =========================================================
function toggleFootprintsUploadPanel() {
  const panel = document.getElementById("fp-upload-panel");
  const btn = document.getElementById("btn-fp-upload-toggle");
  if (!panel) return;
  const opening = panel.style.display === "none";
  panel.style.display = opening ? "block" : "none";
  if (btn) btn.classList.toggle("active", opening);
}

function fpParseTimestampMs(val) {
  if (val === null || val === undefined || val === "") return NaN;
  if (typeof val === "number") return Number.isFinite(val) ? val : NaN;
  const s = String(val).trim();
  if (/^\d{10,16}$/.test(s)) {
    const n = Number(s);
    return Number.isFinite(n) ? n : NaN;
  }
  return new Date(s).getTime();
}

function parseGoogleTimelineJson(rawJson) {
  const items = Array.isArray(rawJson)
    ? rawJson
    : (Array.isArray(rawJson?.semanticSegments)
      ? rawJson.semanticSegments
      : (Array.isArray(rawJson?.timelineObjects) ? rawJson.timelineObjects : []));

  const visitMap = new Map();
  const actMap = new Map();
  let skippedSubLevel = 0;

  for (const item of items) {
    if (!item || typeof item !== "object") continue;

    // 1) Google Takeout Semantic Location History (`timelineObjects`)
    if (item.placeVisit) {
      const pv = item.placeVisit;
      const dur = pv.duration || {};
      const startMs = fpParseTimestampMs(dur.startTimestamp ?? dur.startTimestampMs ?? pv.startTime);
      const endMs = fpParseTimestampMs(dur.endTimestamp ?? dur.endTimestampMs ?? pv.endTime);
      if (Number.isNaN(startMs) || Number.isNaN(endMs)) continue;

      const loc = pv.location || {};
      const geo = fpParseGeo(loc);
      if (!geo) continue;

      const startIso = new Date(startMs).toISOString();
      const endIso = new Date(Math.max(startMs, endMs)).toISOString();
      const durationMin = Math.max(0, Math.round((endMs - startMs) / 60000));
      const dateStr = fpKstDate(startIso);
      const prob = parseFloat(pv.visitConfidence ?? pv.location?.locationConfidence ?? "0") || 0;
      const pid = loc.placeId || loc.placeID || `coord:${geo.lat.toFixed(4)},${geo.lng.toFixed(4)}`;

      const prev = visitMap.get(startIso);
      if (!prev || prob > prev.probability) {
        visitMap.set(startIso, {
          start_time: startIso,
          end_time: endIso,
          visit_date: dateStr,
          duration_min: durationMin,
          place_id: pid,
          semantic_type: loc.semanticType || "Unknown",
          lat: geo.lat,
          lng: geo.lng,
          probability: prob > 1 ? Number((prob / 100).toFixed(4)) : prob
        });
      }
      continue;
    }

    if (item.activitySegment) {
      const seg = item.activitySegment;
      const dur = seg.duration || {};
      const startMs = fpParseTimestampMs(dur.startTimestamp ?? dur.startTimestampMs ?? seg.startTime);
      const endMs = fpParseTimestampMs(dur.endTimestamp ?? dur.endTimestampMs ?? seg.endTime);
      if (Number.isNaN(startMs) || Number.isNaN(endMs)) continue;

      const sGeo = fpParseGeo(seg.startLocation);
      const eGeo = fpParseGeo(seg.endLocation);
      if (!sGeo || !eGeo) continue;

      const startIso = new Date(startMs).toISOString();
      const endIso = new Date(Math.max(startMs, endMs)).toISOString();
      const durationMin = Math.max(0, Math.round((endMs - startMs) / 60000));
      const dateStr = fpKstDate(startIso);

      let dist = parseFloat(seg.distance ?? seg.distanceMeters);
      if (!Number.isFinite(dist) || dist < 0) {
        dist = fpHaversineMeters(sGeo.lat, sGeo.lng, eGeo.lat, eGeo.lng);
      }

      const rawType = seg.activityType
        || (Array.isArray(seg.activities) && seg.activities[0] && seg.activities[0].activityType)
        || "unknown";

      actMap.set(startIso, {
        start_time: startIso,
        end_time: endIso,
        activity_date: dateStr,
        duration_min: durationMin,
        activity_type: fpNormalizeActivityType(rawType),
        distance_m: Math.round(dist * 10) / 10,
        start_lat: sGeo.lat,
        start_lng: sGeo.lng,
        end_lat: eGeo.lat,
        end_lng: eGeo.lng
      });
      continue;
    }

    // 2) On-device Export (iOS top-level array & Android `semanticSegments`)
    if (!item.startTime || !item.endTime) continue;
    const startMs = fpParseTimestampMs(item.startTime);
    const endMs = fpParseTimestampMs(item.endTime);
    if (Number.isNaN(startMs) || Number.isNaN(endMs)) continue;

    const startIso = new Date(startMs).toISOString();
    const endIso = new Date(Math.max(startMs, endMs)).toISOString();
    const durationMin = Math.max(0, Math.round((endMs - startMs) / 60000));
    const dateStr = fpKstDate(startIso);

    if (item.visit) {
      const hLevel = String(item.visit.hierarchyLevel ?? "0");
      if (hLevel !== "0") {
        skippedSubLevel += 1;
        continue;
      }
      const cand = item.visit.topCandidate || {};
      const geo = fpParseGeo(cand.placeLocation);
      if (!geo) continue;

      const prob = parseFloat(item.visit.probability ?? cand.probability ?? "0") || 0;
      const pid = cand.placeID || cand.placeId || `coord:${geo.lat.toFixed(4)},${geo.lng.toFixed(4)}`;

      const prev = visitMap.get(startIso);
      if (!prev || prob > prev.probability) {
        visitMap.set(startIso, {
          start_time: startIso,
          end_time: endIso,
          visit_date: dateStr,
          duration_min: durationMin,
          place_id: pid,
          semantic_type: cand.semanticType || "Unknown",
          lat: geo.lat,
          lng: geo.lng,
          probability: prob
        });
      }
    } else if (item.activity) {
      const act = item.activity;
      const sGeo = fpParseGeo(act.start);
      const eGeo = fpParseGeo(act.end);
      if (!sGeo || !eGeo) continue;

      let dist = parseFloat(act.distanceMeters);
      if (!Number.isFinite(dist) || dist < 0) {
        dist = fpHaversineMeters(sGeo.lat, sGeo.lng, eGeo.lat, eGeo.lng);
      }

      const rawType = (act.topCandidate && act.topCandidate.type) || "unknown";
      actMap.set(startIso, {
        start_time: startIso,
        end_time: endIso,
        activity_date: dateStr,
        duration_min: durationMin,
        activity_type: fpNormalizeActivityType(rawType),
        distance_m: Math.round(dist * 10) / 10,
        start_lat: sGeo.lat,
        start_lng: sGeo.lng,
        end_lat: eGeo.lat,
        end_lng: eGeo.lng
      });
    }
  }

  return {
    visits: [...visitMap.values()],
    activities: [...actMap.values()],
    skippedSubLevel
  };
}

async function importTimelineJsonFile() {
  if (!currentUser || currentUser.email !== ADMIN_EMAIL) return;
  const input = document.getElementById("fp-file-input");
  const statusEl = document.getElementById("fp-upload-status");
  const barEl = document.getElementById("fp-upload-progress-bar");
  const btn = document.getElementById("btn-fp-import");

  if (!input.files || !input.files[0]) {
    statusEl.innerText = "Timeline.json 파일을 먼저 선택하세요.";
    return;
  }

  btn.disabled = true;
  barEl.style.width = "5%";
  statusEl.innerText = "JSON 파일 읽고 파싱 중...";

  try {
    const text = await input.files[0].text();
    const cleanText = text.replace(/^\uFEFF/, "");
    const parsedJson = JSON.parse(cleanText);
    const { visits, activities, skippedSubLevel } = parseGoogleTimelineJson(parsedJson);

    if (visits.length === 0 && activities.length === 0) {
      const shapeHint = Array.isArray(parsedJson)
        ? `배열 ${parsedJson.length}건`
        : `키: ${Object.keys(parsedJson || {}).slice(0, 8).join(", ") || "없음"}`;
      statusEl.innerText = `파싱된 방문/이동 기록이 없습니다 (${shapeHint}). 구글 타임라인 JSON 파일인지 확인해 주세요.`;
      btn.disabled = false;
      return;
    }

    const totalOps = visits.length + activities.length;
    let doneOps = 0;
    const chunkSize = 300;

    for (let i = 0; i < visits.length; i += chunkSize) {
      const batch = visits.slice(i, i + chunkSize);
      const { error } = await sb
        .from("footprint_visits")
        .upsert(batch, { onConflict: "start_time" });
      if (error) throw new Error("방문 저장 오류: " + error.message);
      doneOps += batch.length;
      const pct = Math.min(99, Math.round((doneOps / totalOps) * 100));
      barEl.style.width = `${pct}%`;
      statusEl.innerText = `방문 기록 적재 중... (${Math.min(i + chunkSize, visits.length)} / ${visits.length})`;
    }

    for (let i = 0; i < activities.length; i += chunkSize) {
      const batch = activities.slice(i, i + chunkSize);
      const { error } = await sb
        .from("footprint_activities")
        .upsert(batch, { onConflict: "start_time" });
      if (error) throw new Error("이동 저장 오류: " + error.message);
      doneOps += batch.length;
      const pct = Math.min(99, Math.round((doneOps / totalOps) * 100));
      barEl.style.width = `${pct}%`;
      statusEl.innerText = `이동 경로 적재 중... (${Math.min(i + chunkSize, activities.length)} / ${activities.length})`;
    }

    barEl.style.width = "100%";
    statusEl.innerText = `완료 : 방문 ${visits.length.toLocaleString("ko-KR")}건, 이동 ${activities.length.toLocaleString("ko-KR")}건 동기화 완료 (중복 하위계층 ${skippedSubLevel}건 제외).`;
    input.value = "";
    const syncNote = await syncPublicFootprintDotsFromAdmin(visits, activities, cachedArchives);
    if (syncNote) statusEl.innerText += " " + syncNote;
    await loadFootprintsHub(true);
  } catch (err) {
    console.error("Timeline import error:", err);
    statusEl.innerText = "오류 : " + (err.message || err);
  } finally {
    btn.disabled = false;
  }
}

// =========================================================
// SCOPE & DATE CONTROLS (ALL / YEAR / MONTH / DAY)
// =========================================================
function getAllActiveDatesSorted() {
  const set = new Set();
  fpVisits.forEach(v => v.visit_date && set.add(v.visit_date));
  fpActivities.forEach(a => a.activity_date && set.add(a.activity_date));
  return [...set].sort();
}

function populateFootprintDateControls() {
  const dates = getAllActiveDatesSorted();
  const years = [...new Set(dates.map(d => d.slice(0, 4)))].sort().reverse();
  const months = [...new Set(dates.map(d => d.slice(0, 7)))].sort().reverse();

  const yearSel = document.getElementById("fp-year-select");
  const monthSel = document.getElementById("fp-month-select");
  const dayInput = document.getElementById("fp-day-input");

  if (yearSel) {
    yearSel.innerHTML = years.length
      ? years.map(y => `<option value="${y}">${y}년</option>`).join("")
      : `<option value="">데이터 없음</option>`;
    if (!fpSelectedYear || !years.includes(fpSelectedYear)) {
      fpSelectedYear = years[0] || "";
    }
    yearSel.value = fpSelectedYear;
  }

  if (monthSel) {
    monthSel.innerHTML = months.length
      ? months.map(m => `<option value="${m}">${m.replace("-", "년 ")}월</option>`).join("")
      : `<option value="">데이터 없음</option>`;
    if (!fpSelectedMonth || !months.includes(fpSelectedMonth)) {
      fpSelectedMonth = months[0] || "";
    }
    monthSel.value = fpSelectedMonth;
  }

  if (dayInput) {
    const latestDate = dates[dates.length - 1] || getTodayKST();
    if (!fpSelectedDay) fpSelectedDay = latestDate;
    dayInput.value = fpSelectedDay;
  }

  syncScopeControlVisibility();
}

function syncScopeControlVisibility() {
  ["all", "year", "month", "day"].forEach(s => {
    const btn = document.getElementById("fp-scope-" + s);
    if (btn) btn.classList.toggle("active", fpScope === s);
  });

  const yearSel = document.getElementById("fp-year-select");
  const monthSel = document.getElementById("fp-month-select");
  const dayCtrl = document.getElementById("fp-day-controls");

  if (yearSel) yearSel.style.display = fpScope === "year" ? "inline-block" : "none";
  if (monthSel) monthSel.style.display = fpScope === "month" ? "inline-block" : "none";
  if (dayCtrl) dayCtrl.style.display = fpScope === "day" ? "inline-flex" : "none";
}

function setFootprintScope(scope) {
  fpScope = scope;
  syncScopeControlVisibility();
  renderFootprintsView();
}

function onFootprintPeriodChange() {
  const yearSel = document.getElementById("fp-year-select");
  const monthSel = document.getElementById("fp-month-select");
  const dayInput = document.getElementById("fp-day-input");
  const modeSel = document.getElementById("fp-mode-filter");

  if (yearSel && yearSel.value) fpSelectedYear = yearSel.value;
  if (monthSel && monthSel.value) fpSelectedMonth = monthSel.value;
  if (dayInput && dayInput.value) fpSelectedDay = dayInput.value;
  if (modeSel) fpModeFilter = modeSel.value;

  renderFootprintsView();
}

function stepFootprintDay(delta) {
  const dates = getAllActiveDatesSorted();
  if (dates.length === 0) return;

  let idx = dates.indexOf(fpSelectedDay);
  if (idx === -1) {
    idx = dates.findIndex(d => d > fpSelectedDay);
    if (idx === -1) idx = dates.length - 1;
    else if (delta < 0) idx = Math.max(0, idx - 1);
  } else {
    idx = Math.min(dates.length - 1, Math.max(0, idx + delta));
  }

  fpSelectedDay = dates[idx];
  const dayInput = document.getElementById("fp-day-input");
  if (dayInput) dayInput.value = fpSelectedDay;
  renderFootprintsView();
}

function jumpToFootprintDate(dateStr) {
  if (!dateStr) return;
  fpSelectedDay = dateStr;
  fpScope = "day";
  const dayInput = document.getElementById("fp-day-input");
  if (dayInput) dayInput.value = dateStr;
  syncScopeControlVisibility();
  renderFootprintsView();
  const mapEl = document.getElementById("fp-map");
  if (mapEl) mapEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

// =========================================================
// FILTERING & MAIN RENDER PIPELINE
// =========================================================
function getFilteredFootprintData() {
  const matchDate = d => {
    if (!d) return false;
    if (fpScope === "all") return true;
    if (fpScope === "year") return d.startsWith(fpSelectedYear);
    if (fpScope === "month") return d.startsWith(fpSelectedMonth);
    if (fpScope === "day") return d === fpSelectedDay;
    return true;
  };

  const visits = fpVisits.filter(v => matchDate(v.visit_date));
  const activities = fpActivities.filter(a => {
    if (!matchDate(a.activity_date)) return false;
    if (fpModeFilter !== "ALL" && a.activity_type !== fpModeFilter) return false;
    return true;
  });

  const archives = (cachedArchives || []).filter(arc => {
    const d = arc.record_date || fpKstDate(arc.created_at);
    return matchDate(d);
  });

  return { visits, activities, archives };
}

function renderFootprintsView() {
  const { visits, activities, archives } = getFilteredFootprintData();
  fpCurrentFiltered = { visits, activities };

  renderFootprintKPIs(visits, activities, archives);
  renderFootprintMap(visits, activities);
  renderFootprintCharts(activities);

  const overviewEl = document.getElementById("fp-overview-panels");
  const dayEl = document.getElementById("fp-day-panels");

  if (fpScope === "day") {
    if (overviewEl) overviewEl.style.display = "none";
    if (dayEl) dayEl.style.display = "grid";
    renderFootprintDayChronicle(visits, activities, archives);
  } else {
    if (overviewEl) overviewEl.style.display = "grid";
    if (dayEl) dayEl.style.display = "none";
    renderFootprintOverviewPanels(visits, activities, archives);
  }
}

function renderFootprintKPIs(visits, activities, archives) {
  const kpiEl = document.getElementById("fp-kpi-grid");
  if (!kpiEl) return;

  const totalDistM = activities.reduce((s, a) => s + (Number(a.distance_m) || 0), 0);
  const totalStayMin = visits.reduce((s, v) => s + (Number(v.duration_min) || 0), 0);
  const uniquePlaces = new Set(visits.map(v => v.place_id || `${v.lat.toFixed(4)},${v.lng.toFixed(4)}`)).size;

  const activeDaysSet = new Set();
  visits.forEach(v => activeDaysSet.add(v.visit_date));
  activities.forEach(a => activeDaysSet.add(a.activity_date));
  const activeDays = activeDaysSet.size;
  const avgKmPerDay = activeDays > 0 ? (totalDistM / 1000 / activeDays) : 0;

  const modeDist = {};
  const modeCount = {};
  activities.forEach(a => {
    const t = a.activity_type || "unknown";
    modeDist[t] = (modeDist[t] || 0) + (Number(a.distance_m) || 0);
    modeCount[t] = (modeCount[t] || 0) + 1;
  });

  const topDistMode = Object.entries(modeDist).sort((a, b) => b[1] - a[1])[0];
  const topCountMode = Object.entries(modeCount).sort((a, b) => b[1] - a[1])[0];

  kpiEl.innerHTML = `
    <div class="kpi-card">
      <div class="kpi-label">TOTAL DISTANCE (총 이동 거리)</div>
      <div class="kpi-val">${fpFormatKm(totalDistM)}</div>
      <div class="kpi-sub">이동 ${activities.length.toLocaleString("ko-KR")}회 · 일평균 ${avgKmPerDay.toFixed(1)} km</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">VISITS &amp; PLACES (방문 기록)</div>
      <div class="kpi-val">${visits.length.toLocaleString("ko-KR")}회</div>
      <div class="kpi-sub">고유 장소 ${uniquePlaces.toLocaleString("ko-KR")}곳 · 체류 ${fpFormatDuration(totalStayMin)}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">PRIMARY MODE (주력 이동 수단)</div>
      <div class="kpi-val">${topDistMode ? fpModeLabel(topDistMode[0]) : "-"}</div>
      <div class="kpi-sub">${topDistMode ? `${fpFormatKm(topDistMode[1])}` : "기록 없음"}${topCountMode ? ` · 최다 빈도 ${fpModeLabel(topCountMode[0])}` : ""}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">RECORDED DAYS (기록 일수)</div>
      <div class="kpi-val">${activeDays.toLocaleString("ko-KR")}일</div>
      <div class="kpi-sub">기간 내 아카이브 ${archives.length.toLocaleString("ko-KR")}건 연동</div>
    </div>
  `;
}

// =========================================================
// SMART ZOOM-ADAPTIVE MAP (CLUSTERING + WEIGHTED CORRIDORS)
// =========================================================
function renderFootprintMap(visits, activities) {
  initFootprintsMapIfNeeded();
  if (!fpMap) return;

  if (visits.length === 0 && activities.length === 0) {
    fpRouteLayer.clearLayers();
    fpMarkerLayer.clearLayers();
    const metaEl = document.getElementById("fp-map-meta");
    if (metaEl) metaEl.innerText = "선택한 기간에 표시할 위치 데이터가 없습니다. 상단에서 Timeline.json을 업로드해 주세요.";
    return;
  }

  const boundsPts = [];
  visits.forEach(v => boundsPts.push([v.lat, v.lng]));
  if (boundsPts.length === 0) {
    activities.forEach(a => boundsPts.push([a.start_lat, a.start_lng], [a.end_lat, a.end_lng]));
  }

  if (boundsPts.length > 0) {
    const bounds = L.latLngBounds(boundsPts);
    fpMap.fitBounds(bounds, { padding: [40, 40], maxZoom: fpScope === "day" ? 15 : 12, animate: false });
  }

  drawFootprintMapLayers(visits, activities);
}

function aggregateRouteCorridors(activities, zoom, viewBounds) {
  const step = zoom < 9 ? 0.06 : (zoom < 11 ? 0.022 : (zoom < 13 ? 0.008 : (zoom < 15 ? 0.004 : 0.0022)));
  const quant = v => Math.round(v / step) * step;
  const corridorMap = new Map();
  const paddedBounds = viewBounds ? viewBounds.pad(0.3) : null;

  for (const a of activities) {
    if (paddedBounds && zoom >= 10) {
      const startIn = paddedBounds.contains([a.start_lat, a.start_lng]);
      const endIn = paddedBounds.contains([a.end_lat, a.end_lng]);
      if (!startIn && !endIn) continue;
    }

    const qSLat = quant(a.start_lat);
    const qSLng = quant(a.start_lng);
    const qELat = quant(a.end_lat);
    const qELng = quant(a.end_lng);

    if (qSLat === qELat && qSLng === qELng) continue;

    const p1 = `${qSLat.toFixed(4)},${qSLng.toFixed(4)}`;
    const p2 = `${qELat.toFixed(4)},${qELng.toFixed(4)}`;
    const forward = p1 < p2;
    const key = forward ? `${p1}|${p2}` : `${p2}|${p1}`;

    if (!corridorMap.has(key)) {
      corridorMap.set(key, {
        sumLat1: 0, sumLng1: 0,
        sumLat2: 0, sumLng2: 0,
        count: 0,
        totalDistM: 0,
        modeCounts: {}
      });
    }
    const c = corridorMap.get(key);
    c.sumLat1 += forward ? a.start_lat : a.end_lat;
    c.sumLng1 += forward ? a.start_lng : a.end_lng;
    c.sumLat2 += forward ? a.end_lat : a.start_lat;
    c.sumLng2 += forward ? a.end_lng : a.start_lng;
    c.count += 1;
    c.totalDistM += Number(a.distance_m) || 0;
    const t = a.activity_type || "unknown";
    c.modeCounts[t] = (c.modeCounts[t] || 0) + 1;
  }

  let list = [...corridorMap.values()].map(c => {
    const totalKm = c.totalDistM / 1000;
    return {
      lat1: c.sumLat1 / c.count,
      lng1: c.sumLng1 / c.count,
      lat2: c.sumLat2 / c.count,
      lng2: c.sumLng2 / c.count,
      count: c.count,
      totalDistM: c.totalDistM,
      score: c.count * 2.5 + Math.sqrt(totalKm) * 1.4,
      modeCounts: c.modeCounts
    };
  });

  list.sort((a, b) => b.score - a.score);
  const maxLines = zoom < 11 ? 45 : 40;
  list = list.slice(0, maxLines);

  return list.sort((a, b) => a.score - b.score);
}

function clusterPlacesByPixels(placeList, zoom) {
  const radiusPx = zoom < 9 ? 54 : (zoom < 11 ? 46 : (zoom < 13 ? 36 : 26));
  const clusters = [];

  const sorted = [...placeList].sort((a, b) => b.count - a.count);

  for (const p of sorted) {
    const pt = fpMap.project([p.lat, p.lng], zoom);
    let target = null;
    for (const cl of clusters) {
      const dx = cl.px.x - pt.x;
      const dy = cl.px.y - pt.y;
      if (dx * dx + dy * dy <= radiusPx * radiusPx) {
        target = cl;
        break;
      }
    }
    if (target) {
      target.places.push(p);
      target.totalVisits += p.count;
      target.totalMin += p.totalMin;
    } else {
      clusters.push({
        lat: p.lat,
        lng: p.lng,
        px: pt,
        places: [p],
        totalVisits: p.count,
        totalMin: p.totalMin
      });
    }
  }
  return clusters;
}

function drawFootprintMapLayers(visits, activities) {
  if (!fpMap || !fpRouteLayer || !fpMarkerLayer) return;

  fpRouteLayer.clearLayers();
  fpMarkerLayer.clearLayers();

  const zoom = fpMap.getZoom();
  const viewBounds = fpMap.getBounds();
  const isDetailed = fpScope === "day" || zoom >= 14;

  // 1) Routes
  let renderedRouteCount = 0;
  if (fpShowRoutes) {
    if (fpScope === "day") {
      activities.forEach(a => {
        const meta = FP_MODE_META[a.activity_type] || FP_MODE_META.unknown;
        const distKm = (Number(a.distance_m) || 0) / 1000;
        const weight = Math.min(5.5, meta.weight + 0.8 + Math.log10(distKm + 1) * 0.7);
        L.polyline(
          [[a.start_lat, a.start_lng], [a.end_lat, a.end_lng]],
          {
            color: meta.color,
            weight,
            opacity: 0.92,
            dashArray: meta.dash || undefined
          }
        )
          .bindPopup(`
            <div class="fp-popup">
              <div class="fp-popup-title">${escapeHtml(fpModeLabel(a.activity_type))} 이동</div>
              <div class="fp-popup-meta">${escapeHtml(a.activity_date)} · ${fpKstTime(a.start_time)} ~ ${fpKstTime(a.end_time)}</div>
              <div class="fp-popup-meta">거리 ${fpFormatKm(a.distance_m)} · 소요 ${fpFormatDuration(a.duration_min)}</div>
            </div>
          `)
          .addTo(fpRouteLayer);
      });
      renderedRouteCount = activities.length;
    } else {
      const corridors = aggregateRouteCorridors(activities, zoom, viewBounds);
      corridors.forEach(c => {
        const topMode = Object.entries(c.modeCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || "unknown";
        const meta = FP_MODE_META[topMode] || FP_MODE_META.unknown;
        const distKm = c.totalDistM / 1000;

        const weight = Math.min(6.8, 2.0 + Math.log2(c.count) * 0.95 + Math.log10(distKm + 1) * 0.8);
        const opacity = Math.min(0.92, 0.50 + Math.log2(c.count) * 0.08 + Math.log10(distKm + 1) * 0.06);
        const dash = topMode === "flying" ? "6 6" : undefined;

        L.polyline(
          [[c.lat1, c.lng1], [c.lat2, c.lng2]],
          {
            color: meta.color,
            weight,
            opacity,
            dashArray: dash
          }
        )
          .bindPopup(`
            <div class="fp-popup">
              <div class="fp-popup-title">핵심 이동 구간 (${escapeHtml(fpModeLabel(topMode))})</div>
              <div class="fp-popup-meta">총 ${c.count.toLocaleString("ko-KR")}회 이동 · 누적 ${fpFormatKm(c.totalDistM)}</div>
            </div>
          `)
          .addTo(fpRouteLayer);
      });
      renderedRouteCount = corridors.length;
    }
  }

  // 2) Places
  const placeGroups = new Map();
  visits.forEach((v, idx) => {
    const info = fpResolvePlaceInfo(v);
    if (!placeGroups.has(info.placeId)) {
      placeGroups.set(info.placeId, {
        ...info,
        lat: v.lat,
        lng: v.lng,
        count: 0,
        totalMin: 0,
        lastDate: v.visit_date,
        orders: []
      });
    }
    const g = placeGroups.get(info.placeId);
    g.count += 1;
    g.totalMin += Number(v.duration_min) || 0;
    if (v.visit_date > g.lastDate) g.lastDate = v.visit_date;
    g.orders.push(idx + 1);
  });

  const allPlaces = [...placeGroups.values()];
  const paddedPlaceBounds = fpScope === "day" ? null : viewBounds.pad(0.2);
  const visiblePlaces = paddedPlaceBounds
    ? allPlaces.filter(p => paddedPlaceBounds.contains([p.lat, p.lng]))
    : allPlaces;

  if (isDetailed) {
    visiblePlaces.forEach(g => {
      const radius = fpScope === "day"
        ? 7
        : Math.min(13, Math.max(4.5, 4 + Math.sqrt(g.count) * 1.3));

      const marker = L.circleMarker([g.lat, g.lng], {
        radius,
        color: g.isNamed ? "#ffffff" : "#d4d4d8",
        weight: g.isNamed ? 2.0 : 1.3,
        fillColor: g.isNamed ? "#ffffff" : "#71717a",
        fillOpacity: g.isNamed ? 0.5 : 0.3
      });

      const catLabel = FP_CATEGORY_LABELS[g.category] || "기타";
      const gmapUrl = `https://www.google.com/maps/search/?api=1&query=${g.lat},${g.lng}`;
      const orderInfo = fpScope === "day"
        ? `<div class="fp-popup-meta">방문 순서: #${g.orders.join(", #")} · 체류 ${fpFormatDuration(g.totalMin)}</div>`
        : `<div class="fp-popup-meta">방문 ${g.count}회 · 총 체류 ${fpFormatDuration(g.totalMin)} · 최근 ${escapeHtml(g.lastDate)}</div>`;

      marker.bindPopup(`
        <div class="fp-popup">
          <div class="fp-popup-title">${escapeHtml(g.name)} <span class="fp-cat-tag">${escapeHtml(catLabel)}</span></div>
          ${orderInfo}
          ${g.note ? `<div class="fp-popup-note">${escapeHtml(g.note)}</div>` : ""}
          <div class="fp-popup-actions">
            <button type="button" class="btn-sm fp-popup-btn" onclick="openFootprintPlaceModal('${escapeHtml(g.placeId)}', ${g.lat}, ${g.lng})">장소명 지정/수정</button>
            <a class="btn-sm fp-popup-btn" href="${gmapUrl}" target="_blank" rel="noopener noreferrer">구글 지도 확인 ↗</a>
          </div>
        </div>
      `);
      marker.addTo(fpMarkerLayer);
    });
  } else {
    const clusters = clusterPlacesByPixels(visiblePlaces, zoom);
    clusters.forEach(cl => {
      if (cl.places.length === 1) {
        const g = cl.places[0];
        const marker = L.circleMarker([g.lat, g.lng], {
          radius: Math.min(11, Math.max(5, 4 + Math.sqrt(g.count))),
          color: "#ffffff",
          weight: 1.6,
          fillColor: "#ffffff",
          fillOpacity: 0.4
        });
        marker.bindTooltip(`${g.name} (${g.count}회)`, { direction: "top", offset: [0, -6] });
        marker.on("click", () => fpMap.setView([g.lat, g.lng], 15, { animate: true }));
        marker.addTo(fpMarkerLayer);
      } else {
        const size = Math.min(44, Math.max(26, 22 + Math.round(Math.log2(cl.places.length + 1) * 4)));
        const icon = L.divIcon({
          className: "fp-cluster-wrap",
          html: `<div class="fp-cluster-circle" style="width:${size}px;height:${size}px;line-height:${size - 2}px;">${cl.places.length}</div>`,
          iconSize: [size, size],
          iconAnchor: [size / 2, size / 2]
        });

        const topNames = cl.places.slice(0, 2).map(p => p.name).join(", ");
        const marker = L.marker([cl.lat, cl.lng], { icon });
        marker.bindTooltip(
          `장소 ${cl.places.length}곳 · 방문 ${cl.totalVisits}회 (${topNames}${cl.places.length > 2 ? " 외" : ""}) — 클릭하여 확대`,
          { direction: "top", offset: [0, -size / 2] }
        );
        marker.on("click", () => {
          const pts = cl.places.map(p => [p.lat, p.lng]);
          fpMap.fitBounds(L.latLngBounds(pts), { padding: [50, 50], maxZoom: Math.min(15, zoom + 3) });
        });
        marker.addTo(fpMarkerLayer);
      }
    });
  }

  const metaEl = document.getElementById("fp-map-meta");
  if (metaEl) {
    const viewLabel = isDetailed ? "상세 보기" : "광역 요약 (확대 시 개별 장소)";
    const routeText = fpShowRoutes ? `핵심 동선 ${renderedRouteCount}개` : "이동선 숨김";
    metaEl.innerText = `${viewLabel} · 화면 내 거점 ${visiblePlaces.length}곳 · ${routeText}`;
  }
}

function focusFootprintOnMap(lat, lng, placeId) {
  if (!fpMap) return;
  fpMap.setView([lat, lng], 15, { animate: true });
  setTimeout(() => {
    if (fpMarkerLayer) {
      fpMarkerLayer.eachLayer(layer => {
        if (layer.getLatLng) {
          const ll = layer.getLatLng();
          if (Math.abs(ll.lat - lat) < 0.00015 && Math.abs(ll.lng - lng) < 0.00015 && layer.openPopup) {
            layer.openPopup();
          }
        }
      });
    }
  }, 300);
  const mapEl = document.getElementById("fp-map");
  if (mapEl) mapEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

// =========================================================
// CHART.JS MONOCHROME ANALYTICS
// =========================================================
function renderFootprintCharts(activities) {
  Object.values(fpCharts).forEach(ch => ch && ch.destroy());
  fpCharts = {};

  const periodCanvas = document.getElementById("fp-chart-period");
  const modesCanvas = document.getElementById("fp-chart-modes");
  const periodTitle = document.getElementById("fp-chart-period-title");
  if (!periodCanvas || !modesCanvas) return;

  const commonGrid = { color: "#1d1d1d" };
  const commonTicks = { color: "#888888", font: { size: 11 } };

  const bucketMap = new Map();
  if (fpScope === "all") {
    if (periodTitle) periodTitle.innerText = "MONTHLY DISTANCE (월별 누적 이동 거리 KM)";
    activities.forEach(a => {
      const k = a.activity_date.slice(0, 7);
      bucketMap.set(k, (bucketMap.get(k) || 0) + (Number(a.distance_m) || 0) / 1000);
    });
  } else if (fpScope === "year") {
    if (periodTitle) periodTitle.innerText = `${fpSelectedYear}년 월별 이동 거리 (KM)`;
    for (let m = 1; m <= 12; m++) {
      bucketMap.set(String(m).padStart(2, "0") + "월", 0);
    }
    activities.forEach(a => {
      const k = a.activity_date.slice(5, 7) + "월";
      bucketMap.set(k, (bucketMap.get(k) || 0) + (Number(a.distance_m) || 0) / 1000);
    });
  } else if (fpScope === "month") {
    if (periodTitle) periodTitle.innerText = `${fpSelectedMonth} 일별 이동 거리 (KM)`;
    activities.forEach(a => {
      const k = a.activity_date.slice(8, 10) + "일";
      bucketMap.set(k, (bucketMap.get(k) || 0) + (Number(a.distance_m) || 0) / 1000);
    });
  } else {
    if (periodTitle) periodTitle.innerText = `${fpSelectedDay} 시간대별 이동 거리 (KM)`;
    activities.forEach(a => {
      const k = fpKstTime(a.start_time);
      bucketMap.set(k, (bucketMap.get(k) || 0) + (Number(a.distance_m) || 0) / 1000);
    });
  }

  const periodLabels = [...bucketMap.keys()];
  const periodVals = periodLabels.map(k => Math.round(bucketMap.get(k) * 10) / 10);

  fpCharts.period = new Chart(periodCanvas, {
    type: "bar",
    data: {
      labels: periodLabels,
      datasets: [{
        label: "이동 거리 (km)",
        data: periodVals,
        backgroundColor: "rgba(255, 255, 255, 0.72)",
        borderColor: "#ffffff",
        borderWidth: 1
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: { x: { grid: commonGrid, ticks: commonTicks }, y: { grid: commonGrid, ticks: commonTicks } }
    }
  });

  const modeTotals = new Map();
  activities.forEach(a => {
    const t = a.activity_type || "unknown";
    modeTotals.set(t, (modeTotals.get(t) || 0) + (Number(a.distance_m) || 0) / 1000);
  });
  const sortedModes = [...modeTotals.entries()].sort((a, b) => b[1] - a[1]);

  fpCharts.modes = new Chart(modesCanvas, {
    type: "bar",
    data: {
      labels: sortedModes.map(([k]) => fpModeLabel(k)),
      datasets: [{
        label: "이동 거리 (km)",
        data: sortedModes.map(([, v]) => Math.round(v * 10) / 10),
        backgroundColor: sortedModes.map(([k]) => {
          const meta = FP_MODE_META[k] || FP_MODE_META.unknown;
          return meta.color;
        }),
        borderColor: "#000000",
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
// OVERVIEW PANELS (TOP PLACES + DAILY SUMMARY LIST)
// =========================================================
function renderFootprintOverviewPanels(visits, activities, archives) {
  const topPlacesEl = document.getElementById("fp-top-places-list");
  const dailyListEl = document.getElementById("fp-daily-summary-list");

  if (topPlacesEl) {
    const agg = new Map();
    visits.forEach(v => {
      const info = fpResolvePlaceInfo(v);
      if (!agg.has(info.placeId)) {
        agg.set(info.placeId, { ...info, lat: v.lat, lng: v.lng, count: 0, totalMin: 0 });
      }
      const row = agg.get(info.placeId);
      row.count += 1;
      row.totalMin += Number(v.duration_min) || 0;
    });

    const ranked = [...agg.values()]
      .sort((a, b) => b.count - a.count || b.totalMin - a.totalMin)
      .slice(0, 15);

    if (ranked.length === 0) {
      topPlacesEl.innerHTML = `<p class="fp-empty">방문 기록이 없습니다.</p>`;
    } else {
      topPlacesEl.innerHTML = ranked.map((p, i) => `
        <div class="fp-rank-row">
          <div class="fp-rank-main" onclick="focusFootprintOnMap(${p.lat}, ${p.lng}, '${escapeHtml(p.placeId)}')">
            <span class="fp-rank-num">${String(i + 1).padStart(2, "0")}</span>
            <div class="fp-rank-info">
              <div class="fp-rank-name">
                ${escapeHtml(p.name)}
                <span class="fp-cat-tag">${escapeHtml(FP_CATEGORY_LABELS[p.category] || "기타")}</span>
              </div>
              <div class="fp-rank-sub">방문 ${p.count}회 · 총 체류 ${fpFormatDuration(p.totalMin)}</div>
            </div>
          </div>
          <button type="button" class="btn-sm" onclick="openFootprintPlaceModal('${escapeHtml(p.placeId)}', ${p.lat}, ${p.lng})">이름</button>
        </div>
      `).join("");
    }
  }

  if (dailyListEl) {
    const dayMap = new Map();
    const ensureDay = d => {
      if (!dayMap.has(d)) dayMap.set(d, { date: d, visits: 0, distM: 0, archives: 0, mainPlaces: new Set() });
      return dayMap.get(d);
    };

    visits.forEach(v => {
      const row = ensureDay(v.visit_date);
      row.visits += 1;
      const info = fpResolvePlaceInfo(v);
      if (info.isNamed && info.category !== "HOME") {
        row.mainPlaces.add(info.name);
      }
    });
    activities.forEach(a => {
      const row = ensureDay(a.activity_date);
      row.distM += Number(a.distance_m) || 0;
    });
    archives.forEach(arc => {
      const d = arc.record_date || fpKstDate(arc.created_at);
      if (d) ensureDay(d).archives += 1;
    });

    const sortedDays = [...dayMap.values()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 60);

    if (sortedDays.length === 0) {
      dailyListEl.innerHTML = `<p class="fp-empty">일자별 기록이 없습니다.</p>`;
    } else {
      dailyListEl.innerHTML = sortedDays.map(d => {
        const placePreview = [...d.mainPlaces].slice(0, 2).join(" · ");
        return `
          <div class="fp-day-row" onclick="jumpToFootprintDate('${escapeHtml(d.date)}')">
            <div class="fp-day-row-left">
              <span class="board-date-mono">${escapeHtml(d.date)}</span>
              <span class="fp-day-row-places">${placePreview ? escapeHtml(placePreview) : `방문 ${d.visits}곳`}</span>
            </div>
            <div class="fp-day-row-right">
              <span class="fp-day-row-dist">${fpFormatKm(d.distM)}</span>
              ${d.archives > 0 ? `<span class="fp-arc-badge">ARCHIVE ${d.archives}</span>` : ""}
            </div>
          </div>
        `;
      }).join("");
    }
  }
}

// =========================================================
// DAY CHRONICLE + 02. ARCHIVE INTEGRATION
// =========================================================
function renderFootprintDayChronicle(visits, activities, archives) {
  const titleEl = document.getElementById("fp-day-title");
  const timelineEl = document.getElementById("fp-day-timeline-list");
  const archiveEl = document.getElementById("fp-day-archive-list");

  if (titleEl) {
    titleEl.innerText = `${fpSelectedDay} CHRONICLE (시간순 상세 동선)`;
  }

  const events = [
    ...visits.map(v => ({ kind: "visit", start: v.start_time, data: v })),
    ...activities.map(a => ({ kind: "activity", start: a.start_time, data: a }))
  ].sort((a, b) => new Date(a.start) - new Date(b.start));

  if (timelineEl) {
    if (events.length === 0) {
      timelineEl.innerHTML = `<p class="fp-empty">${escapeHtml(fpSelectedDay)}에 기록된 이동·방문 데이터가 없습니다.</p>`;
    } else {
      timelineEl.innerHTML = events.map(ev => {
        if (ev.kind === "visit") {
          const v = ev.data;
          const info = fpResolvePlaceInfo(v);
          const catLabel = FP_CATEGORY_LABELS[info.category] || "기타";
          return `
            <div class="fp-tl-item fp-tl-visit">
              <div class="fp-tl-time">${fpKstTime(v.start_time)} ~ ${fpKstTime(v.end_time)}</div>
              <div class="fp-tl-body">
                <div class="fp-tl-head">
                  <span class="fp-tl-title" onclick="focusFootprintOnMap(${v.lat}, ${v.lng}, '${escapeHtml(info.placeId)}')">
                    ${escapeHtml(info.name)}
                  </span>
                  <span class="fp-cat-tag">${escapeHtml(catLabel)}</span>
                  <button type="button" class="btn-sm" onclick="openFootprintPlaceModal('${escapeHtml(info.placeId)}', ${v.lat}, ${v.lng})">이름</button>
                </div>
                <div class="fp-tl-meta">체류 ${fpFormatDuration(v.duration_min)}${info.note ? ` · ${escapeHtml(info.note)}` : ""}</div>
              </div>
            </div>
          `;
        }
        const a = ev.data;
        const meta = FP_MODE_META[a.activity_type] || FP_MODE_META.unknown;
        return `
          <div class="fp-tl-item fp-tl-activity">
            <div class="fp-tl-time">${fpKstTime(a.start_time)} ~ ${fpKstTime(a.end_time)}</div>
            <div class="fp-tl-body">
              <div class="fp-tl-move">
                <span class="fp-mode-dot" style="background:${meta.color};"></span>
                <span>${escapeHtml(fpModeLabel(a.activity_type))} 이동 · <strong>${fpFormatKm(a.distance_m)}</strong> (${fpFormatDuration(a.duration_min)})</span>
              </div>
            </div>
          </div>
        `;
      }).join("");
    }
  }

  if (archiveEl) {
    if (archives.length === 0) {
      archiveEl.innerHTML = `
        <p class="fp-empty">이 날짜(${escapeHtml(fpSelectedDay)})에 등록된 02. ARCHIVE 게시물이 없습니다.</p>
        <p class="fp-empty" style="margin-top:6px;">※ 02. ARCHIVE에 올린 기록은 기록 날짜(record_date) 기준으로 자동 연동됩니다.</p>
      `;
    } else {
      archiveEl.innerHTML = archives.map(arc => {
        const imgs = Array.isArray(arc.image_urls) && arc.image_urls.length > 0
          ? arc.image_urls
          : (arc.image_url ? [arc.image_url] : []);
        const thumb = imgs[0] || "";
        const photoTag = imgs.length > 1 ? `<span class="fp-cat-tag">+${imgs.length - 1}장</span>` : "";
        return `
          <div class="fp-arc-card" onclick="switchTab('archive')">
            ${thumb ? `<img src="${escapeHtml(thumb)}" alt="${escapeHtml(arc.title)}" />` : ""}
            <div class="fp-arc-card-body">
              <div class="fp-arc-card-title">${escapeHtml(arc.title)}${photoTag}</div>
              <div class="fp-arc-card-desc">${escapeHtml(arc.description || "")}</div>
            </div>
          </div>
        `;
      }).join("");
    }
  }
}

// =========================================================
// PLACE NAMING MODAL (SAVES TO footprint_places)
// =========================================================
function openFootprintPlaceModal(placeId, lat, lng) {
  const existing = fpPlacesMap.get(placeId);
  document.getElementById("fp-edit-place-id").value = placeId;
  document.getElementById("fp-edit-place-lat").value = lat;
  document.getElementById("fp-edit-place-lng").value = lng;
  document.getElementById("fp-edit-place-name").value = existing ? existing.custom_name : "";
  document.getElementById("fp-edit-place-cat").value = existing ? (existing.category || "ETC") : "ETC";
  document.getElementById("fp-edit-place-note").value = existing ? (existing.note || "") : "";
  document.getElementById("fp-edit-place-coords").innerText = `좌표: ${Number(lat).toFixed(6)}, ${Number(lng).toFixed(6)} · ID: ${placeId.slice(0, 22)}`;
  document.getElementById("fp-edit-place-gmap").href = `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
  document.getElementById("fp-edit-place-status").innerText = "";
  document.getElementById("fp-place-modal").classList.add("open");
}

function closeFootprintPlaceModal() {
  document.getElementById("fp-place-modal").classList.remove("open");
}

async function saveFootprintPlaceModal() {
  if (!currentUser || currentUser.email !== ADMIN_EMAIL) return;
  const placeId = document.getElementById("fp-edit-place-id").value;
  const lat = parseFloat(document.getElementById("fp-edit-place-lat").value);
  const lng = parseFloat(document.getElementById("fp-edit-place-lng").value);
  const customName = document.getElementById("fp-edit-place-name").value.trim();
  const category = document.getElementById("fp-edit-place-cat").value;
  const note = document.getElementById("fp-edit-place-note").value.trim();
  const statusEl = document.getElementById("fp-edit-place-status");

  if (!customName) {
    statusEl.innerText = "장소 이름을 입력하세요.";
    return;
  }

  statusEl.innerText = "SAVING...";
  const payload = {
    place_id: placeId,
    custom_name: customName,
    category,
    lat: Number.isFinite(lat) ? lat : null,
    lng: Number.isFinite(lng) ? lng : null,
    note,
    updated_at: new Date().toISOString()
  };

  const { error } = await sb
    .from("footprint_places")
    .upsert(payload, { onConflict: "place_id" });

  if (error) {
    statusEl.innerText = "ERROR : " + error.message;
    return;
  }

  fpPlacesMap.set(placeId, payload);
  closeFootprintPlaceModal();
  renderFootprintsView();
}

// =========================================================
// PUBLIC KOREA DOT-MATRIX MAP & ARCHIVE BIDIRECTIONAL LINK
// =========================================================
async function fpFetchAllRows(table, orderCol) {
  const all = [];
  const pageSize = 1000;
  let from = 0;
  while (true) {
    let query = sb.from(table).select("*").range(from, from + pageSize - 1);
    if (orderCol) query = query.order(orderCol, { ascending: true });
    const { data, error } = await query;
    if (error) throw error;
    if (!data || data.length === 0) break;
    all.push(...data);
    if (data.length < pageSize) break;
    from += pageSize;
  }
  return all;
}

function fpExtractArchiveCellIds(archiveItem) {
  const grid = window.KOREA_DOT_GRID;
  if (!grid || !archiveItem) return [];
  const locs = (typeof getArchiveLocations === "function")
    ? getArchiveLocations(archiveItem)
    : (() => {
        const list = [];
        if (Array.isArray(archiveItem.locations)) list.push(...archiveItem.locations);
        if (archiveItem.lat !== null && archiveItem.lat !== undefined && archiveItem.lng !== null && archiveItem.lng !== undefined) {
          list.push({ lat: archiveItem.lat, lng: archiveItem.lng });
        }
        return list;
      })();
  const out = [];
  const seen = new Set();
  for (const loc of locs) {
    const cid = (loc.grid_id && grid.landSet.has(loc.grid_id))
      ? loc.grid_id
      : grid.snapToLandCell(loc.lat ?? loc.latitude, loc.lng ?? loc.longitude);
    if (cid && !seen.has(cid)) {
      seen.add(cid);
      out.push(cid);
    }
  }
  return out;
}

function fpAggregateDotRows(visits, activities, archives) {
  const grid = window.KOREA_DOT_GRID;
  if (!grid) return [];
  const counts = new Map();
  const sources = new Map();

  const bump = (lat, lng, src) => {
    const cid = grid.snapToLandCell(lat, lng);
    if (!cid) return;
    counts.set(cid, (counts.get(cid) || 0) + 1);
    const prev = sources.get(cid);
    if (!prev) sources.set(cid, src);
    else if (prev !== src) sources.set(cid, "both");
  };

  (visits || []).forEach(v => bump(v.lat, v.lng, "timeline"));
  (activities || []).forEach(a => {
    bump(a.start_lat, a.start_lng, "timeline");
    bump(a.end_lat, a.end_lng, "timeline");
  });
  (archives || []).forEach(item => {
    const cids = fpExtractArchiveCellIds(item);
    cids.forEach(cid => {
      counts.set(cid, (counts.get(cid) || 0) + 1);
      const prev = sources.get(cid);
      if (!prev) sources.set(cid, "archive");
      else if (prev !== "archive") sources.set(cid, "both");
    });
  });

  const nowIso = new Date().toISOString();
  const rows = [];
  for (const [cid, cnt] of counts.entries()) {
    const level = cnt >= 10 ? 3 : (cnt >= 3 ? 2 : 1);
    rows.push({
      cell_id: cid,
      visit_level: level,
      source_flags: sources.get(cid) || "timeline",
      updated_at: nowIso
    });
  }
  return rows;
}

function mergeAdminTimelineIntoDotState(visits, activities, archives) {
  const rows = fpAggregateDotRows(visits, activities, archives);
  let timelineCells = 0;
  let archiveOnlyCells = 0;
  rows.forEach(r => {
    const prev = fpDotState.cellLevels.get(r.cell_id) || 0;
    fpDotState.cellLevels.set(r.cell_id, Math.max(prev, r.visit_level));
    if (r.source_flags === "archive" || r.source_flags === "both") {
      fpDotState.archiveCells.add(r.cell_id);
      if (r.source_flags === "archive") archiveOnlyCells += 1;
    }
    if (r.source_flags === "timeline" || r.source_flags === "both") timelineCells += 1;
  });
  fpDotState.timelineCount = Math.max(fpDotState.timelineCount, timelineCells);
  fpDotState.archiveCount = Math.max(fpDotState.archiveCount, fpDotState.archiveCells.size);
  updateFootprintDotSummary();
}

async function syncPublicFootprintDotsFromAdmin(visits, activities, archives) {
  if (!fpIsAdminSession()) return "";
  const rows = fpAggregateDotRows(visits, activities, archives);
  if (rows.length === 0) return "";
  mergeAdminTimelineIntoDotState(visits, activities, archives);

  try {
    for (let i = 0; i < rows.length; i += 400) {
      const batch = rows.slice(i, i + 400);
      const { error } = await sb
        .from("public_footprint_dots")
        .upsert(batch, { onConflict: "cell_id" });
      if (error) {
        if (/public_footprint_dots|does not exist|schema cache|404/i.test(String(error.message || ""))) {
          return "(공개 점 지도 테이블 미생성 — SQL 초안 실행 후 자동 동기화됨)";
        }
        return "(공개 점 지도 동기화 보류: " + error.message + ")";
      }
    }
    return `(공개 점 지도 ${rows.length}셀 동기화 완료)`;
  } catch (_) {
    return "";
  }
}

window.syncArchiveDotsToPublicMap = async function (archives) {
  try {
    if (fpIsAdminSession()) {
      await syncPublicFootprintDotsFromAdmin(fpVisits, fpActivities, archives);
    }
    await loadPublicFootprintsDotMap(true);
  } catch (_) {}
};

async function loadPublicFootprintsDotMap(forceReload = false) {
  const grid = window.KOREA_DOT_GRID;
  if (!grid) return;
  if (fpDotState.loadedPublic && !forceReload) {
    renderFootprintDotMap();
    return;
  }

  const cellLevels = new Map();
  const archiveCells = new Set();
  let timelineCells = 0;
  let tableMissing = false;

  // 1) Anonymous aggregate dot cells (`public_footprint_dots`)
  try {
    const { data, error } = await sb
      .from("public_footprint_dots")
      .select("cell_id,visit_level,source_flags")
      .limit(10000);
    if (error) {
      if (/does not exist|schema cache|404|PGRST/i.test(String(error.message || "") + String(error.code || ""))) {
        tableMissing = true;
      }
    } else if (Array.isArray(data)) {
      data.forEach(row => {
        if (!row || !row.cell_id || !grid.landSet.has(row.cell_id)) return;
        const lv = Math.min(3, Math.max(1, Number(row.visit_level) || 1));
        cellLevels.set(row.cell_id, lv);
        if (row.source_flags === "archive" || row.source_flags === "both") {
          archiveCells.add(row.cell_id);
        }
        if (row.source_flags === "timeline" || row.source_flags === "both") {
          timelineCells += 1;
        }
      });
    }
  } catch (_) {
    tableMissing = true;
  }

  // 2) Public Archive GPS coordinates (graceful fallback if `locations` column not yet migrated)
  try {
    let arcRes = await sb.from("archives").select("id,title,location_name,lat,lng,locations").limit(500);
    if (arcRes.error && /locations|column|schema cache/i.test(String(arcRes.error.message || ""))) {
      arcRes = await sb.from("archives").select("id,title,location_name,lat,lng").limit(500);
    }
    if (!arcRes.error && Array.isArray(arcRes.data)) {
      arcRes.data.forEach(item => {
        const cids = fpExtractArchiveCellIds(item);
        cids.forEach(cid => {
          archiveCells.add(cid);
          const prev = cellLevels.get(cid) || 0;
          cellLevels.set(cid, Math.max(prev, 2));
        });
      });
    }
  } catch (_) {}

  fpDotState.cellLevels = cellLevels;
  fpDotState.archiveCells = archiveCells;
  fpDotState.timelineCount = timelineCells;
  fpDotState.archiveCount = archiveCells.size;
  fpDotState.loadedPublic = true;
  fpDotState.publicTableMissing = tableMissing;

  if (fpIsAdminSession() && fpLoaded && (fpVisits.length > 0 || fpActivities.length > 0)) {
    mergeAdminTimelineIntoDotState(fpVisits, fpActivities, cachedArchives);
  }

  updateFootprintDotSummary();
  renderFootprintDotMap();
}

function updateFootprintDotSummary() {
  const grid = window.KOREA_DOT_GRID;
  const sumEl = document.getElementById("fp-dot-summary");
  const brkEl = document.getElementById("fp-dot-breakdown");
  if (!grid || !sumEl) return;

  const explored = fpDotState.cellLevels.size;
  const total = grid.totalDots;
  const pct = total > 0 ? ((explored / total) * 100).toFixed(1) : "0.0";
  sumEl.innerText = `EXPLORED : ${explored.toLocaleString("ko-KR")} / ${total.toLocaleString("ko-KR")} DOTS (${pct}%)`;

  if (brkEl) {
    const parts = [];
    if (fpDotState.timelineCount > 0) parts.push(`TIMELINE ${fpDotState.timelineCount} DOTS`);
    if (fpDotState.archiveCount > 0) parts.push(`ARCHIVE ${fpDotState.archiveCount} DOTS`);
    if (fpDotState.publicTableMissing && !fpDotDemoMode) {
      parts.push("public_footprint_dots 마이그레이션 대기");
    }
    brkEl.innerText = parts.length > 0 ? parts.join(" · ") : "GRID READY (~5KM UNIFORM MATRIX)";
  }
}

function computeDotBaseFit(canvasW, canvasH) {
  const grid = window.KOREA_DOT_GRID;
  if (!grid) return { baseScale: 1, baseOx: 0, baseOy: 0 };
  const padX = Math.max(12, canvasW * 0.04);
  const padY = Math.max(16, canvasH * 0.05);
  const scaleX = (canvasW - padX * 2) / grid.numCols;
  const scaleY = (canvasH - padY * 2) / grid.numRows;
  const baseScale = Math.max(1.2, Math.min(scaleX, scaleY));
  const mapW = grid.numCols * baseScale;
  const mapH = grid.numRows * baseScale;
  return {
    baseScale,
    baseOx: (canvasW - mapW) / 2,
    baseOy: (canvasH - mapH) / 2
  };
}

function fpDotColor(level, isArchive, isHighlight) {
  if (isHighlight) return "#ffffff";
  if (level <= 0) return "#252529";
  if (fpDotAccent) {
    if (isArchive) return "#f5e6c8";
    if (level >= 3) return "#ffffff";
    if (level === 2) return "#b8cfe5";
    return "#6d88a3";
  }
  if (level >= 3) return "#ffffff";
  if (level === 2) return "#c8c8d0";
  return "#7e7e88";
}

function renderFootprintDotMap() {
  const canvas = document.getElementById("fp-dot-canvas");
  const stage = document.getElementById("fp-dot-stage");
  const grid = window.KOREA_DOT_GRID;
  if (!canvas || !stage || !grid) return;

  const rect = stage.getBoundingClientRect();
  const w = Math.max(280, Math.round(rect.width || stage.clientWidth || 720));
  const h = Math.max(300, Math.round(rect.height || stage.clientHeight || 520));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }

  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, w, h);

  // Subtle coordinate frame lines
  ctx.strokeStyle = "rgba(255,255,255,0.03)";
  ctx.lineWidth = 1;
  for (let gx = 1; gx < 6; gx++) {
    const px = Math.round((w / 6) * gx) + 0.5;
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px, h);
    ctx.stroke();
  }
  for (let gy = 1; gy < 5; gy++) {
    const py = Math.round((h / 5) * gy) + 0.5;
    ctx.beginPath();
    ctx.moveTo(0, py);
    ctx.lineTo(w, py);
    ctx.stroke();
  }

  const fit = computeDotBaseFit(w, h);
  fpDotTransform.baseScale = fit.baseScale;
  fpDotTransform.baseOx = fit.baseOx;
  fpDotTransform.baseOy = fit.baseOy;

  const effScale = fit.baseScale * fpDotTransform.scale;
  const cx = w / 2;
  const cy = h / 2;
  const baseRadius = Math.max(0.95, Math.min(4.6, effScale * 0.30));
  const pulsePhase = fpDotState.highlightCells.size > 0
    ? ((performance.now() - fpDotPulseStart) % 1800) / 1800
    : 0;

  const toScreen = (r, c) => {
    const bx = fit.baseOx + c * fit.baseScale;
    const by = fit.baseOy + (grid.numRows - 1 - r) * fit.baseScale;
    return [
      cx + (bx - cx) * fpDotTransform.scale + fpDotTransform.tx,
      cy + (by - cy) * fpDotTransform.scale + fpDotTransform.ty
    ];
  };

  // Pass 1: unvisited dots
  ctx.fillStyle = "#252529";
  ctx.beginPath();
  for (let i = 0; i < grid.dots.length; i++) {
    const dot = grid.dots[i];
    if (fpDotState.cellLevels.has(dot.id) || fpDotState.highlightCells.has(dot.id)) continue;
    const [sx, sy] = toScreen(dot.r, dot.c);
    if (sx < -6 || sx > w + 6 || sy < -6 || sy > h + 6) continue;
    ctx.moveTo(sx + baseRadius, sy);
    ctx.arc(sx, sy, baseRadius, 0, Math.PI * 2);
  }
  ctx.fill();

  // Pass 2: visited dots
  const activeR = baseRadius * 1.12;
  for (const [cid, lv] of fpDotState.cellLevels.entries()) {
    const coord = grid.cellIdToCoord(cid);
    if (!coord) continue;
    const [sx, sy] = toScreen(coord.r, coord.c);
    if (sx < -10 || sx > w + 10 || sy < -10 || sy > h + 10) continue;
    const isArch = fpDotState.archiveCells.has(cid);
    const isHi = fpDotState.highlightCells.has(cid);
    ctx.fillStyle = fpDotColor(lv, isArch, isHi);
    ctx.beginPath();
    ctx.arc(sx, sy, isHi ? activeR * 1.35 : activeR, 0, Math.PI * 2);
    ctx.fill();

    if (isArch && !isHi) {
      ctx.strokeStyle = fpDotAccent ? "rgba(245,230,200,0.65)" : "rgba(255,255,255,0.55)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(sx, sy, activeR + 2.4, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Pass 3: highlighted Archive jump dots with subtle pulse ring
  if (fpDotState.highlightCells.size > 0) {
    for (const cid of fpDotState.highlightCells) {
      const coord = grid.cellIdToCoord(cid);
      if (!coord) continue;
      const [sx, sy] = toScreen(coord.r, coord.c);
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(sx, sy, activeR * 1.4, 0, Math.PI * 2);
      ctx.fill();

      const ringR = activeR * 1.8 + pulsePhase * Math.max(12, activeR * 4.5);
      const ringAlpha = (1 - pulsePhase) * 0.85;
      ctx.strokeStyle = `rgba(255, 255, 255, ${ringAlpha.toFixed(3)})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(sx, sy, ringR, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

function startDotPulseLoop() {
  if (fpDotPulseRaf) return;
  fpDotPulseStart = performance.now();
  const tick = () => {
    if (fpDotState.highlightCells.size === 0 || fpViewMode !== "dot") {
      fpDotPulseRaf = null;
      return;
    }
    renderFootprintDotMap();
    fpDotPulseRaf = requestAnimationFrame(tick);
  };
  fpDotPulseRaf = requestAnimationFrame(tick);
}

function zoomFootprintDotMap(factor) {
  const next = Math.max(0.85, Math.min(6.0, fpDotTransform.scale * factor));
  fpDotTransform.scale = next;
  renderFootprintDotMap();
}

function resetFootprintDotMap() {
  fpDotTransform.scale = 1;
  fpDotTransform.tx = 0;
  fpDotTransform.ty = 0;
  renderFootprintDotMap();
}

function toggleFootprintDotAccent() {
  fpDotAccent = !fpDotAccent;
  const btn = document.getElementById("btn-fp-dot-accent");
  if (btn) btn.innerText = fpDotAccent ? "COLOR : ACCENT" : "COLOR : MONO";
  renderFootprintDotMap();
}

function clearFootprintDotHighlight() {
  fpDotState.highlightCells.clear();
  fpDotState.highlightLabel = "";
  const banner = document.getElementById("fp-dot-highlight-banner");
  if (banner) banner.style.display = "none";
  if (fpDotPulseRaf) {
    cancelAnimationFrame(fpDotPulseRaf);
    fpDotPulseRaf = null;
  }
  renderFootprintDotMap();
}

function initFootprintDotCanvasEvents() {
  if (fpDotCanvasEventsBound) return;
  const canvas = document.getElementById("fp-dot-canvas");
  const tooltip = document.getElementById("fp-dot-tooltip");
  const grid = window.KOREA_DOT_GRID;
  if (!canvas || !grid) return;
  fpDotCanvasEventsBound = true;

  canvas.addEventListener("pointerdown", e => {
    fpDotTransform.dragging = true;
    fpDotTransform.dragStartX = e.clientX;
    fpDotTransform.dragStartY = e.clientY;
    fpDotTransform.originTx = fpDotTransform.tx;
    fpDotTransform.originTy = fpDotTransform.ty;
    canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener("pointermove", e => {
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    if (fpDotTransform.dragging) {
      fpDotTransform.tx = fpDotTransform.originTx + (e.clientX - fpDotTransform.dragStartX);
      fpDotTransform.ty = fpDotTransform.originTy + (e.clientY - fpDotTransform.dragStartY);
      if (tooltip) tooltip.style.display = "none";
      renderFootprintDotMap();
      return;
    }

    if (!tooltip) return;
    const w = rect.width;
    const h = rect.height;
    const cx = w / 2;
    const cy = h / 2;
    const bx = (mx - cx - fpDotTransform.tx) / fpDotTransform.scale + cx;
    const by = (my - cy - fpDotTransform.ty) / fpDotTransform.scale + cy;
    const c = Math.round((bx - fpDotTransform.baseOx) / fpDotTransform.baseScale);
    const r = grid.numRows - 1 - Math.round((by - fpDotTransform.baseOy) / fpDotTransform.baseScale);
    const cid = "KR_" + r + "_" + c;

    if (!grid.landSet.has(cid)) {
      tooltip.style.display = "none";
      return;
    }
    const coord = grid.cellIdToCoord(cid);
    const region = grid.getRegionLabel(coord.lat, coord.lng);
    const lv = fpDotState.cellLevels.get(cid) || 0;
    const isArch = fpDotState.archiveCells.has(cid);
    const statusLabel = lv > 0
      ? `방문 LV.${lv}${isArch ? " · ARCHIVE" : ""}`
      : "미방문";
    tooltip.innerHTML = `<strong>${region}</strong><br/>${statusLabel} · ${cid}`;
    tooltip.style.display = "block";
    tooltip.style.left = `${Math.min(w - 150, Math.max(8, mx + 12))}px`;
    tooltip.style.top = `${Math.min(h - 48, Math.max(8, my + 12))}px`;
  });

  const endDrag = () => { fpDotTransform.dragging = false; };
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);
  canvas.addEventListener("pointerleave", () => {
    fpDotTransform.dragging = false;
    if (tooltip) tooltip.style.display = "none";
  });

  canvas.addEventListener("wheel", e => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.18 : 0.85;
    zoomFootprintDotMap(factor);
  }, { passive: false });

  window.addEventListener("resize", () => {
    if (fpViewMode === "dot") {
      const sec = document.getElementById("sec-footprints");
      if (sec && sec.classList.contains("active")) renderFootprintDotMap();
    }
  });
}

window.renderArchiveMiniDotMap = function (canvasEl, locations) {
  const grid = window.KOREA_DOT_GRID;
  if (!canvasEl || !grid) return;
  const w = canvasEl.width || 136;
  const h = canvasEl.height || 156;
  const ctx = canvasEl.getContext("2d");
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, w, h);

  const pad = 10;
  const scale = Math.min((w - pad * 2) / grid.numCols, (h - pad * 2) / grid.numRows);
  const ox = (w - grid.numCols * scale) / 2;
  const oy = (h - grid.numRows * scale) / 2;
  const dotR = Math.max(0.65, scale * 0.36);

  const activeCells = new Set();
  (locations || []).forEach(l => {
    const cid = (l.grid_id && grid.landSet.has(l.grid_id))
      ? l.grid_id
      : grid.snapToLandCell(l.lat ?? l.latitude, l.lng ?? l.longitude);
    if (cid) activeCells.add(cid);
  });

  ctx.fillStyle = "#2b2b31";
  ctx.beginPath();
  for (let i = 0; i < grid.dots.length; i++) {
    const dot = grid.dots[i];
    if (activeCells.has(dot.id)) continue;
    const sx = ox + dot.c * scale;
    const sy = oy + (grid.numRows - 1 - dot.r) * scale;
    ctx.moveTo(sx + dotR, sy);
    ctx.arc(sx, sy, dotR, 0, Math.PI * 2);
  }
  ctx.fill();

  for (const cid of activeCells) {
    const coord = grid.cellIdToCoord(cid);
    if (!coord) continue;
    const sx = ox + coord.c * scale;
    const sy = oy + (grid.numRows - 1 - coord.r) * scale;
    ctx.strokeStyle = "rgba(255,255,255,0.65)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(sx, sy, 6.5, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(sx, sy, 2.8, 0, Math.PI * 2);
    ctx.fill();
  }
};

window.focusArchiveOnFootprints = function (archiveItem) {
  const grid = window.KOREA_DOT_GRID;
  const cids = fpExtractArchiveCellIds(archiveItem);
  fpDotState.highlightCells = new Set(cids);
  cids.forEach(cid => {
    fpDotState.archiveCells.add(cid);
    const prev = fpDotState.cellLevels.get(cid) || 0;
    fpDotState.cellLevels.set(cid, Math.max(prev, 2));
  });
  fpDotState.highlightLabel = (archiveItem && (archiveItem.title || archiveItem.location_name)) || "ARCHIVE ENTRY";

  switchTab("footprints");
  setFootprintViewMode("dot");

  const banner = document.getElementById("fp-dot-highlight-banner");
  const textEl = document.getElementById("fp-dot-highlight-text");
  if (banner && textEl) {
    banner.style.display = cids.length > 0 ? "flex" : "none";
    textEl.innerText = `ARCHIVE LINK : ${fpDotState.highlightLabel} (${cids.length} DOTS HIGHLIGHTED)`;
  }

  // Center & zoom dot map on first highlighted cell
  if (grid && cids.length > 0) {
    requestAnimationFrame(() => {
      const stage = document.getElementById("fp-dot-stage");
      const rect = stage ? stage.getBoundingClientRect() : { width: 720, height: 520 };
      const w = rect.width || 720;
      const h = rect.height || 520;
      const fit = computeDotBaseFit(w, h);
      const coord = grid.cellIdToCoord(cids[0]);
      if (coord) {
        const bx = fit.baseOx + coord.c * fit.baseScale;
        const by = fit.baseOy + (grid.numRows - 1 - coord.r) * fit.baseScale;
        const targetScale = 2.3;
        fpDotTransform.scale = targetScale;
        fpDotTransform.tx = -(bx - w / 2) * targetScale;
        fpDotTransform.ty = -(by - h / 2) * targetScale;
      }
      updateFootprintDotSummary();
      startDotPulseLoop();
    });
  }
};

// =========================================================
// LOCALHOST-ONLY PREVIEW FIXTURE (?preview_fp_demo=public|admin|archive)
// Never runs on production github.io hostnames.
// =========================================================
(function initLocalhostFootprintDemo() {
  if (typeof window === "undefined") return;
  if (!["localhost", "127.0.0.1"].includes(window.location.hostname)) return;
  const qs = new URLSearchParams(window.location.search);
  const demoMode = qs.get("preview_fp_demo");
  if (!demoMode || !["public", "admin", "archive"].includes(demoMode)) return;

  fpDotDemoMode = demoMode;
  const seedDemoDots = () => {
    const grid = window.KOREA_DOT_GRID;
    if (!grid) return;
    const sampleCoords = [
      // Seoul / Incheon corridor (high density Lv.3)
      [37.5665, 126.9780, 3], [37.5512, 126.9882, 3], [37.5219, 127.0411, 3],
      [37.4563, 126.7052, 3], [37.4256, 126.6813, 3], [37.4840, 126.9297, 2],
      [37.4602, 126.4407, 2], [37.6584, 126.8320, 2], [37.3947, 127.1112, 2],
      [37.2636, 127.0286, 2], [37.5145, 127.1059, 3], [37.4019, 127.1086, 2],
      [37.5800, 127.0450, 2], [37.6200, 127.0800, 1], [37.3500, 126.9300, 2],
      [37.3200, 126.8300, 1], [37.4900, 126.7800, 2], [37.6800, 126.7600, 1],
      // Corridor down to Daejeon / Daegu / Busan
      [36.8151, 127.1139, 1], [36.3504, 127.3845, 2], [36.1200, 127.9500, 1],
      [35.8714, 128.6014, 2], [35.8562, 129.2247, 2], [35.5384, 129.3114, 1],
      [35.1796, 129.0756, 3], [35.1587, 129.1604, 3], [35.1028, 129.0403, 2],
      // East coast (Gangneung / Sokcho)
      [37.7519, 128.8761, 2], [38.2070, 128.5918, 2], [37.8813, 127.7298, 1],
      // West / South (Jeonju / Gwangju / Yeosu)
      [35.8242, 127.1480, 2], [35.1595, 126.8526, 2], [34.7604, 127.6622, 2],
      // Jeju
      [33.4996, 126.5312, 3], [33.2541, 126.5601, 2], [33.4586, 126.9425, 2],
      // Ulleungdo
      [37.4844, 130.9057, 1]
    ];
    fpDotState.cellLevels = new Map();
    fpDotState.archiveCells = new Set();
    sampleCoords.forEach(([la, ln, lv]) => {
      const cid = grid.snapToLandCell(la, ln);
      if (cid) fpDotState.cellLevels.set(cid, lv);
    });
    const archivePts = [
      [35.1796, 129.0756], // Busan
      [33.4996, 126.5312], // Jeju
      [37.7519, 128.8761]  // Gangneung
    ];
    archivePts.forEach(([la, ln]) => {
      const cid = grid.snapToLandCell(la, ln);
      if (cid) {
        fpDotState.archiveCells.add(cid);
        fpDotState.cellLevels.set(cid, Math.max(fpDotState.cellLevels.get(cid) || 0, 2));
      }
    });
    fpDotState.timelineCount = fpDotState.cellLevels.size;
    fpDotState.archiveCount = fpDotState.archiveCells.size;
    fpDotState.loadedPublic = true;
    fpDotState.publicTableMissing = false;

    const svgData = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(
      `<svg xmlns='http://www.w3.org/2000/svg' width='640' height='420'><rect width='640' height='420' fill='#0a0a0c'/><rect x='24' y='24' width='592' height='372' fill='none' stroke='#2c2c32'/><circle cx='320' cy='210' r='64' fill='none' stroke='#52525b' stroke-dasharray='4 4'/><text x='320' y='204' text-anchor='middle' fill='#e4e4e7' font-family='monospace' font-size='20'>BUSAN / EXIF GPS DEMO</text><text x='320' y='232' text-anchor='middle' fill='#71717a' font-family='monospace' font-size='13'>35.1796°N, 129.0756°E</text></svg>`
    );
    cachedArchives = [
      {
        id: 9901,
        title: "[DEMO] 부산 해운대 · 광안리 기록",
        description: "사진 EXIF GPS에서 추출된 위치가 아카이브 미니 지도 및 FOOTPRINTS 점 지도에 연동된 로컬 데모 게시물입니다.",
        record_date: "2026-12-12",
        category: "TRAVEL",
        location_name: "부산 해운대",
        image_url: svgData,
        image_urls: [svgData],
        lat: 35.1796,
        lng: 129.0756,
        locations: [
          { lat: 35.1796, lng: 129.0756, taken_at: "2026-12-12T15:20:00", source: "exif", grid_id: grid.snapToLandCell(35.1796, 129.0756) },
          { lat: 35.1587, lng: 129.1604, taken_at: "2026-12-12T18:45:00", source: "exif", grid_id: grid.snapToLandCell(35.1587, 129.1604) }
        ]
      }
    ];
  };

  window.addEventListener("DOMContentLoaded", () => {
    setTimeout(() => {
      seedDemoDots();
      if (demoMode === "admin") {
        const actions = document.getElementById("fp-admin-header-actions");
        if (actions) actions.style.display = "flex";
        const vis = document.getElementById("fp-visibility-badge");
        if (vis) vis.innerText = "PUBLIC + ADMIN";
        fpLoaded = true;
        fpVisits = [{ start_time: "2026-12-12T06:00:00Z", end_time: "2026-12-12T08:00:00Z", visit_date: "2026-12-12", duration_min: 120, place_id: "demo", semantic_type: "Unknown", lat: 35.1796, lng: 129.0756, probability: 0.9 }];
        fpActivities = [{ start_time: "2026-12-12T03:00:00Z", end_time: "2026-12-12T05:30:00Z", activity_date: "2026-12-12", duration_min: 150, activity_type: "in train", distance_m: 325000, start_lat: 37.5547, start_lng: 126.9707, end_lat: 35.1152, end_lng: 129.0422 }];
        if (typeof populateFootprintDateControls === "function") populateFootprintDateControls();
        switchTab("footprints");
      } else if (demoMode === "archive") {
        const demoEntry = cachedArchives[0];
        switchTab("archive");
        const ensureDemoCard = () => {
          if (!cachedArchives.some(a => a.id === 9901)) {
            cachedArchives = [demoEntry, ...cachedArchives];
          }
          if (typeof renderArchives === "function") renderArchives();
        };
        setTimeout(ensureDemoCard, 450);
        setTimeout(ensureDemoCard, 1200);
      } else {
        switchTab("footprints");
      }
      updateFootprintDotSummary();
      renderFootprintDotMap();
    }, 150);
  });
})();
