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
// PUBLIC KOREA DOT-MATRIX MAP (3-LEVEL DRILLDOWN, LV 1-10, INSPECTOR)
// =========================================================
const FP_LV10_MONO = [
  "#36363C", // 0 unvisited (brightened for clear coastline & region readability)
  "#7E7E86", // 1
  "#8D8D95", // 2
  "#9C9CA4", // 3
  "#ABABB2", // 4
  "#BABAC0", // 5
  "#C9C9CE", // 6
  "#D8D8DC", // 7
  "#E6E6EA", // 8
  "#F3F3F6", // 9
  "#FFFFFF"  // 10
];

const FP_LV10_ACCENT = [
  "#36363C", // 0
  "#5C7691", // 1
  "#6C87A3", // 2
  "#7C99B5", // 3
  "#8EAAC6", // 4
  "#A1BBD4", // 5
  "#B4CBE0", // 6
  "#C7D9EB", // 7
  "#DAE6F3", // 8
  "#ECF2F9", // 9
  "#FFFFFF"  // 10
];

let fpDrill = {
  level: "nation", // 'nation' | 'sido' | 'sigungu'
  sidoCode: "",
  sigunguCode: "",
  hoveredGroupKey: "",
  selectedDot: null,
  selectedLevel: 0
};

let fpPointPool = []; // [{ lat, lng, weight, source: 'timeline'|'archive' }]
let fpPlaceCacheMap = new Map(); // cellId/key -> [{ place_name, address_summary, rep_lat, rep_lng, source }]
let fpPublicArchives = [];
let fpNominatimInFlight = new Set();

function fpActiveDotPalette(lv, isArchive) {
  const idx = Math.min(10, Math.max(0, Math.round(Number(lv) || 0)));
  if (idx === 0) return "#36363C";
  if (fpDotAccent && isArchive && idx >= 3) return "#f5e6c8";
  return fpDotAccent ? FP_LV10_ACCENT[idx] : FP_LV10_MONO[idx];
}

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

function fpGetCurrentGrid() {
  const grid = window.KOREA_DOT_GRID;
  if (!grid) return null;
  if (fpDrill.level === "sigungu" && fpDrill.sidoCode && fpDrill.sigunguCode) {
    return grid.getLevel3Grid(fpDrill.sidoCode, fpDrill.sigunguCode);
  }
  if (fpDrill.level === "sido" && fpDrill.sidoCode) {
    return grid.getLevel2Grid(fpDrill.sidoCode);
  }
  return grid.getLevel1Grid();
}

function fpComputeGridScores(gridObj) {
  const grid = window.KOREA_DOT_GRID;
  const counts = new Map();
  const sources = new Map();
  if (!grid || !gridObj) return { counts, levels: new Map(), archiveCells: new Set(), sources };

  for (let i = 0; i < fpPointPool.length; i++) {
    const pt = fpPointPool[i];
    if (fpDrill.level === "sido" || fpDrill.level === "sigungu") {
      const reg = grid.coordToRegion(pt.lat, pt.lng);
      if (!reg || reg.sidoCode !== fpDrill.sidoCode) continue;
      if (fpDrill.level === "sigungu" && reg.sigunguCode !== fpDrill.sigunguCode) continue;
    }
    const cid = grid.snapPointToGrid(gridObj, pt.lat, pt.lng);
    if (!cid) continue;
    counts.set(cid, (counts.get(cid) || 0) + (Number(pt.weight) || 1));
    const prev = sources.get(cid);
    if (!prev) sources.set(cid, pt.source);
    else if (prev !== pt.source) sources.set(cid, "both");
  }

  const levels = new Map();
  const archiveCells = new Set();
  for (const [cid, cnt] of counts.entries()) {
    levels.set(cid, grid.hitsToLevel10(cnt));
    const src = sources.get(cid);
    if (src === "archive" || src === "both") archiveCells.add(cid);
  }
  return { counts, levels, archiveCells, sources };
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
    const cid = grid.snapToLandCell(loc.lat ?? loc.latitude, loc.lng ?? loc.longitude);
    if (cid && !seen.has(cid)) {
      seen.add(cid);
      out.push(cid);
    }
  }
  return out;
}

// =========================================================
// PROXIMITY HIGH-FREQUENCY CLUSTERING (80-150m MERGE)
// =========================================================
function fpClusterHighFreqPoints(points, radiusMeters = 120, minHighFreq = 3) {
  if (!Array.isArray(points) || points.length === 0) return [];
  const clusters = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const la = Number(p.lat), ln = Number(p.lng);
    const w = Math.max(1, Number(p.weight) || 1);
    if (!Number.isFinite(la) || !Number.isFinite(ln)) continue;

    let merged = null;
    for (let j = 0; j < clusters.length; j++) {
      const c = clusters[j];
      if (fpHaversineMeters(c.lat, c.lng, la, ln) <= radiusMeters) {
        merged = c;
        break;
      }
    }
    if (merged) {
      const nextW = merged.weight + w;
      merged.lat = (merged.lat * merged.weight + la * w) / nextW;
      merged.lng = (merged.lng * merged.weight + ln * w) / nextW;
      merged.weight = nextW;
      if (p.source && p.source !== merged.source) merged.source = "both";
    } else {
      clusters.push({ lat: la, lng: ln, weight: w, source: p.source || "timeline" });
    }
  }

  // Second pass: merge adjacent high-frequency clusters whose weighted centroids drifted within radiusMeters
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < clusters.length; i++) {
      if (clusters[i].weight < minHighFreq) continue;
      for (let j = i + 1; j < clusters.length; j++) {
        if (clusters[j].weight < minHighFreq) continue;
        if (fpHaversineMeters(clusters[i].lat, clusters[i].lng, clusters[j].lat, clusters[j].lng) <= radiusMeters) {
          const nw = clusters[i].weight + clusters[j].weight;
          clusters[i].lat = (clusters[i].lat * clusters[i].weight + clusters[j].lat * clusters[j].weight) / nw;
          clusters[i].lng = (clusters[i].lng * clusters[i].weight + clusters[j].lng * clusters[j].weight) / nw;
          clusters[i].weight = nw;
          if (clusters[j].source !== clusters[i].source) clusters[i].source = "both";
          clusters.splice(j, 1);
          changed = true;
          break;
        }
      }
      if (changed) break;
    }
  }
  return clusters;
}

function fpBuildPointPool(dotRows, archives, visits, activities) {
  const grid = window.KOREA_DOT_GRID;
  const pool = [];
  if (!grid) return pool;

  const hasRawAdmin = (visits && visits.length > 0) || (activities && activities.length > 0);
  if (hasRawAdmin) {
    (visits || []).forEach(v => {
      if (Number.isFinite(Number(v.lat)) && Number.isFinite(Number(v.lng))) {
        pool.push({ lat: Number(v.lat), lng: Number(v.lng), weight: 1, source: "timeline" });
      }
    });
    (activities || []).forEach(a => {
      if (Number.isFinite(Number(a.start_lat)) && Number.isFinite(Number(a.start_lng))) {
        pool.push({ lat: Number(a.start_lat), lng: Number(a.start_lng), weight: 1, source: "timeline" });
      }
      if (Number.isFinite(Number(a.end_lat)) && Number.isFinite(Number(a.end_lng))) {
        pool.push({ lat: Number(a.end_lat), lng: Number(a.end_lng), weight: 1, source: "timeline" });
      }
    });
  } else if (Array.isArray(dotRows)) {
    dotRows.forEach(row => {
      if (!row || !row.cell_id) return;
      const coord = grid.cellIdToCoord(row.cell_id);
      if (!coord) return;
      const lv = Math.min(10, Math.max(1, Number(row.visit_level) || 1));
      const weight = (Number(row.visit_count) > 0)
        ? Number(row.visit_count)
        : (lv >= 10 ? 110 : lv >= 9 ? 75 : lv >= 8 ? 45 : lv >= 7 ? 26 : lv >= 6 ? 15 : lv >= 5 ? 9 : lv >= 4 ? 6 : lv >= 3 ? 3 : lv === 2 ? 2 : 1);
      const src = row.source_flags === "archive" ? "archive" : "timeline";
      pool.push({ lat: coord.lat, lng: coord.lng, weight, source: src });
    });
  }

  (archives || []).forEach(item => {
    const locs = (typeof getArchiveLocations === "function")
      ? getArchiveLocations(item)
      : (() => {
          const list = [];
          if (Array.isArray(item.locations)) list.push(...item.locations);
          if (item.lat !== null && item.lat !== undefined && item.lng !== null && item.lng !== undefined) {
            list.push({ lat: item.lat, lng: item.lng });
          }
          return list;
        })();
    locs.forEach(l => {
      const la = Number(l.lat ?? l.latitude);
      const ln = Number(l.lng ?? l.longitude);
      if (Number.isFinite(la) && Number.isFinite(ln)) {
        pool.push({ lat: la, lng: ln, weight: 2, source: "archive" });
      }
    });
  });

  // Apply 120m proximity high-frequency clustering before returning unified pool
  return fpClusterHighFreqPoints(pool, 120, 3);
}

function mergeAdminTimelineIntoDotState(visits, activities, archives) {
  fpPointPool = fpBuildPointPool([], archives || fpPublicArchives, visits, activities);
  const l1 = window.KOREA_DOT_GRID ? window.KOREA_DOT_GRID.getLevel1Grid() : null;
  if (l1) {
    const agg = fpComputeGridScores(l1);
    fpDotState.cellLevels = agg.levels;
    fpDotState.archiveCells = agg.archiveCells;
    fpDotState.timelineCount = agg.levels.size;
    fpDotState.archiveCount = agg.archiveCells.size;
  }
  updateFootprintDotSummary();
}

async function syncPublicFootprintDotsFromAdmin(visits, activities, archives) {
  if (!fpIsAdminSession() || !window.KOREA_DOT_GRID) return "";
  mergeAdminTimelineIntoDotState(visits, activities, archives);

  const grid = window.KOREA_DOT_GRID;
  if (grid.ensureSidoGeometry) {
    await grid.ensureSidoGeometry();
  }
  const nowIso = new Date().toISOString();
  const rows = [];
  const pushGrid = (gran, gObj, sc, sgc) => {
    const { counts, levels, sources } = fpComputeGridScores(gObj);
    for (const [cid, lv] of levels.entries()) {
      rows.push({
        cell_id: cid,
        granularity: gran,
        sido_code: sc || (gObj.dotMap.get(cid) && gObj.dotMap.get(cid).sidoCode) || null,
        sigungu_code: sgc || (gObj.dotMap.get(cid) && gObj.dotMap.get(cid).sigunguCode) || null,
        visit_count: counts.get(cid) || 1,
        visit_level: Math.min(3, lv), // compatible with v1 1..3 check; client computes full 1..10 from visit_count
        source_flags: sources.get(cid) || "timeline",
        updated_at: nowIso
      });
    }
  };

  // Nation level always synced; only visited Sido synced for compact payload
  const l1 = grid.getLevel1Grid();
  pushGrid("nation", l1, null, null);
  const visitedSidos = new Set();
  for (const cid of fpDotState.cellLevels.keys()) {
    const d = l1.dotMap.get(cid);
    if (d && d.sidoCode) visitedSidos.add(d.sidoCode);
  }
  for (const sc of visitedSidos) {
    pushGrid("sido", grid.getLevel2Grid(sc), sc, null);
  }

  if (rows.length === 0) return "";
  try {
    for (let i = 0; i < rows.length; i += 400) {
      const batch = rows.slice(i, i + 400);
      const { error } = await sb.from("public_footprint_dots").upsert(batch, { onConflict: "cell_id" });
      if (error) {
        if (/granularity|visit_level|does not exist|schema cache|404/i.test(String(error.message || ""))) {
          return "(3단계 스키마 미적용 — sql/footprint_archive_migration.sql 검토 후 실행)";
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
    populateFootprintRegionSelectors();
    renderFootprintBreadcrumb();
    renderFootprintDotMap();
    return;
  }

  let dotRows = [];
  let tableMissing = false;

  try {
    let dotRes = await sb
      .from("public_footprint_dots")
      .select("cell_id,visit_level,visit_count,source_flags")
      .limit(10000);
    if (dotRes.error && /visit_count|column|schema cache/i.test(String(dotRes.error.message || ""))) {
      dotRes = await sb.from("public_footprint_dots").select("cell_id,visit_level,source_flags").limit(10000);
    }
    if (dotRes.error) {
      if (/does not exist|schema cache|404|PGRST/i.test(String(dotRes.error.message || "") + String(dotRes.error.code || ""))) {
        tableMissing = true;
      }
    } else if (Array.isArray(dotRes.data)) {
      dotRows = dotRes.data;
    }
  } catch (_) {
    tableMissing = true;
  }

  let archives = [];
  try {
    let arcRes = await sb.from("archives").select("id,title,description,record_date,category,location_name,image_url,image_urls,lat,lng,locations").limit(500);
    if (arcRes.error && /locations|column|schema cache/i.test(String(arcRes.error.message || ""))) {
      arcRes = await sb.from("archives").select("id,title,description,record_date,category,location_name,image_url,image_urls,lat,lng").limit(500);
    }
    if (!arcRes.error && Array.isArray(arcRes.data)) {
      archives = arcRes.data;
    }
  } catch (_) {}

  // Load cached reverse-geocoded place names & features (if table exists)
  try {
    let cacheRes = await sb
      .from("footprint_place_cache")
      .select("cell_id,place_name,place_features,address_summary,visit_count,visit_level,rep_lat,rep_lng,source")
      .limit(5000);
    if (cacheRes.error && /place_features|visit_count|column/i.test(String(cacheRes.error.message || ""))) {
      cacheRes = await sb.from("footprint_place_cache").select("cell_id,place_name,address_summary,rep_lat,rep_lng,source").limit(5000);
    }
    if (!cacheRes.error && Array.isArray(cacheRes.data)) {
      fpPlaceCacheMap = new Map();
      cacheRes.data.forEach(row => {
        if (!row || !row.cell_id) return;
        const list = fpPlaceCacheMap.get(row.cell_id) || [];
        list.push(row);
        fpPlaceCacheMap.set(row.cell_id, list);
      });
    }
  } catch (_) {}

  fpPublicArchives = archives;
  fpPointPool = fpBuildPointPool(dotRows, archives, fpIsAdminSession() ? fpVisits : [], fpIsAdminSession() ? fpActivities : []);

  const l1 = grid.getLevel1Grid();
  const agg = fpComputeGridScores(l1);
  fpDotState.cellLevels = agg.levels;
  fpDotState.archiveCells = agg.archiveCells;
  fpDotState.timelineCount = agg.levels.size;
  fpDotState.archiveCount = agg.archiveCells.size;
  fpDotState.loadedPublic = true;
  fpDotState.publicTableMissing = tableMissing;

  populateFootprintRegionSelectors();
  renderFootprintBreadcrumb();
  updateFootprintDotSummary();
  renderFootprintDotMap();

  // Prefetch real KOSTAT 2018 Sigungu boundaries in the background for crisp Level 2 drill-down
  if (grid.ensureSidoGeometry) {
    grid.ensureSidoGeometry().then((loaded) => {
      if (loaded && fpDrill.level === "sido") {
        updateFootprintDotSummary();
        renderFootprintDotMap();
      }
    });
  }
}

// =========================================================
// TOP CONTROL BAR: LEVEL BUTTONS, BREADCRUMB & SELECTORS
// =========================================================
function populateFootprintRegionSelectors() {
  const grid = window.KOREA_DOT_GRID;
  const sidoSel = document.getElementById("fp-select-sido");
  const sgSel = document.getElementById("fp-select-sigungu");
  if (!grid || !sidoSel) return;

  sidoSel.innerHTML = `<option value="">시/도 전체 (전국)</option>` +
    grid.sidos.map(s => `<option value="${s.code}">${s.name}</option>`).join("");
  sidoSel.value = fpDrill.sidoCode || "";

  if (sgSel) {
    if (!fpDrill.sidoCode) {
      sgSel.innerHTML = `<option value="">시/군/구 선택</option>`;
      sgSel.disabled = true;
    } else {
      const list = grid.sigungus[fpDrill.sidoCode] || [];
      sgSel.innerHTML = `<option value="">시/군/구 전체</option>` +
        list.map(([code, name]) => `<option value="${code}">${name}</option>`).join("");
      sgSel.value = fpDrill.sigunguCode || "";
      sgSel.disabled = false;
    }
  }

  const bNat = document.getElementById("btn-fp-lvl-nation");
  const bSido = document.getElementById("btn-fp-lvl-sido");
  const bSg = document.getElementById("btn-fp-lvl-sigungu");
  const bUp = document.getElementById("btn-fp-up");
  if (bNat) bNat.classList.toggle("active", fpDrill.level === "nation");
  if (bSido) bSido.classList.toggle("active", fpDrill.level === "sido");
  if (bSg) bSg.classList.toggle("active", fpDrill.level === "sigungu");
  if (bUp) bUp.disabled = fpDrill.level === "nation";
}

function renderFootprintBreadcrumb() {
  const el = document.getElementById("fp-dot-breadcrumb");
  const grid = window.KOREA_DOT_GRID;
  if (!el || !grid) return;

  const parts = [];
  parts.push(`<button type="button" class="fp-breadcrumb-btn ${fpDrill.level === "nation" ? "active" : ""}" onclick="resetFootprintDrill()">KOREA</button>`);
  if (fpDrill.sidoCode) {
    const s = grid.sidoMap.get(fpDrill.sidoCode);
    const sName = s ? s.name : fpDrill.sidoCode;
    parts.push(`<span aria-hidden="true">&gt;</span>`);
    parts.push(`<button type="button" class="fp-breadcrumb-btn ${fpDrill.level === "sido" ? "active" : ""}" onclick="onFootprintSidoSelect('${fpDrill.sidoCode}')">${escapeHtml(sName)}</button>`);
  }
  if (fpDrill.level === "sigungu" && fpDrill.sigunguCode) {
    const sg = grid.sigunguMap.get(fpDrill.sigunguCode);
    const sgName = sg ? sg.name : fpDrill.sigunguCode;
    parts.push(`<span aria-hidden="true">&gt;</span>`);
    parts.push(`<button type="button" class="fp-breadcrumb-btn active" onclick="onFootprintSigunguSelect('${fpDrill.sigunguCode}')">${escapeHtml(sgName)}</button>`);
  }
  el.innerHTML = parts.join(" ");
}

function setFootprintDrillLevel(level) {
  const grid = window.KOREA_DOT_GRID;
  if (!grid) return;
  if (level === "nation") {
    resetFootprintDrill();
    return;
  }
  if (level === "sido") {
    const sc = fpDrill.sidoCode || "46"; // Default to Jeonnam if none chosen yet
    onFootprintSidoSelect(sc);
    return;
  }
  if (level === "sigungu") {
    const sc = fpDrill.sidoCode || "46";
    const list = grid.sigungus[sc] || [];
    const sgc = fpDrill.sigunguCode || (list[0] && list[0][0]) || "";
    fpDrill.sidoCode = sc;
    onFootprintSigunguSelect(sgc);
  }
}

async function onFootprintSidoSelect(sidoCode) {
  const grid = window.KOREA_DOT_GRID;
  if (!sidoCode) {
    resetFootprintDrill();
    return;
  }
  fpDrill.level = "sido";
  fpDrill.sidoCode = sidoCode;
  fpDrill.sigunguCode = "";
  fpDrill.hoveredGroupKey = "";
  resetFootprintDotMap();
  populateFootprintRegionSelectors();
  renderFootprintBreadcrumb();
  updateFootprintDotSummary();
  renderFootprintDotMap();

  if (grid && grid.ensureSidoGeometry && !grid.isSidoGeometryLoaded()) {
    await grid.ensureSidoGeometry();
    if (fpDrill.level === "sido" && fpDrill.sidoCode === sidoCode) {
      updateFootprintDotSummary();
      renderFootprintDotMap();
    }
  }
}

async function onFootprintSigunguSelect(sigunguCode) {
  const grid = window.KOREA_DOT_GRID;
  if (!sigunguCode) {
    if (fpDrill.sidoCode) {
      onFootprintSidoSelect(fpDrill.sidoCode);
    } else {
      resetFootprintDrill();
    }
    return;
  }
  const sgInfo = grid && grid.sigunguMap ? grid.sigunguMap.get(sigunguCode) : null;
  const sc = (sgInfo && sgInfo.sidoCode) || fpDrill.sidoCode;
  fpDrill.level = "sigungu";
  fpDrill.sidoCode = sc;
  fpDrill.sigunguCode = sigunguCode;
  fpDrill.hoveredGroupKey = "";
  resetFootprintDotMap();
  populateFootprintRegionSelectors();
  renderFootprintBreadcrumb();
  updateFootprintDotSummary();
  renderFootprintDotMap();

  if (grid) {
    const needSido = grid.ensureSidoGeometry && !grid.isSidoGeometryLoaded();
    const needEmd = grid.ensureEmdGeometry && sc && !grid.isEmdGeometryLoaded(sc);
    if (needSido || needEmd) {
      await Promise.all([
        needSido ? grid.ensureSidoGeometry() : Promise.resolve(),
        needEmd ? grid.ensureEmdGeometry(sc) : Promise.resolve()
      ]);
      if (fpDrill.level === "sigungu" && fpDrill.sigunguCode === sigunguCode) {
        updateFootprintDotSummary();
        renderFootprintDotMap();
      }
    }
  }
}

function stepFootprintDrillUp() {
  if (fpDrill.level === "sigungu") {
    onFootprintSidoSelect(fpDrill.sidoCode);
  } else {
    resetFootprintDrill();
  }
}

function resetFootprintDrill() {
  fpDrill.level = "nation";
  fpDrill.sidoCode = "";
  fpDrill.sigunguCode = "";
  fpDrill.hoveredGroupKey = "";
  fpDotState.highlightCells.clear();
  const banner = document.getElementById("fp-dot-highlight-banner");
  if (banner) banner.style.display = "none";
  resetFootprintDotMap();
  populateFootprintRegionSelectors();
  renderFootprintBreadcrumb();
  updateFootprintDotSummary();
  renderFootprintDotMap();
}

function updateFootprintDotSummary() {
  const gridObj = fpGetCurrentGrid();
  const sumEl = document.getElementById("fp-dot-summary");
  const brkEl = document.getElementById("fp-dot-breakdown");
  if (!gridObj || !sumEl) return;

  const { levels, archiveCells } = fpComputeGridScores(gridObj);
  fpDotState.cellLevels = levels;
  fpDotState.archiveCells = archiveCells;
  fpDotState.timelineCount = levels.size;
  fpDotState.archiveCount = archiveCells.size;

  const total = gridObj.dots.length;
  const explored = levels.size;
  const pct = total > 0 ? ((explored / total) * 100).toFixed(1) : "0.0";
  sumEl.innerText = `EXPLORED : ${explored.toLocaleString("ko-KR")} / ${total.toLocaleString("ko-KR")} DOTS (${pct}%)`;

  if (brkEl) {
    const levelLabel = fpDrill.level === "nation"
      ? "LEVEL 1 · NATION (17 시/도)"
      : fpDrill.level === "sido"
        ? `LEVEL 2 · ${((window.KOREA_DOT_GRID.sidoMap.get(fpDrill.sidoCode) || {}).name || "")}`
        : `LEVEL 3 · ${((window.KOREA_DOT_GRID.sigunguMap.get(fpDrill.sigunguCode) || {}).name || "")}`;
    const parts = [levelLabel];
    if (archiveCells.size > 0) parts.push(`ARCHIVE ${archiveCells.size} DOTS`);
    if (fpDotState.publicTableMissing && !fpDotDemoMode) parts.push("SQL 마이그레이션 대기");
    brkEl.innerText = parts.join(" · ");
  }
}

// =========================================================
// CANVAS RENDERER (BORDERS, HOVER GROUP, 10-STEP GLOW)
// =========================================================
function computeDotBaseFit(canvasW, canvasH, gridObj) {
  const g = gridObj || fpGetCurrentGrid();
  if (!g) return { baseScale: 1, baseOx: 0, baseOy: 0 };
  const padX = Math.max(22, canvasW * 0.08);
  const padY = Math.max(22, canvasH * 0.08);
  const scaleX = (canvasW - padX * 2) / Math.max(1, g.numCols);
  const scaleY = (canvasH - padY * 2) / Math.max(1, g.numRows);
  const baseScale = Math.max(1.5, Math.min(scaleX, scaleY));
  const mapW = g.numCols * baseScale;
  const mapH = g.numRows * baseScale;
  return {
    baseScale,
    baseOx: (canvasW - mapW) / 2,
    baseOy: (canvasH - mapH) / 2
  };
}

function renderFootprintDotMap() {
  const canvas = document.getElementById("fp-dot-canvas");
  const stage = document.getElementById("fp-dot-stage");
  const gridObj = fpGetCurrentGrid();
  if (!canvas || !stage || !gridObj) return;

  const rect = stage.getBoundingClientRect();
  const w = Math.max(280, Math.round(rect.width || stage.clientWidth || 680));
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

  const fit = computeDotBaseFit(w, h, gridObj);
  fpDotTransform.baseScale = fit.baseScale;
  fpDotTransform.baseOx = fit.baseOx;
  fpDotTransform.baseOy = fit.baseOy;

  const effScale = fit.baseScale * fpDotTransform.scale;
  const cx = w / 2, cy = h / 2;
  const toScreen = (r, c) => {
    const bx = fit.baseOx + c * fit.baseScale;
    const by = fit.baseOy + (gridObj.numRows - 1 - r) * fit.baseScale;
    return [
      cx + (bx - cx) * fpDotTransform.scale + fpDotTransform.tx,
      cy + (by - cy) * fpDotTransform.scale + fpDotTransform.ty
    ];
  };

  // Hairline administrative boundary lines between regions (rebalanced for brighter dots)
  if (Array.isArray(gridObj.borders) && gridObj.borders.length > 0) {
    ctx.strokeStyle = fpDrill.level === "nation" ? "#26262C" : (fpDrill.level === "sido" ? "#2E2E36" : "#2A2A32");
    ctx.lineWidth = fpDrill.level === "nation" ? 0.95 : 1.1;
    ctx.beginPath();
    for (let i = 0; i < gridObj.borders.length; i++) {
      const [r1, c1, r2, c2] = gridObj.borders[i];
      const [x1, y1] = toScreen(r1, c1);
      const [x2, y2] = toScreen(r2, c2);
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
    }
    ctx.stroke();
  }

  const { levels, archiveCells } = fpComputeGridScores(gridObj);
  fpDotState.cellLevels = levels;
  fpDotState.archiveCells = archiveCells;

  const baseR = fpDrill.level === "nation"
    ? Math.max(1.6, Math.min(4.8, effScale * 0.28))
    : Math.max(2.1, Math.min(5.6, effScale * 0.29));
  const hoveredKey = fpDrill.hoveredGroupKey;
  const selectedId = fpDrill.selectedDot ? fpDrill.selectedDot.id : "";
  const pulsePhase = fpDotState.highlightCells.size > 0
    ? ((performance.now() - fpDotPulseStart) % 1800) / 1800
    : 0;

  // Pass 1: Unvisited dots (brightened #36363C base, subtle hover lift to #585862)
  for (let i = 0; i < gridObj.dots.length; i++) {
    const dot = gridObj.dots[i];
    if (levels.has(dot.id)) continue;
    const [sx, sy] = toScreen(dot.r, dot.c);
    if (sx < -8 || sx > w + 8 || sy < -8 || sy > h + 8) continue;
    const isHoverGroup = hoveredKey && dot.groupKey === hoveredKey;
    ctx.fillStyle = isHoverGroup ? "#585862" : "#36363C";
    ctx.beginPath();
    ctx.arc(sx, sy, isHoverGroup ? baseR * 1.14 : baseR, 0, Math.PI * 2);
    ctx.fill();
  }

  // Pass 2: Visited dots (Lv.1 ~ Lv.10 luminance + soft glow on Lv.6-10)
  for (let i = 0; i < gridObj.dots.length; i++) {
    const dot = gridObj.dots[i];
    const lv = levels.get(dot.id) || 0;
    if (lv <= 0) continue;
    const [sx, sy] = toScreen(dot.r, dot.c);
    if (sx < -14 || sx > w + 14 || sy < -14 || sy > h + 14) continue;
    const isArch = archiveCells.has(dot.id);
    const isHi = fpDotState.highlightCells.has(dot.id);
    const isHoverGroup = hoveredKey && dot.groupKey === hoveredKey;
    const r = baseR * (1.06 + (lv / 10) * 0.24 + (isHoverGroup ? 0.14 : 0));

    ctx.save();
    if (lv >= 6 || isHi) {
      const glowAlpha = (lv === 10 || isHi) ? "0.88" : (lv === 9 ? "0.70" : (lv === 8 ? "0.50" : "0.28"));
      const glowBlur = (lv === 10 || isHi) ? 14 : (lv === 9 ? 10 : (lv === 8 ? 7 : 4));
      ctx.shadowColor = "rgba(255, 255, 255, " + glowAlpha + ")";
      ctx.shadowBlur = glowBlur;
    }
    ctx.fillStyle = fpActiveDotPalette(lv, isArch);
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (isArch) {
      ctx.strokeStyle = fpDotAccent ? "rgba(245,230,200,0.75)" : "rgba(255,255,255,0.65)";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(sx, sy, r + 2.6, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (isHi) {
      const ringR = r * 1.9 + pulsePhase * 16;
      ctx.strokeStyle = `rgba(255,255,255,${((1 - pulsePhase) * 0.85).toFixed(3)})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(sx, sy, ringR, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Pass 3: Selected Inspector dot target ring
  if (selectedId && gridObj.dotMap.has(selectedId)) {
    const sd = gridObj.dotMap.get(selectedId);
    const [sx, sy] = toScreen(sd.r, sd.c);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(sx, sy, baseR + 5.5, 0, Math.PI * 2);
    ctx.stroke();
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
  fpDotTransform.scale = Math.max(0.85, Math.min(6.0, fpDotTransform.scale * factor));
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

function fpHitTestDot(mx, my) {
  const canvas = document.getElementById("fp-dot-canvas");
  const gridObj = fpGetCurrentGrid();
  if (!canvas || !gridObj) return null;
  const rect = canvas.getBoundingClientRect();
  const cx = rect.width / 2, cy = rect.height / 2;
  const bx = (mx - cx - fpDotTransform.tx) / fpDotTransform.scale + cx;
  const by = (my - cy - fpDotTransform.ty) / fpDotTransform.scale + cy;
  const c0 = Math.round((bx - fpDotTransform.baseOx) / fpDotTransform.baseScale);
  const r0 = gridObj.numRows - 1 - Math.round((by - fpDotTransform.baseOy) / fpDotTransform.baseScale);
  const direct = gridObj.rcMap.get(r0 + "," + c0);
  if (direct) return direct;
  // Tiny tolerance for thin islands/peninsulas
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const cand = gridObj.rcMap.get((r0 + dr) + "," + (c0 + dc));
      if (!cand) continue;
      const sx = cx + (fpDotTransform.baseOx + cand.c * fpDotTransform.baseScale - cx) * fpDotTransform.scale + fpDotTransform.tx;
      const sy = cy + (fpDotTransform.baseOy + (gridObj.numRows - 1 - cand.r) * fpDotTransform.baseScale - cy) * fpDotTransform.scale + fpDotTransform.ty;
      if (Math.hypot(mx - sx, my - sy) <= Math.max(8, fpDotTransform.baseScale * fpDotTransform.scale * 0.6)) {
        return cand;
      }
    }
  }
  return null;
}

function initFootprintDotCanvasEvents() {
  if (fpDotCanvasEventsBound) return;
  const canvas = document.getElementById("fp-dot-canvas");
  const tooltip = document.getElementById("fp-dot-tooltip");
  if (!canvas || !window.KOREA_DOT_GRID) return;
  fpDotCanvasEventsBound = true;

  let movedDist = 0;

  canvas.addEventListener("pointerdown", e => {
    fpDotTransform.dragging = true;
    fpDotTransform.dragStartX = e.clientX;
    fpDotTransform.dragStartY = e.clientY;
    fpDotTransform.originTx = fpDotTransform.tx;
    fpDotTransform.originTy = fpDotTransform.ty;
    movedDist = 0;
    canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener("pointermove", e => {
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    if (fpDotTransform.dragging) {
      const dx = e.clientX - fpDotTransform.dragStartX;
      const dy = e.clientY - fpDotTransform.dragStartY;
      movedDist = Math.max(movedDist, Math.hypot(dx, dy));
      if (movedDist > 4) {
        fpDotTransform.tx = fpDotTransform.originTx + dx;
        fpDotTransform.ty = fpDotTransform.originTy + dy;
        if (tooltip) tooltip.style.display = "none";
        renderFootprintDotMap();
        return;
      }
    }

    const hit = fpHitTestDot(mx, my);
    const nextGroup = hit ? hit.groupKey : "";
    if (nextGroup !== fpDrill.hoveredGroupKey) {
      fpDrill.hoveredGroupKey = nextGroup;
      renderFootprintDotMap();
    }

    if (!tooltip) return;
    if (!hit) {
      tooltip.style.display = "none";
      canvas.style.cursor = "grab";
      return;
    }
    canvas.style.cursor = "pointer";
    const lv = fpDotState.cellLevels.get(hit.id) || 0;
    const isArch = fpDotState.archiveCells.has(hit.id);
    const statusText = lv > 0 ? `LV.${lv} / 10${isArch ? " · ARCHIVE" : ""}` : "미방문";
    const actionHint = fpDrill.level === "nation" ? "클릭 → 시/도 확대" : (fpDrill.level === "sido" ? "클릭 → 시/군/구 확대" : "클릭 → 상세 정보");
    tooltip.innerHTML = `<strong>${escapeHtml(hit.groupLabel)}</strong><br/>${statusText} · <span style="color:#8b8b94;">${actionHint}</span>`;
    tooltip.style.display = "block";
    tooltip.style.left = `${Math.min(rect.width - 180, Math.max(8, mx + 14))}px`;
    tooltip.style.top = `${Math.min(rect.height - 54, Math.max(8, my + 12))}px`;
  });

  const endPointer = e => {
    const wasClick = fpDotTransform.dragging && movedDist < 6;
    fpDotTransform.dragging = false;
    if (!wasClick) return;

    const rect = canvas.getBoundingClientRect();
    const hit = fpHitTestDot(e.clientX - rect.left, e.clientY - rect.top);
    if (!hit) return;

    const lv = fpDotState.cellLevels.get(hit.id) || 0;
    if (lv > 0) {
      openFootprintInspector(hit, lv);
    }
    if (fpDrill.level === "nation") {
      onFootprintSidoSelect(hit.sidoCode);
    } else if (fpDrill.level === "sido") {
      onFootprintSigunguSelect(hit.sigunguCode);
    } else {
      openFootprintInspector(hit, lv);
    }
  };
  canvas.addEventListener("pointerup", endPointer);
  canvas.addEventListener("pointercancel", () => { fpDotTransform.dragging = false; });
  canvas.addEventListener("pointerleave", () => {
    fpDotTransform.dragging = false;
    fpDrill.hoveredGroupKey = "";
    if (tooltip) tooltip.style.display = "none";
    renderFootprintDotMap();
  });

  canvas.addEventListener("wheel", e => {
    e.preventDefault();
    zoomFootprintDotMap(e.deltaY < 0 ? 1.18 : 0.85);
  }, { passive: false });

  window.addEventListener("resize", () => {
    if (fpViewMode === "dot") {
      const sec = document.getElementById("sec-footprints");
      if (sec && sec.classList.contains("active")) renderFootprintDotMap();
    }
  });
}

// =========================================================
// RIGHT INSPECTOR PANEL (PLACES, REVERSE GEOCODE, LINKED ARCHIVES)
// =========================================================
function clearFootprintInspector() {
  fpDrill.selectedDot = null;
  fpDrill.selectedLevel = 0;
  const emptyEl = document.getElementById("fp-insp-empty");
  const contEl = document.getElementById("fp-insp-content");
  const clearBtn = document.getElementById("btn-fp-insp-clear");
  if (emptyEl) emptyEl.style.display = "flex";
  if (contEl) contEl.style.display = "none";
  if (clearBtn) clearBtn.style.display = "none";
  renderFootprintDotMap();
}

function fpFindLinkedArchives(dot) {
  const byId = new Map();
  (fpPublicArchives || []).forEach(a => { if (a && a.id != null) byId.set(Number(a.id), a); });
  (cachedArchives || []).forEach(a => { if (a && a.id != null && !byId.has(Number(a.id))) byId.set(Number(a.id), a); });
  const all = [...byId.values()];
  const grid = window.KOREA_DOT_GRID;
  if (!grid || all.length === 0) return [];
  const radiusKm = fpDrill.level === "nation" ? 28 : (fpDrill.level === "sido" ? 18 : 8);

  return all.filter(item => {
    const locs = (typeof getArchiveLocations === "function")
      ? getArchiveLocations(item)
      : (item.lat != null && item.lng != null ? [{ lat: item.lat, lng: item.lng }] : []);
    return locs.some(l => {
      const la = Number(l.lat ?? l.latitude);
      const ln = Number(l.lng ?? l.longitude);
      if (!Number.isFinite(la) || !Number.isFinite(ln)) return false;
      const distKm = fpHaversineMeters(dot.lat, dot.lng, la, ln) / 1000;
      if (distKm <= radiusKm) return true;
      const reg = grid.coordToRegion(la, ln);
      if (!reg) return false;
      if (fpDrill.level === "nation") return reg.sidoCode === dot.sidoCode;
      return reg.sigunguCode === dot.sigunguCode;
    });
  });
}

function renderInspectorPlacesHtml(places, dot) {
  if (!places || places.length === 0) {
    const gmapUrl = `https://www.google.com/maps/search/?api=1&query=${dot.lat.toFixed(5)},${dot.lng.toFixed(5)}`;
    const fallbackTitle = dot.subzoneName
      ? `${dot.sigunguName} ${dot.subzoneName} 일대`
      : (dot.sigunguName ? `${dot.sidoShort} ${dot.sigunguName} 일대` : dot.sidoName);
    return `
      <div class="fp-insp-place-item">
        <div class="fp-insp-place-top">
          <div class="fp-insp-place-name">${escapeHtml(fallbackTitle)}</div>
          <a class="fp-insp-gmap-btn" href="${gmapUrl}" target="_blank" rel="noopener noreferrer">GOOGLE MAPS ↗</a>
        </div>
        <div class="fp-insp-place-addr">캐시된 상세 장소명 없음 · 행정구역 기준 대표 위치</div>
      </div>
    `;
  }
  return places.map(p => {
    const la = Number(p.rep_lat ?? dot.lat);
    const ln = Number(p.rep_lng ?? dot.lng);
    const gmapUrl = `https://www.google.com/maps/search/?api=1&query=${la.toFixed(5)},${ln.toFixed(5)}`;
    const featHtml = p.place_features ? `<span class="fp-insp-feat-chip">${escapeHtml(p.place_features)}</span>` : "";
    const cntHtml = Number(p.visit_count) > 0 ? `<span class="fp-insp-cnt-chip">방문 ${Number(p.visit_count).toLocaleString("ko-KR")}회</span>` : "";
    return `
      <div class="fp-insp-place-item">
        <div class="fp-insp-place-top">
          <div class="fp-insp-place-name">${escapeHtml(p.place_name || "방문 지점")}</div>
          <a class="fp-insp-gmap-btn" href="${gmapUrl}" target="_blank" rel="noopener noreferrer">GOOGLE MAPS ↗</a>
        </div>
        ${(featHtml || cntHtml) ? `<div class="fp-insp-place-meta">${cntHtml}${featHtml}</div>` : ""}
        ${p.address_summary ? `<div class="fp-insp-place-addr">${escapeHtml(p.address_summary)}</div>` : ""}
      </div>
    `;
  }).join("");
}

function renderInspectorArchivesHtml(items) {
  if (!items || items.length === 0) {
    return `<div class="fp-insp-place-addr" style="padding:4px 0;">이 지역과 연결된 ARCHIVE 게시물이 아직 없습니다.</div>`;
  }
  return items.map(item => {
    const thumb = (typeof getArchiveImages === "function" ? getArchiveImages(item)[0] : item.image_url) || "";
    const dateStr = typeof getArchiveRecordDate === "function" ? getArchiveRecordDate(item) : (item.record_date || "");
    const desc = String(item.description || "").replace(/\s+/g, " ").trim();
    return `
      <button type="button" class="fp-insp-archive-card" onclick="openArchiveFromFootprintInspector(${Number(item.id)})">
        <img class="fp-insp-archive-thumb" src="${escapeHtml(thumb)}" alt="${escapeHtml(item.title || "")}" loading="lazy" />
        <div class="fp-insp-archive-body">
          <span class="fp-insp-archive-date">${escapeHtml(dateStr)}${item.location_name ? ` · ${escapeHtml(item.location_name)}` : ""}</span>
          <span class="fp-insp-archive-title">${escapeHtml(item.title || "ARCHIVE")}</span>
          <span class="fp-insp-archive-desc">${escapeHtml(desc || "기록 열기 →")}</span>
        </div>
      </button>
    `;
  }).join("");
}

function openArchiveFromFootprintInspector(id) {
  const inMain = cachedArchives.some(a => a.id === id);
  if (!inMain) {
    const found = fpPublicArchives.find(a => a.id === id);
    if (found) cachedArchives = [found, ...cachedArchives];
  }
  if (typeof openArchiveLightbox === "function") {
    openArchiveLightbox(id);
  }
}

async function fetchNominatimPlaceFallback(dot) {
  if (fpNominatimInFlight.has(dot.id) || fpDotDemoMode) return null;
  fpNominatimInFlight.add(dot.id);
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${dot.lat.toFixed(4)}&lon=${dot.lng.toFixed(4)}&accept-language=ko&zoom=14`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3500);
    const res = await fetch(url, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    if (!data || !data.address) return null;
    const addr = data.address;
    const pName = addr.neighbourhood || addr.suburb || addr.town || addr.village || addr.city_district || data.name || "";
    const summary = [addr.province || addr.city, addr.county || addr.borough || addr.district, addr.town || addr.suburb || addr.village || addr.road]
      .filter(Boolean).join(" ");
    if (!pName && !summary) return null;
    return [{
      place_name: pName || summary,
      address_summary: summary || data.display_name || "",
      rep_lat: dot.lat,
      rep_lng: dot.lng,
      source: "nominatim"
    }];
  } catch (_) {
    return null;
  } finally {
    fpNominatimInFlight.delete(dot.id);
  }
}

function openFootprintInspector(dot, level) {
  if (!dot) return;
  const lv = Math.min(10, Math.max(0, Number(level) || 0));
  fpDrill.selectedDot = dot;
  fpDrill.selectedLevel = lv;

  const emptyEl = document.getElementById("fp-insp-empty");
  const contEl = document.getElementById("fp-insp-content");
  const clearBtn = document.getElementById("btn-fp-insp-clear");
  if (emptyEl) emptyEl.style.display = "none";
  if (contEl) contEl.style.display = "flex";
  if (clearBtn) clearBtn.style.display = "inline-block";

  const pathEl = document.getElementById("fp-insp-path");
  const titleEl = document.getElementById("fp-insp-title");
  const lvBadge = document.getElementById("fp-insp-lv-badge");
  const lvBar = document.getElementById("fp-insp-lv-bar");
  const coordEl = document.getElementById("fp-insp-coord");
  const placesEl = document.getElementById("fp-insp-places");
  const archEl = document.getElementById("fp-insp-archives");

  const pathParts = [dot.sidoName];
  if (dot.sigunguName) pathParts.push(dot.sigunguName);
  if (dot.subzoneName) pathParts.push(dot.subzoneName);
  if (pathEl) pathEl.innerText = pathParts.join(" · ");
  if (titleEl) titleEl.innerText = dot.subzoneName || dot.sigunguName || dot.sidoName;
  if (lvBadge) lvBadge.innerText = `LV. ${lv} / 10`;
  if (coordEl) coordEl.innerText = `REP ${dot.lat.toFixed(4)}, ${dot.lng.toFixed(4)} · ${dot.id}`;

  if (lvBar) {
    lvBar.innerHTML = Array.from({ length: 10 }, (_, idx) => {
      const step = idx + 1;
      const color = step <= lv ? fpActiveDotPalette(step, false) : "#1a1a1f";
      const glow = step <= lv && step >= 8 ? "box-shadow:0 0 6px rgba(255,255,255,0.45);" : "";
      return `<span style="background:${color};${glow}"></span>`;
    }).join("");
  }

  // Places: cache key lookup (exact dot id, then sigungu key; sido key only on Level 1 nation view)
  let places = fpPlaceCacheMap.get(dot.id) || [];
  if (places.length === 0 && dot.sigunguCode) {
    places = fpPlaceCacheMap.get("SG_" + dot.sigunguCode) || [];
  }
  if (places.length === 0 && fpDrill.level === "nation" && dot.sidoCode) {
    places = fpPlaceCacheMap.get("SD_" + dot.sidoCode) || [];
  }
  // Admin named places fallback inside this cell
  if (places.length === 0 && fpIsAdminSession() && fpPlacesMap.size > 0) {
    const named = [];
    for (const p of fpPlacesMap.values()) {
      if (!p.custom_name || !Number.isFinite(Number(p.lat)) || !Number.isFinite(Number(p.lng))) continue;
      if (fpHaversineMeters(dot.lat, dot.lng, Number(p.lat), Number(p.lng)) <= 8000) {
        named.push({ place_name: p.custom_name, address_summary: p.note || p.google_address || "", rep_lat: p.lat, rep_lng: p.lng, source: "admin" });
      }
    }
    if (named.length > 0) places = named.slice(0, 6);
  }

  if (placesEl) placesEl.innerHTML = renderInspectorPlacesHtml(places, dot);

  // If no cache found and visited, safely query free Nominatim once
  if (places.length === 0 && lv > 0 && !fpDotDemoMode) {
    fetchNominatimPlaceFallback(dot).then(resPlaces => {
      if (resPlaces && fpDrill.selectedDot && fpDrill.selectedDot.id === dot.id && placesEl) {
        fpPlaceCacheMap.set(dot.id, resPlaces);
        placesEl.innerHTML = renderInspectorPlacesHtml(resPlaces, dot);
      }
    });
  }

  // Linked Archives
  const linked = fpFindLinkedArchives(dot);
  if (archEl) archEl.innerHTML = renderInspectorArchivesHtml(linked);
  renderFootprintDotMap();
}

// =========================================================
// MINI DOT-MAP & ARCHIVE JUMP HOOK
// =========================================================
window.renderArchiveMiniDotMap = function (canvasEl, locations) {
  const grid = window.KOREA_DOT_GRID;
  if (!canvasEl || !grid) return;
  const l1 = grid.getLevel1Grid();
  const w = canvasEl.width || 136;
  const h = canvasEl.height || 156;
  const ctx = canvasEl.getContext("2d");
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, w, h);

  const pad = 10;
  const scale = Math.min((w - pad * 2) / l1.numCols, (h - pad * 2) / l1.numRows);
  const ox = (w - l1.numCols * scale) / 2;
  const oy = (h - l1.numRows * scale) / 2;
  const dotR = Math.max(0.75, scale * 0.31);

  const activeCells = new Set();
  (locations || []).forEach(l => {
    const cid = grid.snapPointToGrid(l1, l.lat ?? l.latitude, l.lng ?? l.longitude);
    if (cid) activeCells.add(cid);
  });

  ctx.fillStyle = "#2b2b31";
  ctx.beginPath();
  for (let i = 0; i < l1.dots.length; i++) {
    const dot = l1.dots[i];
    if (activeCells.has(dot.id)) continue;
    const sx = ox + dot.c * scale;
    const sy = oy + (l1.numRows - 1 - dot.r) * scale;
    ctx.moveTo(sx + dotR, sy);
    ctx.arc(sx, sy, dotR, 0, Math.PI * 2);
  }
  ctx.fill();

  for (const cid of activeCells) {
    const dot = l1.dotMap.get(cid);
    if (!dot) continue;
    const sx = ox + dot.c * scale;
    const sy = oy + (l1.numRows - 1 - dot.r) * scale;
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

window.focusArchiveOnFootprints = async function (archiveItem) {
  const grid = window.KOREA_DOT_GRID;
  if (!grid || !archiveItem) return;
  const locs = (typeof getArchiveLocations === "function") ? getArchiveLocations(archiveItem) : [];
  const first = locs[0];
  switchTab("footprints");
  setFootprintViewMode("dot");

  if (first) {
    if (grid.ensureSidoGeometry) await grid.ensureSidoGeometry();
    const reg = grid.coordToRegion(first.lat, first.lng);
    if (reg) {
      if (grid.ensureEmdGeometry && reg.sidoCode) await grid.ensureEmdGeometry(reg.sidoCode);
      fpDrill.level = "sigungu";
      fpDrill.sidoCode = reg.sidoCode;
      fpDrill.sigunguCode = reg.sigunguCode;
      populateFootprintRegionSelectors();
      renderFootprintBreadcrumb();
      updateFootprintDotSummary();
      const g3 = grid.getLevel3Grid(reg.sidoCode, reg.sigunguCode);
      const cid = grid.snapPointToGrid(g3, first.lat, first.lng);
      fpDotState.highlightCells = cid ? new Set([cid]) : new Set();
      const banner = document.getElementById("fp-dot-highlight-banner");
      const textEl = document.getElementById("fp-dot-highlight-text");
      if (banner && textEl) {
        banner.style.display = "flex";
        textEl.innerText = `ARCHIVE LINK : ${archiveItem.title || reg.sigunguName} (${reg.sidoShort} · ${reg.sigunguName})`;
      }
      if (cid && g3.dotMap.has(cid)) {
        const targetDot = g3.dotMap.get(cid);
        openFootprintInspector(targetDot, Math.max(fpDotState.cellLevels.get(cid) || 0, 2));
      }
      resetFootprintDotMap();
      startDotPulseLoop();
    }
  }
};

// =========================================================
// LOCALHOST-ONLY PREVIEW FIXTURE (?preview_fp_demo=v2)
// Never runs on production github.io hostnames.
// =========================================================
(function initLocalhostFootprintDemo() {
  if (typeof window === "undefined") return;
  if (!["localhost", "127.0.0.1"].includes(window.location.hostname)) return;
  const qs = new URLSearchParams(window.location.search);
  const demoMode = qs.get("preview_fp_demo");
  if (!demoMode || !["v2", "public", "admin", "archive"].includes(demoMode)) return;

  fpDotDemoMode = demoMode === "admin" ? "admin" : "public";

  const seedDemoV2 = () => {
    const grid = window.KOREA_DOT_GRID;
    if (!grid) return;

    // Realistic weighted coordinates covering Lv.1 through Lv.10!
    fpPointPool = [
      // Jeonnam Muan (Muan-eup = Lv.6 + Archive, Cheonggye = Lv.4, Illo = Lv.2) & Mokpo/Namak (Lv.10 hotspot + Archive)
      { lat: 34.8194, lng: 126.4622, weight: 120, source: "timeline" }, // Lv.10
      { lat: 34.8194, lng: 126.4622, weight: 4, source: "archive" },
      { lat: 34.9904, lng: 126.4816, weight: 16, source: "timeline" },  // Lv.6
      { lat: 34.9904, lng: 126.4816, weight: 4, source: "archive" },
      { lat: 34.9090, lng: 126.4470, weight: 6, source: "timeline" },   // Lv.4
      { lat: 34.8655, lng: 126.5060, weight: 2, source: "timeline" },   // Lv.2
      // Jeonnam Mokpo (Hadang = Lv.8, Yudalsan = Lv.5)
      { lat: 34.8080, lng: 126.4280, weight: 45, source: "timeline" },  // Lv.8
      { lat: 34.7870, lng: 126.3820, weight: 10, source: "timeline" },  // Lv.5
      // Jeonnam Yeosu / Suncheon / Naju
      { lat: 34.7604, lng: 127.6622, weight: 22, source: "archive" },   // Lv.7
      { lat: 34.9507, lng: 127.4872, weight: 6, source: "timeline" },   // Lv.4
      { lat: 35.0161, lng: 126.7108, weight: 3, source: "timeline" },   // Lv.3
      { lat: 34.5735, lng: 126.5989, weight: 1, source: "timeline" },   // Lv.1
      // Seoul / Incheon / Gyeonggi (Lv.9, Lv.8, Lv.6, Lv.3, Lv.1)
      { lat: 37.5665, lng: 126.9780, weight: 80, source: "timeline" },  // Lv.9
      { lat: 37.5172, lng: 127.0473, weight: 42, source: "timeline" },  // Lv.8
      { lat: 37.4102, lng: 126.6783, weight: 110, source: "timeline" }, // Lv.10 Incheon Yeonsu
      { lat: 37.4602, lng: 126.4407, weight: 12, source: "timeline" },  // Lv.5
      { lat: 37.2636, lng: 127.0286, weight: 18, source: "timeline" },  // Lv.6
      { lat: 37.6584, lng: 126.8320, weight: 5, source: "timeline" },   // Lv.4
      { lat: 37.7599, lng: 126.7802, weight: 2, source: "timeline" },   // Lv.2
      // Gangwon / Chungcheong / Yeongnam / Jeju
      { lat: 37.7519, lng: 128.8761, weight: 16, source: "archive" },   // Lv.6 Gangneung
      { lat: 38.2070, lng: 128.5918, weight: 4, source: "timeline" },   // Lv.3 Sokcho
      { lat: 36.3504, lng: 127.3845, weight: 8, source: "timeline" },   // Lv.5 Daejeon
      { lat: 35.8714, lng: 128.6014, weight: 4, source: "timeline" },   // Lv.3 Daegu
      { lat: 35.8562, lng: 129.2247, weight: 2, source: "timeline" },   // Lv.2 Gyeongju
      { lat: 35.1587, lng: 129.1604, weight: 28, source: "archive" },   // Lv.7 Busan Haeundae
      { lat: 35.1028, lng: 129.0403, weight: 9, source: "timeline" },   // Lv.5 Busan Station
      { lat: 33.4996, lng: 126.5312, weight: 32, source: "archive" },   // Lv.7 Jeju
      { lat: 33.4380, lng: 126.9200, weight: 5, source: "timeline" },   // Lv.4 Seongsan
      { lat: 37.4844, lng: 130.9057, weight: 1, source: "timeline" }    // Lv.1 Ulleungdo
    ];

    // Cached demo places with features & merged visit counts (NO raw timestamps)
    fpPlaceCacheMap = new Map([
      ["SG_46840", [
        { place_name: "남악 중앙공원", place_features: "도시공원 · 산책로", visit_count: 184, address_summary: "전라남도 무안군 삼향읍 남악리", rep_lat: 34.8194, rep_lng: 126.4622, source: "cache" },
        { place_name: "무안읍 전통시장", place_features: "전통시장 · 상권", visit_count: 16, address_summary: "전라남도 무안군 무안읍 성남리", rep_lat: 34.9904, rep_lng: 126.4816, source: "cache" }
      ]],
      ["SG_46110", [
        { place_name: "목포 해상케이블카", place_features: "관광명소 · 해상전망", visit_count: 55, address_summary: "전라남도 목포시 해양대학로", rep_lat: 34.7870, rep_lng: 126.3820, source: "cache" },
        { place_name: "하당 평화광장", place_features: "수변광장 · 야경", visit_count: 45, address_summary: "전라남도 목포시 평화로", rep_lat: 34.8080, rep_lng: 126.4280, source: "cache" }
      ]],
      ["SG_26350", [
        { place_name: "해운대 해수욕장", place_features: "해변 · 관광지", visit_count: 28, address_summary: "부산광역시 해운대구 우동", rep_lat: 35.1587, rep_lng: 129.1604, source: "cache" }
      ]],
      ["SD_46", [
        { place_name: "남악 중앙공원", place_features: "도시공원 · 산책로", visit_count: 184, address_summary: "전라남도 무안군 삼향읍", rep_lat: 34.8194, rep_lng: 126.4622, source: "cache" },
        { place_name: "목포 해상케이블카", place_features: "관광명소 · 해상전망", visit_count: 55, address_summary: "전라남도 목포시 유달동", rep_lat: 34.7870, rep_lng: 126.3820, source: "cache" }
      ]],
      ["SD_50", [
        { place_name: "성산일출봉", place_features: "자연명소 · 유네스코", visit_count: 32, address_summary: "제주특별자치도 서귀포시 성산읍", rep_lat: 33.4380, rep_lng: 126.9200, source: "cache" }
      ]]
    ]);

    const mkSvg = (label, sub) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(
      `<svg xmlns='http://www.w3.org/2000/svg' width='640' height='420'><rect width='640' height='420' fill='#09090b'/><rect x='22' y='22' width='596' height='376' fill='none' stroke='#2e2e36'/><text x='320' y='204' text-anchor='middle' fill='#f4f4f5' font-family='monospace' font-size='22'>${label}</text><text x='320' y='234' text-anchor='middle' fill='#71717a' font-family='monospace' font-size='13'>${sub}</text></svg>`
    );

    fpPublicArchives = [
      {
        id: 9901,
        title: "[DEMO] 무안 남악 · 목포 기록",
        description: "삼향읍 남악과 목포 해상케이블카를 둘러본 주말 기록입니다.",
        record_date: "2026-12-14",
        category: "TRAVEL",
        location_name: "전남 무안군 삼향읍",
        image_url: mkSvg("MUAN · NAMAK", "34.8194°N, 126.4622°E"),
        image_urls: [mkSvg("MUAN · NAMAK", "34.8194°N, 126.4622°E")],
        lat: 34.9904, lng: 126.4816,
        locations: [
          { lat: 34.9904, lng: 126.4816, source: "exif" },
          { lat: 34.8194, lng: 126.4622, source: "exif" }
        ]
      },
      {
        id: 9902,
        title: "[DEMO] 부산 해운대 해변 산책",
        description: "겨울 바다와 센텀시티 일대 사진 기록입니다.",
        record_date: "2026-12-12",
        category: "TRAVEL",
        location_name: "부산 해운대구",
        image_url: mkSvg("BUSAN · HAEUNDAE", "35.1587°N, 129.1604°E"),
        image_urls: [mkSvg("BUSAN · HAEUNDAE", "35.1587°N, 129.1604°E")],
        lat: 35.1587, lng: 129.1604,
        locations: [{ lat: 35.1587, lng: 129.1604, source: "exif" }]
      }
    ];
    cachedArchives = [...fpPublicArchives];
    fpDotState.loadedPublic = true;
    fpDotState.publicTableMissing = false;
  };

  window.addEventListener("DOMContentLoaded", () => {
    setTimeout(() => {
      seedDemoV2();
      switchTab("footprints");
      populateFootprintRegionSelectors();
      renderFootprintBreadcrumb();
      updateFootprintDotSummary();
      renderFootprintDotMap();
    }, 150);
  });
})();
