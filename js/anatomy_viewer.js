import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

// =========================================================
// CONFIG & READ-ONLY SUPABASE HOOK (AUTO-FALLBACK TO DUMMY)
// =========================================================
const SUPABASE_URL = "https://busychronicler7800-github-io-delta.vercel.app";
const SUPABASE_ANON_KEY = "sb_publishable_A3BcYO4bYJZGBbKmFivEaw_vTQqYIae";
const DEFAULT_MODEL_URL = "assets/models/anatomy.glb";

const REGION_LABELS = {
  HEAD_NECK: "HEAD & NECK · 두경부",
  SHOULDER: "SHOULDER · 견관절",
  UPPER_LIMB: "UPPER LIMB · 상지",
  TRUNK: "TRUNK · 체간",
  LOWER_LIMB: "LOWER LIMB · 하지",
};

// Supabase anatomy_muscles 미연결 또는 데이터 없음 시 자동 폴백용 더미 데이터
const FALLBACK_MUSCLES = [
  {
    mesh_key: "trapezius",
    mesh_aliases: ["Trapezius", "Trapezius_L", "Trapezius_R"],
    region: "SHOULDER",
    name_ko: "승모근",
    name_en: "Trapezius",
    name_latin: "M. trapezius",
    origin: "후두골 외후두융기, 항인대, C7~T12 극돌기",
    insertion: "쇄골 외측 1/3, 견봉, 견갑극",
    nerve: "부신경 (CN XI), C3~C4 경신경",
    action: "견갑골 거상(상부), 내전(중부), 하강(하부) 및 상방회전",
    clinical_notes: "라운드 숄더·거북목에서 상부 승모근 과긴장 및 하부 승모근 약화가 흔함.",
  },
  {
    mesh_key: "deltoid",
    mesh_aliases: ["Deltoid_L", "Deltoid_R", "Deltoid"],
    region: "SHOULDER",
    name_ko: "삼각근",
    name_en: "Deltoid",
    name_latin: "M. deltoideus",
    origin: "쇄골 외측 1/3(전부), 견봉(중부), 견갑극(후부)",
    insertion: "상완골 삼각근 조면 (Deltoid tuberosity)",
    nerve: "액와신경 (Axillary nerve, C5~C6)",
    action: "견관절 외전(중부), 굴곡·내회전(전부), 신전·외회전(후부)",
    clinical_notes: "견관절 탈구 시 액와신경 손상으로 삼각근 위축 및 외측 감각 저하 확인.",
  },
  {
    mesh_key: "pectoralis_major",
    mesh_aliases: ["Pectoralis_Major_L", "Pectoralis_Major_R", "Pectoralis_Major"],
    region: "TRUNK",
    name_ko: "대흉근",
    name_en: "Pectoralis Major",
    name_latin: "M. pectoralis major",
    origin: "쇄골 내측 1/2, 흉골, 제1~6 늑연골",
    insertion: "상완골 대결절능 (Crest of greater tubercle)",
    nerve: "외측·내측 흉신경 (C5~T1)",
    action: "견관절 수평내전, 내회전, 굴곡(쇄골부), 신전(흉골부)",
    clinical_notes: "단축 시 견갑골 전인 및 상완 내회전을 유발하여 충돌증후군 위험 증가.",
  },
  {
    mesh_key: "latissimus_dorsi",
    mesh_aliases: ["Latissimus_Dorsi", "Latissimus_Dorsi_L", "Latissimus_Dorsi_R"],
    region: "TRUNK",
    name_ko: "광배근",
    name_en: "Latissimus Dorsi",
    name_latin: "M. latissimus dorsi",
    origin: "T7~L5 극돌기, 흉요근막, 장골능 후방, 하부 3~4 늑골",
    insertion: "상완골 결절간구 바닥 (Intertubercular sulcus)",
    nerve: "흉배신경 (Thoracodorsal nerve, C6~C8)",
    action: "견관절 신전, 내전, 내회전 및 요추 신전 보조",
    clinical_notes: "단축 시 오버헤드 팔 들기 동작에서 보상성 요추 과전만 유발.",
  },
  {
    mesh_key: "biceps_brachii",
    mesh_aliases: ["Biceps_Brachii_L", "Biceps_Brachii_R", "Biceps_Brachii"],
    region: "UPPER_LIMB",
    name_ko: "상완이두근",
    name_en: "Biceps Brachii",
    name_latin: "M. biceps brachii",
    origin: "견갑골 관절상결절(장두), 오훼돌기(단두)",
    insertion: "요골 조면 (Radial tuberosity), 전완근막",
    nerve: "근피신경 (Musculocutaneous nerve, C5~C6)",
    action: "주관절 굴곡, 전완 회외, 견관절 굴곡 보조",
    clinical_notes: "장두건염(Speed's test, Yergason's test) 감별 평가 핵심 근육.",
  },
  {
    mesh_key: "rectus_abdominis",
    mesh_aliases: ["Rectus_Abdominis", "Rectus_Abdominis_L", "Rectus_Abdominis_R"],
    region: "TRUNK",
    name_ko: "복직근",
    name_en: "Rectus Abdominis",
    name_latin: "M. rectus abdominis",
    origin: "치골결합 및 치골능",
    insertion: "제5~7 늑연골, 검상돌기",
    nerve: "제7~12 늑간신경 (T7~T12)",
    action: "체간 굴곡, 골반 후방경사, 복압 유지",
    clinical_notes: "요추 안정화 및 골반 전방경사 교정 운동의 핵심 협력근.",
  },
  {
    mesh_key: "rectus_femoris",
    mesh_aliases: ["Rectus_Femoris_L", "Rectus_Femoris_R", "Rectus_Femoris"],
    region: "LOWER_LIMB",
    name_ko: "대퇴직근",
    name_en: "Rectus Femoris",
    name_latin: "M. rectus femoris",
    origin: "하전장골극 (AIIS) 및 관골구 상연",
    insertion: "슬개골 기저부 및 슬개건을 통해 경골 조면",
    nerve: "대퇴신경 (Femoral nerve, L2~L4)",
    action: "슬관절 신전 및 고관절 굴곡 (2관절 근육)",
    clinical_notes: "Ely's test로 단축 여부를 평가하며 골반 전방경사와 밀접.",
  },
];

// =========================================================
// VIEWER STATE
// =========================================================
const state = {
  musclesData: [],
  meshes: [],
  selectedMesh: null,
  hoveredMesh: null,
  hiddenMeshes: new Set(),
  isIsolated: false,
  wireframe: false,
  autoRotate: false,
  defaultCamPos: new THREE.Vector3(0, 1.35, 3.2),
  defaultTarget: new THREE.Vector3(0, 1.05, 0),
};

const hostEl = document.getElementById("av-canvas-host");
const modelStatusEl = document.getElementById("av-model-status");
const dbStatusEl = document.getElementById("av-db-status");
const meshCounterEl = document.getElementById("av-mesh-counter");
const telemetryEl = document.getElementById("av-telemetry");
const hiddenBadgeEl = document.getElementById("av-hidden-badge");
const chipsEl = document.getElementById("av-mesh-chips");
const detailBodyEl = document.getElementById("av-detail-body");
const searchEl = document.getElementById("av-search");

const btnIsolate = document.getElementById("btn-av-isolate");
const btnHide = document.getElementById("btn-av-hide");
const btnReset = document.getElementById("btn-av-reset");
const btnWireframe = document.getElementById("btn-av-wireframe");
const btnAutoRotate = document.getElementById("btn-av-autorotate");

// =========================================================
// THREE.JS SCENE SETUP (MONOCHROME STUDIO LIGHTING)
// =========================================================
const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 100);
camera.position.copy(state.defaultCamPos);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
hostEl.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.minDistance = 0.6;
controls.maxDistance = 10;
controls.target.copy(state.defaultTarget);
controls.update();

// Monochrome 3-point lighting
scene.add(new THREE.AmbientLight(0xd4d4d8, 0.65));

const keyLight = new THREE.DirectionalLight(0xffffff, 1.55);
keyLight.position.set(2.5, 4.2, 3.2);
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(0xa1a1aa, 0.9);
rimLight.position.set(-3.0, 2.5, -2.5);
scene.add(rimLight);

const fillLight = new THREE.DirectionalLight(0x71717a, 0.45);
fillLight.position.set(0, -2.0, 2.0);
scene.add(fillLight);

// Subtle monochrome floor grid
const gridHelper = new THREE.GridHelper(4, 16, 0x2e2e32, 0x161618);
gridHelper.position.y = 0;
scene.add(gridHelper);

const modelRoot = new THREE.Group();
scene.add(modelRoot);

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let pointerDownPos = { x: 0, y: 0 };

// =========================================================
// UTILITIES & SUPABASE READ-ONLY HOOK
// =========================================================
function escHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normKey(str) {
  return String(str || "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

async function loadMuscleDatabase() {
  if (typeof window.supabase !== "undefined" && window.supabase.createClient) {
    try {
      const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
      const { data, error } = await sb
        .from("anatomy_muscles")
        .select("*")
        .order("region", { ascending: true })
        .order("name_ko", { ascending: true });

      if (!error && Array.isArray(data) && data.length > 0) {
        state.musclesData = data;
        dbStatusEl.textContent = `DB: LIVE (${data.length})`;
        dbStatusEl.classList.add("is-live");
        return;
      }
    } catch (err) {
      console.warn("[ANATOMY 3D] Supabase fallback triggered:", err);
    }
  }
  state.musclesData = FALLBACK_MUSCLES;
  dbStatusEl.textContent = `DB: DUMMY FALLBACK (${FALLBACK_MUSCLES.length})`;
}

function findMuscleRecord(meshName) {
  const nMesh = normKey(meshName);
  const pools = [state.musclesData, FALLBACK_MUSCLES];
  for (const list of pools) {
    for (const m of list) {
      if (normKey(m.mesh_key) === nMesh) return m;
      const aliases = Array.isArray(m.mesh_aliases) ? m.mesh_aliases : [];
      if (aliases.some((a) => normKey(a) === nMesh)) return m;
    }
    for (const m of list) {
      const mk = normKey(m.mesh_key);
      if (mk && (nMesh.includes(mk) || mk.includes(nMesh))) return m;
    }
  }
  return null;
}

// =========================================================
// MODEL LOADING (.GLB + AUTOMATIC MONOCHROME DUMMY RIG)
// =========================================================
function createMonochromeMaterial(tone = 0x9ca3af) {
  return new THREE.MeshStandardMaterial({
    color: tone,
    roughness: 0.58,
    metalness: 0.14,
    emissive: new THREE.Color(0x000000),
    emissiveIntensity: 0.0,
    wireframe: state.wireframe,
  });
}

function buildDummyAnatomyRig() {
  const rig = new THREE.Group();

  // Non-interactive minimal monochrome skeletal core (reference silhouette)
  const coreMat = new THREE.MeshStandardMaterial({
    color: 0x222226,
    roughness: 0.85,
    metalness: 0.05,
    transparent: true,
    opacity: 0.55,
  });
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 24, 18), coreMat);
  head.position.set(0, 1.72, 0);
  head.userData.nonInteractive = true;
  rig.add(head);

  const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.72, 16), coreMat);
  spine.position.set(0, 1.24, -0.02);
  spine.userData.nonInteractive = true;
  rig.add(spine);

  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.16), coreMat);
  pelvis.position.set(0, 0.84, 0);
  pelvis.userData.nonInteractive = true;
  rig.add(pelvis);

  const parts = [
    { name: "Trapezius", geom: new THREE.ConeGeometry(0.22, 0.24, 20), pos: [0, 1.50, -0.07], rot: [0.18, 0, Math.PI], scale: [1.1, 1.0, 0.45], tone: 0xa1a1aa },
    { name: "Deltoid_L", geom: new THREE.SphereGeometry(0.095, 20, 16), pos: [0.26, 1.44, 0.0], rot: [0, 0, -0.25], scale: [0.95, 1.25, 0.95], tone: 0xb4b4bc },
    { name: "Deltoid_R", geom: new THREE.SphereGeometry(0.095, 20, 16), pos: [-0.26, 1.44, 0.0], rot: [0, 0, 0.25], scale: [0.95, 1.25, 0.95], tone: 0xb4b4bc },
    { name: "Pectoralis_Major_L", geom: new THREE.SphereGeometry(0.12, 22, 16), pos: [0.105, 1.37, 0.095], rot: [0, 0.18, 0], scale: [1.05, 0.78, 0.52], tone: 0xd4d4d8 },
    { name: "Pectoralis_Major_R", geom: new THREE.SphereGeometry(0.12, 22, 16), pos: [-0.105, 1.37, 0.095], rot: [0, -0.18, 0], scale: [1.05, 0.78, 0.52], tone: 0xd4d4d8 },
    { name: "Latissimus_Dorsi", geom: new THREE.BoxGeometry(0.34, 0.30, 0.08), pos: [0, 1.24, -0.095], rot: [0.06, 0, 0], scale: [1, 1, 1], tone: 0x71717a },
    { name: "Biceps_Brachii_L", geom: new THREE.CapsuleGeometry(0.052, 0.22, 10, 18), pos: [0.30, 1.20, 0.03], rot: [0.08, 0, -0.10], scale: [1, 1, 1], tone: 0xc4c4cc },
    { name: "Biceps_Brachii_R", geom: new THREE.CapsuleGeometry(0.052, 0.22, 10, 18), pos: [-0.30, 1.20, 0.03], rot: [0.08, 0, 0.10], scale: [1, 1, 1], tone: 0xc4c4cc },
    { name: "Rectus_Abdominis", geom: new THREE.CapsuleGeometry(0.085, 0.24, 10, 18), pos: [0, 1.08, 0.095], rot: [0, 0, 0], scale: [1.15, 1.0, 0.45], tone: 0xa1a1aa },
    { name: "Rectus_Femoris_L", geom: new THREE.CapsuleGeometry(0.072, 0.34, 10, 18), pos: [0.115, 0.54, 0.04], rot: [0, 0, -0.03], scale: [1, 1, 1], tone: 0xbcbcc4 },
    { name: "Rectus_Femoris_R", geom: new THREE.CapsuleGeometry(0.072, 0.34, 10, 18), pos: [-0.115, 0.54, 0.04], rot: [0, 0, 0.03], scale: [1, 1, 1], tone: 0xbcbcc4 },
  ];

  for (const p of parts) {
    const mesh = new THREE.Mesh(p.geom, createMonochromeMaterial(p.tone));
    mesh.name = p.name;
    mesh.position.set(...p.pos);
    mesh.rotation.set(...p.rot);
    mesh.scale.set(...p.scale);
    rig.add(mesh);
  }

  return rig;
}

function registerLoadedObject(rootObj, label) {
  while (modelRoot.children.length > 0) {
    modelRoot.remove(modelRoot.children[0]);
  }
  modelRoot.add(rootObj);

  // Normalize bounding box to sit cleanly on y = 0 with height ~1.8
  const box = new THREE.Box3().setFromObject(rootObj);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  if (size.y > 0.001) {
    const scale = 1.8 / size.y;
    rootObj.scale.multiplyScalar(scale);
    const scaledBox = new THREE.Box3().setFromObject(rootObj);
    const scaledCenter = new THREE.Vector3();
    scaledBox.getCenter(scaledCenter);
    rootObj.position.x -= scaledCenter.x;
    rootObj.position.z -= scaledCenter.z;
    rootObj.position.y -= scaledBox.min.y;
  }

  state.meshes = [];
  rootObj.traverse((child) => {
    if (!child.isMesh || child.userData.nonInteractive) return;
    if (!child.name) child.name = `Mesh_${state.meshes.length + 1}`;
    // Clone material per mesh so individual highlight never affects siblings
    const baseMat = child.material
      ? (Array.isArray(child.material) ? child.material[0].clone() : child.material.clone())
      : createMonochromeMaterial(0xa1a1aa);
    if (!baseMat.emissive) baseMat.emissive = new THREE.Color(0x000000);
    child.material = baseMat;
    child.userData.origColor = baseMat.color ? baseMat.color.clone() : new THREE.Color(0xa1a1aa);
    child.userData.origEmissive = baseMat.emissive.clone();
    state.meshes.push(child);
  });

  state.selectedMesh = null;
  state.hoveredMesh = null;
  state.hiddenMeshes.clear();
  state.isIsolated = false;

  modelStatusEl.textContent = label;
  meshCounterEl.textContent = `MESHES : ${state.meshes.length}`;
  fitCameraToModel();
  applyVisualState();
  renderMeshChips();
  renderDetailPanel();
}

function fitCameraToModel() {
  const box = new THREE.Box3().setFromObject(modelRoot);
  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  box.getCenter(center);
  box.getSize(size);
  const maxDim = Math.max(size.x, size.y, size.z, 1.5);
  state.defaultTarget.copy(center);
  state.defaultCamPos.set(center.x, center.y + maxDim * 0.12, center.z + maxDim * 1.9);
  camera.position.copy(state.defaultCamPos);
  controls.target.copy(state.defaultTarget);
  controls.update();
}

function loadModelOrFallback() {
  const params = new URLSearchParams(window.location.search);
  const forceDemo = params.get("demo") === "1";
  const modelUrl = params.get("model") || DEFAULT_MODEL_URL;

  if (forceDemo) {
    registerLoadedObject(buildDummyAnatomyRig(), "MODEL: DUMMY RIG (DEMO)");
    return;
  }

  const loader = new GLTFLoader();
  loader.load(
    modelUrl,
    (gltf) => {
      modelStatusEl.classList.add("is-live");
      registerLoadedObject(gltf.scene, `MODEL: ${modelUrl.split("/").pop()}`);
    },
    undefined,
    () => {
      registerLoadedObject(buildDummyAnatomyRig(), "MODEL: DUMMY RIG (GLB 대기)");
    }
  );
}

// =========================================================
// HIGHLIGHT, ISOLATE, HIDE, RESET LOGIC
// =========================================================
function applyVisualState() {
  for (const mesh of state.meshes) {
    const isSelected = mesh === state.selectedMesh;
    const isHovered = mesh === state.hoveredMesh;
    const isHidden = state.hiddenMeshes.has(mesh.name);

    if (state.isIsolated && state.selectedMesh) {
      mesh.visible = isSelected;
    } else {
      mesh.visible = !isHidden;
    }

    const mat = mesh.material;
    mat.wireframe = state.wireframe;
    if (isSelected) {
      mat.color.setHex(0xffffff);
      mat.emissive.setHex(0x52525b);
      mat.emissiveIntensity = 0.75;
    } else if (isHovered) {
      mat.color.copy(mesh.userData.origColor);
      mat.emissive.setHex(0x3f3f46);
      mat.emissiveIntensity = 0.45;
    } else {
      mat.color.copy(mesh.userData.origColor);
      mat.emissive.copy(mesh.userData.origEmissive);
      mat.emissiveIntensity = 0.0;
    }
  }

  const hasSel = Boolean(state.selectedMesh);
  btnIsolate.disabled = !hasSel;
  btnHide.disabled = !hasSel;
  btnIsolate.classList.toggle("active", state.isIsolated);
  btnIsolate.textContent = state.isIsolated ? "ISOLATE : ON" : "ISOLATE : OFF";
  btnWireframe.classList.toggle("active", state.wireframe);
  btnWireframe.textContent = state.wireframe ? "WIREFRAME : ON" : "WIREFRAME : OFF";
  btnAutoRotate.classList.toggle("active", state.autoRotate);
  btnAutoRotate.textContent = state.autoRotate ? "ROTATE : ON" : "ROTATE : OFF";

  const hiddenCount = state.hiddenMeshes.size;
  hiddenBadgeEl.textContent = `HIDDEN ${hiddenCount}`;
  telemetryEl.textContent = `SELECTED : ${state.selectedMesh ? state.selectedMesh.name : "NONE"} · ISOLATE : ${state.isIsolated ? "ON" : "OFF"} · HIDDEN : ${hiddenCount}`;
}

function selectMesh(mesh) {
  state.selectedMesh = mesh || null;
  if (!mesh) {
    state.isIsolated = false;
  } else if (state.hiddenMeshes.has(mesh.name)) {
    state.hiddenMeshes.delete(mesh.name);
  }
  applyVisualState();
  renderMeshChips(searchEl.value);
  renderDetailPanel();
}

function toggleIsolate() {
  if (!state.selectedMesh) return;
  state.isIsolated = !state.isIsolated;
  applyVisualState();
  renderDetailPanel();
}

function hideSelectedMesh() {
  if (!state.selectedMesh) return;
  state.hiddenMeshes.add(state.selectedMesh.name);
  state.isIsolated = false;
  state.selectedMesh = null;
  applyVisualState();
  renderMeshChips(searchEl.value);
  renderDetailPanel();
}

function resetViewer() {
  state.selectedMesh = null;
  state.hoveredMesh = null;
  state.hiddenMeshes.clear();
  state.isIsolated = false;
  state.wireframe = false;
  fitCameraToModel();
  applyVisualState();
  renderMeshChips(searchEl.value);
  renderDetailPanel();
}

// =========================================================
// UI RENDERERS (CHIPS + DETAIL PANEL)
// =========================================================
function renderMeshChips(filterText = "") {
  const q = (filterText || "").trim().toLowerCase();
  const items = state.meshes.filter((mesh) => {
    if (!q) return true;
    const rec = findMuscleRecord(mesh.name);
    return (
      mesh.name.toLowerCase().includes(q) ||
      (rec && (rec.name_ko || "").toLowerCase().includes(q)) ||
      (rec && (rec.name_en || "").toLowerCase().includes(q))
    );
  });

  if (items.length === 0) {
    chipsEl.innerHTML = `<span style="font-size:0.73rem; color:#71717a;">일치하는 메쉬가 없습니다.</span>`;
    return;
  }

  chipsEl.innerHTML = items
    .map((mesh) => {
      const rec = findMuscleRecord(mesh.name);
      const label = rec ? `${rec.name_ko} (${mesh.name})` : mesh.name;
      const activeCls = state.selectedMesh === mesh ? "active" : "";
      const hiddenCls = state.hiddenMeshes.has(mesh.name) ? "is-hidden" : "";
      return `<button type="button" class="av-chip ${activeCls} ${hiddenCls}" data-mesh-name="${escHtml(mesh.name)}">${escHtml(label)}</button>`;
    })
    .join("");
}

function renderDetailPanel() {
  if (!state.selectedMesh) {
    detailBodyEl.innerHTML = `
      <div class="av-empty-state">
        <div class="av-empty-title">SELECT A MUSCLE MESH</div>
        <p>3D 뷰포트에서 근육 메쉬를 클릭하거나 상단 칩을 선택하면 기시·정지·지배신경·작용 정보가 표시됩니다.</p>
      </div>
    `;
    return;
  }

  const meshName = state.selectedMesh.name;
  const rec = findMuscleRecord(meshName);
  const regionLabel = rec ? (REGION_LABELS[rec.region] || rec.region || "ANATOMY") : "UNMAPPED MESH";

  const specs = rec
    ? [
        { label: "ORIGIN · 기시", val: rec.origin },
        { label: "INSERTION · 정지", val: rec.insertion },
        { label: "NERVE · 지배신경", val: rec.nerve },
        { label: "ACTION · 작용", val: rec.action },
        { label: "CLINICAL NOTES · 임상 메모", val: rec.clinical_notes, clinical: true },
      ].filter((s) => s.val && String(s.val).trim())
    : [
        {
          label: "MAPPING GUIDE · DB 매핑 안내",
          val: `Supabase anatomy_muscles 테이블의 mesh_aliases 배열에 '${meshName}'을(를) 추가하면 상세 해부학 정보가 자동으로 연결됩니다.`,
          clinical: true,
        },
      ];

  detailBodyEl.innerHTML = `
    <div class="av-detail-top">
      <span class="av-region-tag">${escHtml(regionLabel)}</span>
      <div class="av-name-ko">${escHtml(rec ? rec.name_ko : meshName)}</div>
      ${rec ? `<div class="av-name-en">${escHtml(rec.name_en)}${rec.name_latin ? ` · ${escHtml(rec.name_latin)}` : ""}</div>` : ""}
      <div class="av-mesh-tag">MESH ID : ${escHtml(meshName)}</div>
    </div>

    <div class="av-panel-actions">
      <button type="button" class="btn-outline ${state.isIsolated ? "active" : ""}" data-action="isolate">
        ${state.isIsolated ? "ISOLATE : ON" : "ISOLATE"}
      </button>
      <button type="button" class="btn-outline" data-action="hide">HIDE MESH</button>
      <button type="button" class="btn-outline" data-action="reset">RESET ALL</button>
    </div>

    <div class="av-spec-list">
      ${specs
        .map(
          (s) => `
        <div class="av-spec-item ${s.clinical ? "clinical" : ""}">
          <div class="av-spec-label">${escHtml(s.label)}</div>
          <div class="av-spec-val">${escHtml(String(s.val).replace(/\\n/g, "\n")).replace(/\n/g, "<br />")}</div>
        </div>
      `
        )
        .join("")}
    </div>
  `;
}

// =========================================================
// EVENTS (RAYCASTER + BUTTONS + RESIZE)
// =========================================================
function raycastFromEvent(ev) {
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const visibleMeshes = state.meshes.filter((m) => m.visible);
  const hits = raycaster.intersectObjects(visibleMeshes, false);
  return hits.length > 0 ? hits[0].object : null;
}

renderer.domElement.addEventListener("pointerdown", (ev) => {
  pointerDownPos = { x: ev.clientX, y: ev.clientY };
});

renderer.domElement.addEventListener("pointermove", (ev) => {
  const hit = raycastFromEvent(ev);
  if (hit !== state.hoveredMesh) {
    state.hoveredMesh = hit;
    renderer.domElement.style.cursor = hit ? "pointer" : "grab";
    applyVisualState();
  }
});

renderer.domElement.addEventListener("pointerup", (ev) => {
  const dist = Math.hypot(ev.clientX - pointerDownPos.x, ev.clientY - pointerDownPos.y);
  if (dist > 6) return; // Dragged camera, not a click
  const hit = raycastFromEvent(ev);
  if (hit) {
    selectMesh(hit);
  }
});

chipsEl.addEventListener("click", (ev) => {
  const btn = ev.target.closest(".av-chip");
  if (!btn) return;
  const targetName = btn.getAttribute("data-mesh-name");
  const mesh = state.meshes.find((m) => m.name === targetName);
  if (mesh) selectMesh(mesh);
});

detailBodyEl.addEventListener("click", (ev) => {
  const btn = ev.target.closest("[data-action]");
  if (!btn) return;
  const act = btn.getAttribute("data-action");
  if (act === "isolate") toggleIsolate();
  else if (act === "hide") hideSelectedMesh();
  else if (act === "reset") resetViewer();
});

searchEl.addEventListener("input", (ev) => renderMeshChips(ev.target.value));
btnIsolate.addEventListener("click", toggleIsolate);
btnHide.addEventListener("click", hideSelectedMesh);
btnReset.addEventListener("click", resetViewer);
btnWireframe.addEventListener("click", () => {
  state.wireframe = !state.wireframe;
  applyVisualState();
});
btnAutoRotate.addEventListener("click", () => {
  state.autoRotate = !state.autoRotate;
  controls.autoRotate = state.autoRotate;
  controls.autoRotateSpeed = 1.4;
  applyVisualState();
});

function resizeRenderer() {
  const w = hostEl.clientWidth || 640;
  const h = hostEl.clientHeight || 480;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
}

window.addEventListener("resize", resizeRenderer);
resizeRenderer();

function animate() {
  requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene, camera);
}
animate();

// Boot sequence
(async () => {
  await loadMuscleDatabase();
  loadModelOrFallback();
})();
