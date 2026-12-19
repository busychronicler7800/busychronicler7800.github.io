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

async function loadFootprintsHub(forceReload = false) {
  if (!currentUser || currentUser.email !== ADMIN_EMAIL) return;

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

    populateFootprintDateControls();
    renderFootprintsView();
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
