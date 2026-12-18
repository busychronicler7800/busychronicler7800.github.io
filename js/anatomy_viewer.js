import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";

// =========================================================
// CONFIG & STORAGE CONSTANTS
// =========================================================
const SUPABASE_URL = "https://busychronicler7800-github-io-delta.vercel.app";
const SUPABASE_ANON_KEY = "sb_publishable_A3BcYO4bYJZGBbKmFivEaw_vTQqYIae";
const ADMIN_EMAIL = "kangsihoo0530@gmail.com";

const STORAGE_BUCKET = "private-assets";
const STORAGE_MODEL_PATH = "anatomy.glb";
const SIGNED_URL_TTL_SEC = 300;
const LOCAL_DEV_MODEL_URL = "assets/models/anatomy.glb";
const DRACO_DECODER_PATH = "https://unpkg.com/three@0.169.0/examples/jsm/libs/draco/gltf/";
const IS_LOCAL_HOST = ["localhost", "127.0.0.1"].includes(window.location.hostname);

const ASCII_RAMP = [".", ":", "-", "=", "+", "*", "#", "%", "@"];

const sb =
  window.__bcSupabase ||
  (typeof window.supabase !== "undefined" && window.supabase.createClient
    ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
    : null);

const REGION_LABELS = {
  HEAD_NECK: "HEAD & NECK · 두경부",
  SHOULDER: "SHOULDER · 견관절",
  UPPER_LIMB: "UPPER LIMB · 상지",
  TRUNK: "TRUNK · 체간",
  LOWER_LIMB: "LOWER LIMB · 하지",
};

// 26 Core DB Muscles + Key Surface Muscles (신용어 한글 / 구용어 한자어 / 영문명)
const MUSCLE_TERMS_MAP = {
  pectoralis_major: { ko: "큰가슴근", hanja: "대흉근", en: "PECTORALIS MAJOR" },
  pectoralis_minor: { ko: "작은가슴근", hanja: "소흉근", en: "PECTORALIS MINOR" },
  deltoid: { ko: "어깨세모근", hanja: "삼각근", en: "DELTOID" },
  trapezius: { ko: "등세모근", hanja: "승모근", en: "TRAPEZIUS" },
  sternocleidomastoid: { ko: "목빗근", hanja: "흉쇄유돌근", en: "STERNOCLEIDOMASTOID" },
  levator_scapulae: { ko: "어깨올림근", hanja: "견갑거근", en: "LEVATOR SCAPULAE" },
  supraspinatus: { ko: "가시위근", hanja: "극상근", en: "SUPRASPINATUS" },
  infraspinatus: { ko: "가시아래근", hanja: "극하근", en: "INFRASPINATUS" },
  teres_minor: { ko: "작은원근", hanja: "소원근", en: "TERES MINOR" },
  subscapularis: { ko: "어깨밑근", hanja: "견갑하근", en: "SUBSCAPULARIS" },
  biceps_brachii: { ko: "위팔두갈래근", hanja: "상완이두근", en: "BICEPS BRACHII" },
  triceps_brachii: { ko: "위팔세갈래근", hanja: "상완삼두근", en: "TRICEPS BRACHII" },
  brachioradialis: { ko: "위팔노근", hanja: "상완요골근", en: "BRACHIORADIALIS" },
  latissimus_dorsi: { ko: "넓은등근", hanja: "광배근", en: "LATISSIMUS DORSI" },
  serratus_anterior: { ko: "앞톱니근", hanja: "전거근", en: "SERRATUS ANTERIOR" },
  rhomboid_major: { ko: "큰마름근", hanja: "대능형근", en: "RHOMBOID MAJOR" },
  rectus_abdominis: { ko: "배곧은근", hanja: "복직근", en: "RECTUS ABDOMINIS" },
  erector_spinae: { ko: "척주세움근", hanja: "척추기립근", en: "ERECTOR SPINAE" },
  iliopsoas: { ko: "엉덩허리근", hanja: "장요근", en: "ILIOPSOAS" },
  gluteus_maximus: { ko: "큰볼기근", hanja: "대둔근", en: "GLUTEUS MAXIMUS" },
  gluteus_medius: { ko: "중간볼기근", hanja: "중둔근", en: "GLUTEUS MEDIUS" },
  piriformis: { ko: "궁둥구멍근", hanja: "이상근", en: "PIRIFORMIS" },
  rectus_femoris: { ko: "넙다리곧은근", hanja: "대퇴직근", en: "RECTUS FEMORIS" },
  biceps_femoris: { ko: "넙다리두갈래근", hanja: "대퇴이두근", en: "BICEPS FEMORIS" },
  gastrocnemius: { ko: "장딴지근", hanja: "비복근", en: "GASTROCNEMIUS" },
  tibialis_anterior: { ko: "앞정강근", hanja: "전경골근", en: "TIBIALIS ANTERIOR" },
  // Key additional surface muscles
  external_oblique: { ko: "배바깥빗근", hanja: "외복사근", en: "EXTERNAL OBLIQUE" },
  internal_oblique: { ko: "배속빗근", hanja: "내복사근", en: "INTERNAL OBLIQUE" },
  sartorius: { ko: "넙다리빗근", hanja: "봉공근", en: "SARTORIUS" },
  vastus_lateralis: { ko: "가쪽넓은근", hanja: "외측광근", en: "VASTUS LATERALIS" },
  vastus_medialis: { ko: "안쪽넓은근", hanja: "내측광근", en: "VASTUS MEDIALIS" },
  soleus: { ko: "가자미근", hanja: "가자미근", en: "SOLEUS" },
  teres_major: { ko: "큰원근", hanja: "대원근", en: "TERES MAJOR" },
  tensor_fasciae_latae: { ko: "넙다리근막긴장근", hanja: "대퇴근막장근", en: "TENSOR FASCIAE LATAE" },
  gracilis: { ko: "두덩정강근", hanja: "박근", en: "GRACILIS" },
  adductor_longus: { ko: "긴모음근", hanja: "장내전근", en: "ADDUCTOR LONGUS" },
  adductor_magnus: { ko: "큰모음근", hanja: "대내전근", en: "ADDUCTOR MAGNUS" },
  pectineus: { ko: "두덩근", hanja: "치골근", en: "PECTINEUS" },
  semitendinosus: { ko: "반힘줄근", hanja: "반건양근", en: "SEMITENDINOSUS" },
  semimembranosus: { ko: "반막근", hanja: "반막양근", en: "SEMIMEMBRANOSUS" },
  fibularis_longus: { ko: "긴종아리근", hanja: "장비골근", en: "FIBULARIS LONGUS" },
  peroneus_longus: { ko: "긴종아리근", hanja: "장비골근", en: "PERONEUS LONGUS" },
  extensor_digitorum_longus: { ko: "긴발가락폄근", hanja: "장지신근", en: "EXTENSOR DIGITORUM LONGUS" },
  flexor_carpi_radialis: { ko: "노쪽손목굽힘근", hanja: "요측수근굴근", en: "FLEXOR CARPI RADIALIS" },
  flexor_carpi_ulnaris: { ko: "자쪽손목굽힘근", hanja: "척측수근굴근", en: "FLEXOR CARPI ULNARIS" },
  extensor_carpi_radialis: { ko: "노쪽손목폄근", hanja: "요측수근신근", en: "EXTENSOR CARPI RADIALIS" },
  extensor_digitorum: { ko: "손가락폄근", hanja: "지신근", en: "EXTENSOR DIGITORUM" },
  pronator_teres: { ko: "원엎침근", hanja: "원회내근", en: "PRONATOR TERES" },
  brachialis: { ko: "위팔근", hanja: "상완근", en: "BRACHIALIS" },
  coracobrachialis: { ko: "부리위팔근", hanja: "오훼완근", en: "CORACOBRACHIALIS" },
  temporalis: { ko: "관자근", hanja: "측두근", en: "TEMPORALIS" },
  masseter: { ko: "깨물근", hanja: "교근", en: "MASSETER" },
  frontalis: { ko: "이마근", hanja: "전두근", en: "FRONTALIS" },
  orbicularis_oculi: { ko: "눈둘레근", hanja: "안륜근", en: "ORBICULARIS OCULI" },
  orbicularis_oris: { ko: "입둘레근", hanja: "구륜근", en: "ORBICULARIS ORIS" },
  platysma: { ko: "넓은목근", hanja: "광경근", en: "PLATYSMA" },
  splenius_capitis: { ko: "머리널판근", hanja: "두판상근", en: "SPLENIUS CAPITIS" },
  rhomboid_minor: { ko: "작은마름근", hanja: "소능형근", en: "RHOMBOID MINOR" },
};

const FALLBACK_MUSCLES = [
  {
    mesh_key: "trapezius",
    mesh_aliases: ["Trapezius", "Trapezius_L", "Trapezius_R"],
    region: "TRUNK",
    name_ko: "승모근",
    other_names: "등세모근",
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
    mesh_aliases: ["Deltoid_Anterior_Middle_Posterior", "Deltoid_L", "Deltoid_R", "Deltoid"],
    region: "SHOULDER",
    name_ko: "삼각근",
    other_names: "어깨세모근",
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
    mesh_aliases: ["Pectoralis_Major_Clavicular_Sternocostal_Abdominal", "Pectoralis_Major"],
    region: "TRUNK",
    name_ko: "대흉근",
    other_names: "큰가슴근 · 흉근",
    name_en: "Pectoralis Major",
    name_latin: "M. pectoralis major",
    origin: "쇄골 내측 1/2, 흉골, 제1~6 늑연골",
    insertion: "상완골 대결절능 (Crest of greater tubercle)",
    nerve: "외측·내측 흉신경 (C5~T1)",
    action: "견관절 수평내전, 내회전, 굴곡(쇄골부), 신전(흉골부)",
    clinical_notes: "단축 시 견갑골 전인 및 상완 내회전을 유발하여 충돌증후군 위험 증가.",
  },
];

// =========================================================
// VIEWER STATE & DOM REFS
// =========================================================
const state = {
  user: null,
  musclesData: [],
  meshes: [],
  selectedMesh: null,
  hoveredMesh: null,
  hiddenMeshes: new Set(),
  isIsolated: false,
  wireframe: false,
  autoRotate: false,
  renderMode: "typo",    // "typo" (02. SCULPTURE independent glyphs) | "mesh"
  scriptMode: "ko",      // "ko" (한글) | "hanja" (한자어) | "eng" (ENG) | "ascii" (ASCII)
  colorEnabled: false,   // false (default strict monochrome) | true
  atlasInfo: null,       // { texture, gridSize, charMap }
  loadedSourceKey: null,
  camAnim: null,
  defaultCamPos: new THREE.Vector3(0, 1.35, 3.2),
  defaultTarget: new THREE.Vector3(0, 1.05, 0),
};

const fallbackWhiteTex = (() => {
  const data = new Uint8Array([255, 255, 255, 255]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
})();

const textureSamplerCache = new WeakMap();

const hostEl = document.getElementById("av-canvas-host");
if (hostEl) {
  const layoutEl = hostEl.closest(".av-layout");
  const modelStatusEl = document.getElementById("av-model-status");
  const dbStatusEl = document.getElementById("av-db-status");
  const meshCounterEl = document.getElementById("av-mesh-counter");
  const toneBadgeEl = document.getElementById("av-tone-badge");
  const telemetryEl = document.getElementById("av-telemetry");
  const hiddenBadgeEl = document.getElementById("av-hidden-badge");
  const chipsEl = document.getElementById("av-mesh-chips");
  const detailBodyEl = document.getElementById("av-detail-body");
  const searchEl = document.getElementById("av-search");

  const lockOverlayEl = document.getElementById("av-lock-overlay");
  const lockTitleEl = document.getElementById("av-lock-title");
  const lockDescEl = document.getElementById("av-lock-desc");
  const btnLockSignin = document.getElementById("btn-av-lock-signin");

  const authBtnEl = document.getElementById("av-auth-btn");
  const authModalEl = document.getElementById("av-auth-modal");
  const authCloseBtn = document.getElementById("btn-av-auth-close");
  const authLoggedOutEl = document.getElementById("av-auth-logged-out");
  const authLoggedInEl = document.getElementById("av-auth-logged-in");
  const authUserInfoEl = document.getElementById("av-auth-user-info");
  const authMsgEl = document.getElementById("av-auth-msg");
  const signinFormEl = document.getElementById("av-signin-form");
  const signinEmailEl = document.getElementById("av-signin-email");
  const signinPasswordEl = document.getElementById("av-signin-password");
  const signoutBtnEl = document.getElementById("btn-av-signout");

  const btnModeTypo = document.getElementById("btn-av-mode-typo");
  const btnModeMesh = document.getElementById("btn-av-mode-mesh");
  const scriptControlsEl = document.getElementById("av-script-controls");
  const scriptButtons = Array.from(document.querySelectorAll(".av-script-btn"));
  const btnColor = document.getElementById("btn-av-color");
  const btnIsolate = document.getElementById("btn-av-isolate");
  const btnHide = document.getElementById("btn-av-hide");
  const btnReset = document.getElementById("btn-av-reset");
  const btnWireframe = document.getElementById("btn-av-wireframe");
  const btnAutoRotate = document.getElementById("btn-av-autorotate");

  // =========================================================
  // THREE.JS SCENE SETUP (PURE #000000 SCULPTURE STAGE)
  // =========================================================
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);

  const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 100);
  camera.position.copy(state.defaultCamPos);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  hostEl.appendChild(renderer.domElement);

  const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.minDistance = 0.24;
  controls.maxDistance = 10;
  controls.target.copy(state.defaultTarget);
  controls.update();

  controls.addEventListener("start", () => {
    state.camAnim = null;
  });

  const gridHelper = new THREE.GridHelper(4, 16, 0x16161a, 0x0b0b0e);
  gridHelper.position.y = 0;
  scene.add(gridHelper);

  // Occlusion + Raycast meshes live in modelRoot; independent glyph Points live in pointsRoot.
  const modelRoot = new THREE.Group();
  scene.add(modelRoot);

  const pointsRoot = new THREE.Group();
  scene.add(pointsRoot);

  // Shared invisible Z-buffer occlusion material (blocks rear glyphs cleanly)
  const occlusionMatSolid = new THREE.MeshBasicMaterial({
    colorWrite: false,
    depthWrite: true,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 2,
  });

  const occlusionMatWire = new THREE.MeshBasicMaterial({
    color: 0x2a2a30,
    wireframe: true,
    depthWrite: true,
    side: THREE.DoubleSide,
  });

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let pointerDownPos = { x: 0, y: 0 };

  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath(DRACO_DECODER_PATH);
  const gltfLoader = new GLTFLoader();
  gltfLoader.setDRACOLoader(dracoLoader);

  // =========================================================
  // UTILITIES & MUSCLE TERMINOLOGY
  // =========================================================
  function isMobileViewport() {
    return window.innerWidth <= 860 || /iPhone|iPad|iPod|Android/i.test(navigator.userAgent || "");
  }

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

  function isAdminUser() {
    return Boolean(state.user && state.user.email === ADMIN_EMAIL);
  }

  const NON_MUSCLE_RE =
    /(cartilage|ligament|tract|eye|teeth|skull|cranium|mandible|clavicle|scapula|sternum|humerus|radius|ulna|femur|tibia|fibula|patella|pelvis|sacrum|coccyx|ischium|rib|carpal|tarsal|phalan|calcaneus|talus|cubo|navicular|cuneiform|capitate|hamate|lunate|pisiform|scaphoid|trapezium|trapezoid|triquetral|metacarpal|metatarsal|^c[1-7]$|^t\d+$|^l[1-5]$)/i;

  function isBoneOrNonMuscle(meshName, origMatName) {
    const matLow = String(origMatName || "").toLowerCase();
    if (matLow.includes("skeleton") || matLow.includes("eyeball")) return true;
    return NON_MUSCLE_RE.test(String(meshName || ""));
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

  function formatGlyphPhrase(raw, isEnglish = false) {
    let s = String(raw || "").trim();
    if (!s) return "·";
    if (isEnglish) {
      s = s.toUpperCase().replace(/[^A-Z0-9]+/g, "·").replace(/^·+|·+$/g, "");
    } else {
      s = s.replace(/\s+/g, "");
    }
    if (!s) return "·";
    return s.endsWith("·") ? s : `${s}·`;
  }

  function getMuscleTermSet(meshName) {
    const rec = findMuscleRecord(meshName);
    if (rec) {
      const mk = normKey(rec.mesh_key);
      const mapEntry = MUSCLE_TERMS_MAP[mk];
      const hanjaRaw = String(rec.name_ko || (mapEntry && mapEntry.hanja) || "").trim();
      const koParsed = String(rec.other_names || "").split(/[·(]/)[0].trim();
      const koRaw = koParsed || (mapEntry && mapEntry.ko) || hanjaRaw;
      const enRaw = String(rec.name_en || (mapEntry && mapEntry.en) || meshName.replace(/_/g, " ")).trim();
      return {
        ko: formatGlyphPhrase(koRaw, false),
        hanja: formatGlyphPhrase(hanjaRaw || koRaw, false),
        eng: formatGlyphPhrase(enRaw, true),
      };
    }

    const nMesh = normKey(meshName);
    let bestKey = null;
    for (const k of Object.keys(MUSCLE_TERMS_MAP)) {
      if (nMesh.includes(k)) {
        if (!bestKey || k.length > bestKey.length) bestKey = k;
      }
    }
    if (bestKey) {
      const t = MUSCLE_TERMS_MAP[bestKey];
      return {
        ko: formatGlyphPhrase(t.ko, false),
        hanja: formatGlyphPhrase(t.hanja, false),
        eng: formatGlyphPhrase(t.en, true),
      };
    }

    const cleanedEn = String(meshName || "MUSCLE")
      .replace(/_[LR]$/i, "")
      .replace(/_/g, " ")
      .trim()
      .toUpperCase();
    const engPhrase = formatGlyphPhrase(cleanedEn || "MUSCLE", true);
    return {
      ko: engPhrase,
      hanja: engPhrase,
      eng: engPhrase,
    };
  }

  // =========================================================
  // UNIFIED GLYPH ATLAS (16x16 OR DYNAMIC GRID, flipY = false)
  // =========================================================
  function buildGlyphAtlas(meshes) {
    const chars = [];
    const charMap = new Map();

    const addChar = (ch) => {
      if (!ch || charMap.has(ch)) return charMap.get(ch);
      const idx = chars.length;
      chars.push(ch);
      charMap.set(ch, idx);
      return idx;
    };

    // 0..8 MUST stay the 9 ASCII density symbols from js/sculpture.js
    for (const ch of ASCII_RAMP) addChar(ch);

    // Base symbol & Latin uppercase set
    for (const ch of "·ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789") {
      addChar(ch);
    }

    // Collect every unique Korean / Hanja character used across loaded meshes
    for (const mesh of meshes) {
      if (mesh.userData.isBone) continue;
      const terms = getMuscleTermSet(mesh.name);
      mesh.userData.terms = terms;
      for (const ch of terms.ko) addChar(ch);
      for (const ch of terms.hanja) addChar(ch);
      for (const ch of terms.eng) addChar(ch);
    }

    const total = chars.length;
    const gridSize = total <= 256 ? 16 : Math.ceil(Math.sqrt(total));
    const cellSize = gridSize <= 16 ? 64 : 48;
    const canvas = document.createElement("canvas");
    canvas.width = gridSize * cellSize;
    canvas.height = gridSize * cellSize;

    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      const col = i % gridSize;
      const row = Math.floor(i / gridSize);
      const cx = col * cellSize + cellSize / 2;
      const cy = row * cellSize + cellSize / 2 + 1;

      const isHangul = /[\uAC00-\uD7A3]/.test(ch);
      if (isHangul) {
        ctx.font = `600 ${Math.floor(cellSize * 0.60)}px "Noto Sans KR", "Malgun Gothic", sans-serif`;
      } else {
        ctx.font = `600 ${Math.floor(cellSize * 0.64)}px "SFMono-Regular", Menlo, Consolas, "Courier New", monospace`;
      }
      ctx.fillText(ch, cx, cy);
    }

    const texture = new THREE.CanvasTexture(canvas);
    // Disable Y-flip so canvas row 0 (top) aligns directly with gl_PointCoord.y = 0 (top)
    texture.flipY = false;
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.anisotropy = maxAnisotropy;
    texture.needsUpdate = true;

    return { texture, gridSize, charMap };
  }

  // =========================================================
  // ORIGINAL TEXTURE SAMPLER (FOR COLOR : ON)
  // =========================================================
  function getTextureSampler(tex) {
    if (!tex || !tex.image) return null;
    if (textureSamplerCache.has(tex)) return textureSamplerCache.get(tex);

    const img = tex.image;
    const iw = img.width || img.videoWidth || 0;
    const ih = img.height || img.videoHeight || 0;
    if (!iw || !ih) return null;

    const maxDim = 512;
    const scale = Math.min(1, maxDim / Math.max(iw, ih));
    const w = Math.max(1, Math.round(iw * scale));
    const h = Math.max(1, Math.round(ih * scale));

    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);

    const sampler = {
      data: ctx.getImageData(0, 0, w, h).data,
      width: w,
      height: h,
      flipY: Boolean(tex.flipY),
    };
    textureSamplerCache.set(tex, sampler);
    return sampler;
  }

  function sampleTexColor(sampler, u, v, fallbackColor) {
    if (!sampler) return [fallbackColor.r, fallbackColor.g, fallbackColor.b];
    const uu = ((u % 1) + 1) % 1;
    const vv = ((v % 1) + 1) % 1;
    const py = sampler.flipY
      ? Math.min(sampler.height - 1, Math.max(0, Math.floor((1 - vv) * (sampler.height - 1))))
      : Math.min(sampler.height - 1, Math.max(0, Math.floor(vv * (sampler.height - 1))));
    const px = Math.min(sampler.width - 1, Math.max(0, Math.floor(uu * (sampler.width - 1))));
    const idx = (py * sampler.width + px) * 4;
    return [
      sampler.data[idx] / 255,
      sampler.data[idx + 1] / 255,
      sampler.data[idx + 2] / 255,
    ];
  }

  // =========================================================
  // AREA-WEIGHTED UNIFORM SURFACE SAMPLER + CHIAROSCURO SHADER
  // =========================================================
  function computeMeshSurfaceData(mesh) {
    const geom = mesh.geometry;
    if (!geom || !geom.attributes.position) {
      return { worldPos: null, worldNorm: null, uvAttr: null, indexAttr: null, triCdf: null, totalArea: 0, vertCount: 0, triCount: 0 };
    }

    const posAttr = geom.attributes.position;
    let normAttr = geom.attributes.normal;
    if (!normAttr) {
      geom.computeVertexNormals();
      normAttr = geom.attributes.normal;
    }
    const uvAttr = geom.attributes.uv;
    const indexAttr = geom.index;

    const matW = mesh.matrixWorld;
    const normMat = new THREE.Matrix3().getNormalMatrix(matW);

    const vertCount = posAttr.count;
    const worldPos = new Float32Array(vertCount * 3);
    const worldNorm = new Float32Array(vertCount * 3);
    const vTmp = new THREE.Vector3();
    const nTmp = new THREE.Vector3();

    for (let i = 0; i < vertCount; i++) {
      vTmp.fromBufferAttribute(posAttr, i).applyMatrix4(matW);
      worldPos[i * 3] = vTmp.x;
      worldPos[i * 3 + 1] = vTmp.y;
      worldPos[i * 3 + 2] = vTmp.z;

      if (normAttr) {
        nTmp.fromBufferAttribute(normAttr, i).applyMatrix3(normMat).normalize();
      } else {
        nTmp.set(0, 1, 0);
      }
      worldNorm[i * 3] = nTmp.x;
      worldNorm[i * 3 + 1] = nTmp.y;
      worldNorm[i * 3 + 2] = nTmp.z;
    }

    const triCount = indexAttr ? Math.floor(indexAttr.count / 3) : Math.floor(vertCount / 3);
    const triCdf = new Float64Array(triCount);
    let totalArea = 0;

    for (let t = 0; t < triCount; t++) {
      const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
      const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;

      const ax = worldPos[i0 * 3], ay = worldPos[i0 * 3 + 1], az = worldPos[i0 * 3 + 2];
      const e1x = worldPos[i1 * 3] - ax, e1y = worldPos[i1 * 3 + 1] - ay, e1z = worldPos[i1 * 3 + 2] - az;
      const e2x = worldPos[i2 * 3] - ax, e2y = worldPos[i2 * 3 + 1] - ay, e2z = worldPos[i2 * 3 + 2] - az;

      const cx = e1y * e2z - e1z * e2y;
      const cy = e1z * e2x - e1x * e2z;
      const cz = e1x * e2y - e1y * e2x;
      totalArea += 0.5 * Math.hypot(cx, cy, cz);
      triCdf[t] = totalArea;
    }

    return { worldPos, worldNorm, uvAttr, indexAttr, triCdf, totalArea, vertCount, triCount };
  }

  function sampleMeshUniformPoints(mesh, surfData, targetCount, texSampler, origColor, isBone) {
    const { worldPos, worldNorm, uvAttr, indexAttr, triCdf, totalArea, vertCount, triCount } = surfData;
    if (!worldPos || vertCount === 0 || triCount === 0 || totalArea <= 1e-8) return [];

    const budget = Math.max(24, targetCount);
    const avgDist = Math.sqrt(totalArea / budget);
    const cellStep = Math.max(0.0022, avgDist * 0.78);
    const bandHeight = Math.max(0.0032, avgDist * 1.15);
    const normalOffset = isBone ? 0.0014 : 0.0019;

    const occupied = new Set();
    const points = [];

    // Deterministic 3-channel low-discrepancy quasi-random sequence
    const phi1 = 0.6180339887498949;
    const phi2 = 0.7548776662466927;
    const phi3 = 0.5698402909980532;
    const maxAttempts = Math.min(budget * 3 + 48, 28000);

    for (let attempt = 0; attempt < maxAttempts && points.length < budget; attempt++) {
      const sArea = ((attempt * phi1 + 0.137) % 1) * totalArea;

      let lo = 0;
      let hi = triCount - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (triCdf[mid] < sArea) lo = mid + 1;
        else hi = mid;
      }
      const t = lo;

      const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
      const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;

      let u1 = (attempt * phi2 + t * 0.3183) % 1;
      let u2 = (attempt * phi3 + t * 0.2113) % 1;
      if (u1 + u2 > 1.0) {
        u1 = 1.0 - u1;
        u2 = 1.0 - u2;
      }
      const w0 = 1.0 - u1 - u2;
      const w1 = u1;
      const w2 = u2;

      const nxRaw = worldNorm[i0 * 3] * w0 + worldNorm[i1 * 3] * w1 + worldNorm[i2 * 3] * w2;
      const nyRaw = worldNorm[i0 * 3 + 1] * w0 + worldNorm[i1 * 3 + 1] * w1 + worldNorm[i2 * 3 + 1] * w2;
      const nzRaw = worldNorm[i0 * 3 + 2] * w0 + worldNorm[i1 * 3 + 2] * w1 + worldNorm[i2 * 3 + 2] * w2;
      const nl = Math.hypot(nxRaw, nyRaw, nzRaw);
      if (nl < 1e-6) continue;
      const ux = nxRaw / nl;
      const uy = nyRaw / nl;
      const uz = nzRaw / nl;

      const px = worldPos[i0 * 3] * w0 + worldPos[i1 * 3] * w1 + worldPos[i2 * 3] * w2 + ux * normalOffset;
      const py = worldPos[i0 * 3 + 1] * w0 + worldPos[i1 * 3 + 1] * w1 + worldPos[i2 * 3 + 1] * w2 + uy * normalOffset;
      const pz = worldPos[i0 * 3 + 2] * w0 + worldPos[i1 * 3 + 2] * w1 + worldPos[i2 * 3 + 2] * w2 + uz * normalOffset;

      const gx = Math.round(px / cellStep);
      const gy = Math.round(py / cellStep);
      const gz = Math.round(pz / cellStep);
      const key = `${gx}|${gy}|${gz}`;
      if (occupied.has(key)) continue;
      occupied.add(key);

      const u = uvAttr ? uvAttr.getX(i0) * w0 + uvAttr.getX(i1) * w1 + uvAttr.getX(i2) * w2 : 0.5;
      const v = uvAttr ? uvAttr.getY(i0) * w0 + uvAttr.getY(i1) * w1 + uvAttr.getY(i2) * w2 : 0.5;
      const rgb = sampleTexColor(texSampler, u, v, origColor);

      points.push({
        x: px,
        y: py,
        z: pz,
        nx: ux,
        ny: uy,
        nz: uz,
        r: rgb[0],
        g: rgb[1],
        b: rgb[2],
      });
    }

    if (points.length > 0) {
      let cx = 0;
      let cz = 0;
      for (const p of points) {
        cx += p.x;
        cz += p.z;
      }
      cx /= points.length;
      cz /= points.length;

      for (const p of points) {
        p.row = Math.round(p.y / bandHeight);
        p.ang = Math.atan2(p.x - cx, p.z - cz);
      }
      points.sort((a, b) => {
        if (b.row !== a.row) return b.row - a.row;
        return a.ang - b.ang;
      });
    }

    return points;
  }

  function assignPointCharIndices(mesh, points, atlas) {
    const geom = mesh.userData.pointsGeom;
    if (!geom || !points || points.length === 0 || !atlas) return;

    const terms = getMuscleTermSet(mesh.name);
    mesh.userData.terms = terms;

    const toIdxArr = (phrase) => {
      const arr = [];
      for (const ch of phrase) {
        const idx = atlas.charMap.get(ch);
        if (idx !== undefined) arr.push(idx);
      }
      return arr.length > 0 ? arr : [0];
    };

    const isBone = Boolean(mesh.userData.isBone);
    const koArr = isBone ? [0, 1] : toIdxArr(terms.ko);
    const hanjaArr = isBone ? [0, 1] : toIdxArr(terms.hanja);
    const engArr = isBone ? [0, 1] : toIdxArr(terms.eng);

    const charIdxData = new Float32Array(points.length * 3);
    let lastRow = null;
    let colInRow = 0;

    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      if (p.row !== lastRow) {
        lastRow = p.row;
        colInRow = Math.abs(p.row) * 2;
      } else {
        colInRow++;
      }

      if (isBone) {
        charIdxData[i * 3] = 0;
        charIdxData[i * 3 + 1] = 0;
        charIdxData[i * 3 + 2] = 0;
      } else {
        charIdxData[i * 3] = koArr[colInRow % koArr.length];
        charIdxData[i * 3 + 1] = hanjaArr[colInRow % hanjaArr.length];
        charIdxData[i * 3 + 2] = engArr[colInRow % engArr.length];
      }
    }

    geom.setAttribute("aCharIdx", new THREE.BufferAttribute(charIdxData, 3));
  }

  function buildPointsObjectForMesh(mesh, points, atlas, mobile) {
    const count = points.length;
    const positions = new Float32Array(count * 3);
    const normals = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const charIdx = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      const p = points[i];
      positions[i * 3] = p.x;
      positions[i * 3 + 1] = p.y;
      positions[i * 3 + 2] = p.z;
      normals[i * 3] = p.nx;
      normals[i * 3 + 1] = p.ny;
      normals[i * 3 + 2] = p.nz;
      colors[i * 3] = p.r;
      colors[i * 3 + 1] = p.g;
      colors[i * 3 + 2] = p.b;
    }

    const ptGeom = new THREE.BufferGeometry();
    ptGeom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    ptGeom.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
    ptGeom.setAttribute("aNormal", new THREE.BufferAttribute(normals, 3));
    ptGeom.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));
    ptGeom.setAttribute("aCharIdx", new THREE.BufferAttribute(charIdx, 3));
    mesh.userData.pointsGeom = ptGeom;

    assignPointCharIndices(mesh, points, atlas);

    const isBone = Boolean(mesh.userData.isBone);
    // Micro-typography: ~2.5-3.8px at full-body view, razor sharp 11-18px characters on zoom-in
    const baseWorldSize = mobile ? 0.0112 : 0.0088;
    const worldSize = isBone ? baseWorldSize * 0.72 : baseWorldSize;

    const h = hostEl.clientHeight || 700;
    const fovRad = (camera.fov * Math.PI) / 180;
    const projScale = h / (2 * Math.tan(fovRad / 2));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const scriptNum =
      state.scriptMode === "hanja" ? 1.0 :
      state.scriptMode === "eng" ? 2.0 :
      state.scriptMode === "ascii" ? 3.0 : 0.0;

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uAtlas: { value: atlas.texture },
        uGridSize: { value: atlas.gridSize },
        uWorldSize: { value: worldSize },
        uProjectionScale: { value: projScale },
        uDpr: { value: dpr },
        uScriptMode: { value: scriptNum },
        uColorEnabled: { value: state.colorEnabled ? 1.0 : 0.0 },
        uIsBone: { value: isBone ? 1.0 : 0.0 },
        uSelected: { value: 0.0 },
        uHovered: { value: 0.0 },
        uDimmed: { value: 0.0 },
      },
      vertexShader: `
        attribute vec3 aNormal;
        attribute vec3 aCharIdx;
        attribute vec3 aColor;

        uniform float uWorldSize;
        uniform float uProjectionScale;
        uniform float uDpr;
        uniform float uSelected;
        uniform float uHovered;

        varying vec3 vCharIdx;
        varying vec3 vColor;
        varying float vDiff;
        varying float vRim;
        varying float vFacing;

        void main() {
          vec3 N = normalize(normalMatrix * aNormal);
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;

          vec3 V = normalize(-mvPosition.xyz);
          float ndotv = dot(N, V);
          vFacing = ndotv;
          vCharIdx = aCharIdx;
          vColor = aColor;

          float dist = max(0.10, -mvPosition.z);
          float sizeMul = uSelected > 0.5 ? 1.04 : (uHovered > 0.5 ? 1.02 : 1.0);
          float ptSize = clamp((uWorldSize * sizeMul * uProjectionScale * uDpr) / dist, 2.5 * uDpr, 38.0 * uDpr);
          gl_PointSize = (ndotv < -0.06) ? 0.0 : ptSize;

          // True Lambertian Key Light (upper-left front 45 deg) + subtle fill + specular + Fresnel Rim
          vec3 keyDir = normalize(vec3(-0.56, 0.66, 0.50));
          vec3 fillDir = normalize(vec3(0.68, -0.22, 0.28));

          float keyDiff = pow(max(dot(N, keyDir), 0.0), 1.15);
          float fillDiff = max(dot(N, fillDir), 0.0) * 0.09;

          vec3 H = normalize(keyDir + V);
          float spec = pow(max(dot(N, H), 0.0), 22.0) * 0.20;

          vDiff = clamp(keyDiff * 0.90 + fillDiff + spec, 0.0, 1.0);
          vRim = pow(1.0 - clamp(ndotv, 0.0, 1.0), 3.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uAtlas;
        uniform float uGridSize;
        uniform float uScriptMode;
        uniform float uColorEnabled;
        uniform float uIsBone;
        uniform float uSelected;
        uniform float uHovered;
        uniform float uDimmed;

        varying vec3 vCharIdx;
        varying vec3 vColor;
        varying float vDiff;
        varying float vRim;
        varying float vFacing;

        void main() {
          float edgeFade = smoothstep(-0.04, 0.22, vFacing);
          if (edgeFade <= 0.005) discard;

          float baseShade = clamp(vDiff + vRim * 0.34, 0.0, 1.0);

          float charIdx = vCharIdx.x;
          if (uIsBone > 0.5) {
            charIdx = baseShade > 0.45 ? 1.0 : 0.0;
          } else if (uScriptMode > 2.5) {
            charIdx = clamp(floor(baseShade * 8.99), 0.0, 8.0);
          } else if (uScriptMode > 1.5) {
            charIdx = vCharIdx.z;
          } else if (uScriptMode > 0.5) {
            charIdx = vCharIdx.y;
          }

          float col = mod(charIdx, uGridSize);
          float row = floor(charIdx / uGridSize);
          vec2 localCoord = mix(vec2(0.04), vec2(0.96), gl_PointCoord);
          vec2 uv = vec2(
            (col + localCoord.x) / uGridSize,
            (row + localCoord.y) / uGridSize
          );

          float glyph = texture2D(uAtlas, uv).a;
          float shadowFade = smoothstep(0.015, 0.38, baseShade);

          vec3 outCol;
          float alpha;

          if (uColorEnabled > 0.5) {
            float gray = dot(vColor, vec3(0.299, 0.587, 0.114));
            vec3 refinedRgb = mix(vec3(gray), vColor, 0.78);
            vec3 shadedCol = refinedRgb * (0.04 + vDiff * 1.12) + vec3(vRim * 0.24);

            if (uSelected > 0.5) {
              outCol = shadedCol * 1.14 + vec3(vRim * 0.46);
              alpha = glyph * edgeFade * mix(0.20, 1.0, smoothstep(0.01, 0.30, baseShade));
            } else if (uDimmed > 0.5) {
              outCol = shadedCol * 0.32;
              alpha = glyph * edgeFade * mix(0.22, 0.82, shadowFade);
            } else if (uIsBone > 0.5) {
              outCol = shadedCol * 0.36;
              alpha = glyph * edgeFade * shadowFade * 0.48;
            } else if (uHovered > 0.5) {
              outCol = shadedCol * 1.12 + vec3(vRim * 0.28);
              alpha = glyph * edgeFade * mix(0.16, 1.0, shadowFade);
            } else {
              outCol = shadedCol;
              alpha = glyph * edgeFade * mix(0.12, 1.0, shadowFade);
            }
          } else {
            // Strict monochrome engraving chiaroscuro (#FFFFFF peaks -> #000000 valleys)
            if (uSelected > 0.5) {
              float selLum = clamp(vDiff * 1.06 + vRim * 0.62, 0.0, 1.0);
              outCol = vec3(selLum);
              alpha = glyph * edgeFade * mix(0.20, 1.0, smoothstep(0.01, 0.28, selLum));
            } else if (uHovered > 0.5) {
              float hovLum = clamp(baseShade * 1.12 + vRim * 0.22, 0.0, 1.0);
              outCol = vec3(hovLum);
              alpha = glyph * edgeFade * mix(0.16, 1.0, shadowFade);
            } else if (uIsBone > 0.5) {
              outCol = vec3(baseShade * (uDimmed > 0.5 ? 0.16 : 0.34));
              alpha = glyph * edgeFade * shadowFade * (uDimmed > 0.5 ? 0.42 : 0.48);
            } else if (uDimmed > 0.5) {
              outCol = vec3(baseShade * 0.30);
              alpha = glyph * edgeFade * mix(0.22, 0.80, shadowFade);
            } else {
              outCol = vec3(baseShade);
              alpha = glyph * edgeFade * mix(0.12, 1.0, shadowFade);
            }
          }

          if (alpha < 0.015) discard;
          gl_FragColor = vec4(clamp(outCol, 0.0, 1.0), clamp(alpha, 0.0, 1.0));
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: true,
    });

    const pts = new THREE.Points(ptGeom, mat);
    pts.name = `${mesh.name}__GLYPHS`;
    pts.renderOrder = 2;
    return pts;
  }

  // Fallback clean solid material for [ MESH ] inspection mode
  function createSolidMeshViewMaterial(mesh, origMat) {
    const origMap = origMat && origMat.map ? origMat.map : null;
    const origColor = origMat && origMat.color ? origMat.color.clone() : new THREE.Color(0xb8bcc4);
    const isBone = Boolean(mesh.userData.isBone);

    return new THREE.ShaderMaterial({
      uniforms: {
        uOrigTex: { value: origMap || fallbackWhiteTex },
        uHasOrigTex: { value: origMap ? 1.0 : 0.0 },
        uOrigColor: { value: origColor },
        uIsBone: { value: isBone ? 1.0 : 0.0 },
        uColorEnabled: { value: state.colorEnabled ? 1.0 : 0.0 },
        uSelected: { value: 0.0 },
        uHovered: { value: 0.0 },
        uDimmed: { value: 0.0 },
      },
      wireframe: state.wireframe,
      vertexShader: `
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform sampler2D uOrigTex;
        uniform float uHasOrigTex;
        uniform vec3 uOrigColor;
        uniform float uIsBone;
        uniform float uColorEnabled;
        uniform float uSelected;
        uniform float uHovered;
        uniform float uDimmed;

        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying vec2 vUv;

        void main() {
          vec3 N = normalize(vWorldNormal);
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 keyDir = normalize(vec3(0.48, 0.72, 0.86));
          vec3 fillDir = normalize(vec3(-0.72, 0.12, 0.56));
          vec3 backDir = normalize(vec3(-0.25, 0.55, -0.82));

          float keyDiff = pow(dot(N, keyDir) * 0.5 + 0.5, 1.35);
          float fillDiff = max(dot(N, fillDir), 0.0) * 0.34;
          float backDiff = max(dot(N, backDir), 0.0) * 0.26;
          vec3 H = normalize(keyDir + V);
          float spec = pow(max(dot(N, H), 0.0), 28.0) * 0.24;
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.4);
          float lightScalar = 0.26 + keyDiff * 0.74 + fillDiff + backDiff;

          vec3 col;
          if (uColorEnabled > 0.5) {
            vec3 texRgb = uHasOrigTex > 0.5 ? texture2D(uOrigTex, vUv).rgb : uOrigColor;
            col = texRgb * lightScalar + vec3(spec);
            if (uSelected > 0.5) col = col * 1.24 + vec3(0.28 * fresnel);
            else if (uDimmed > 0.5) col *= 0.38;
            else if (uHovered > 0.5) col = col * 1.14 + vec3(0.14 * fresnel);
          } else {
            float baseTone = uIsBone > 0.5 ? 0.22 : 0.42;
            if (uSelected > 0.5) baseTone = 0.82;
            else if (uHovered > 0.5) baseTone = 0.62;
            else if (uDimmed > 0.5) baseTone *= 0.35;
            float v = baseTone * lightScalar + spec * (uSelected > 0.5 ? 1.2 : 0.6) + (uSelected > 0.5 ? 0.38 : 0.14) * fresnel;
            col = vec3(v);
          }
          gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
        }
      `,
    });
  }

  function clearSceneAssets() {
    if (state.atlasInfo && state.atlasInfo.texture) {
      state.atlasInfo.texture.dispose();
      state.atlasInfo = null;
    }
    while (pointsRoot.children.length > 0) {
      const child = pointsRoot.children[0];
      pointsRoot.remove(child);
      if (child.geometry) child.geometry.dispose();
      if (child.material) child.material.dispose();
    }
    while (modelRoot.children.length > 0) {
      modelRoot.remove(modelRoot.children[0]);
    }
  }

  function rebuildAllGlyphIndices() {
    if (!state.meshes.length) return;
    if (state.atlasInfo && state.atlasInfo.texture) {
      state.atlasInfo.texture.dispose();
    }
    const atlas = buildGlyphAtlas(state.meshes);
    state.atlasInfo = atlas;

    for (const mesh of state.meshes) {
      const pts = mesh.userData.sampledPoints;
      const ptsObj = mesh.userData.pointsObj;
      if (!pts || !ptsObj) continue;
      assignPointCharIndices(mesh, pts, atlas);
      if (mesh.userData.pointsGeom && mesh.userData.pointsGeom.attributes.aCharIdx) {
        mesh.userData.pointsGeom.attributes.aCharIdx.needsUpdate = true;
      }
      ptsObj.material.uniforms.uAtlas.value = atlas.texture;
      ptsObj.material.uniforms.uGridSize.value = atlas.gridSize;
    }
  }

  // =========================================================
  // SUPABASE READ-ONLY HOOK
  // =========================================================
  async function loadMuscleDatabase() {
    if (sb) {
      try {
        const { data, error } = await sb
          .from("anatomy_muscles")
          .select("*")
          .order("region", { ascending: true })
          .order("name_ko", { ascending: true });

        if (!error && Array.isArray(data) && data.length > 0) {
          state.musclesData = data;
          if (dbStatusEl) {
            dbStatusEl.textContent = `DB: LIVE (${data.length})`;
            dbStatusEl.classList.add("is-live");
          }
          if (state.meshes.length > 0) {
            rebuildAllGlyphIndices();
          }
          renderMeshChips(searchEl ? searchEl.value : "");
          renderDetailPanel(false);
          return;
        }
      } catch (err) {
        console.warn("[ANATOMY 3D] Supabase fallback triggered:", err);
      }
    }
    state.musclesData = FALLBACK_MUSCLES;
    if (dbStatusEl) {
      dbStatusEl.textContent = `DB: DUMMY FALLBACK (${FALLBACK_MUSCLES.length})`;
    }
  }

  function buildDummyAnatomyRig() {
    const rig = new THREE.Group();
    const coreMat = new THREE.MeshStandardMaterial({
      name: "Skeleton_Mat",
      color: 0x3f3f46,
      roughness: 0.8,
      metalness: 0.05,
    });

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 24, 18), coreMat);
    head.name = "Skull";
    head.position.set(0, 1.72, 0);
    rig.add(head);

    const parts = [
      { name: "Trapezius", geom: new THREE.ConeGeometry(0.22, 0.24, 24), pos: [0, 1.50, -0.07], rot: [0.18, 0, Math.PI], scale: [1.1, 1.0, 0.45], tone: 0xa1a1aa },
      { name: "Deltoid_L", geom: new THREE.SphereGeometry(0.095, 24, 18), pos: [0.26, 1.44, 0.0], rot: [0, 0, -0.25], scale: [0.95, 1.25, 0.95], tone: 0xb4b4bc },
      { name: "Deltoid_R", geom: new THREE.SphereGeometry(0.095, 24, 18), pos: [-0.26, 1.44, 0.0], rot: [0, 0, 0.25], scale: [0.95, 1.25, 0.95], tone: 0xb4b4bc },
      { name: "Pectoralis_Major_L", geom: new THREE.SphereGeometry(0.12, 24, 18), pos: [0.105, 1.37, 0.095], rot: [0, 0.18, 0], scale: [1.05, 0.78, 0.52], tone: 0xd4d4d8 },
      { name: "Pectoralis_Major_R", geom: new THREE.SphereGeometry(0.12, 24, 18), pos: [-0.105, 1.37, 0.095], rot: [0, -0.18, 0], scale: [1.05, 0.78, 0.52], tone: 0xd4d4d8 },
      { name: "Rectus_Abdominis", geom: new THREE.CapsuleGeometry(0.085, 0.24, 12, 20), pos: [0, 1.08, 0.095], rot: [0, 0, 0], scale: [1.15, 1.0, 0.45], tone: 0xa1a1aa },
      { name: "Rectus_Femoris_L", geom: new THREE.CapsuleGeometry(0.072, 0.34, 12, 20), pos: [0.115, 0.54, 0.04], rot: [0, 0, -0.03], scale: [1, 1, 1], tone: 0xbcbcc4 },
      { name: "Rectus_Femoris_R", geom: new THREE.CapsuleGeometry(0.072, 0.34, 12, 20), pos: [-0.115, 0.54, 0.04], rot: [0, 0, 0.03], scale: [1, 1, 1], tone: 0xbcbcc4 },
    ];

    for (const p of parts) {
      const mesh = new THREE.Mesh(p.geom, new THREE.MeshStandardMaterial({ color: p.tone }));
      mesh.name = p.name;
      mesh.position.set(...p.pos);
      mesh.rotation.set(...p.rot);
      mesh.scale.set(...p.scale);
      rig.add(mesh);
    }
    return rig;
  }

  function registerLoadedObject(rootObj, label, isLiveModel = false) {
    clearSceneAssets();
    modelRoot.add(rootObj);

    const box = new THREE.Box3().setFromObject(rootObj);
    const size = new THREE.Vector3();
    box.getSize(size);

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

    rootObj.updateMatrixWorld(true);

    const rawMeshes = [];
    rootObj.traverse((child) => {
      if (!child.isMesh || child.userData.nonInteractive) return;
      if (!child.name) child.name = `Mesh_${rawMeshes.length + 1}`;
      const origMat = Array.isArray(child.material) ? child.material[0] : child.material;
      const isBone = isBoneOrNonMuscle(child.name, origMat ? origMat.name : "");
      child.userData.isBone = isBone;
      child.userData.origMat = origMat;
      child.userData.meshViewMat = createSolidMeshViewMaterial(child, origMat);
      child.material = occlusionMatSolid;
      child.renderOrder = 1;
      rawMeshes.push(child);
    });

    state.meshes = rawMeshes;
    const atlas = buildGlyphAtlas(rawMeshes);
    state.atlasInfo = atlas;

    const mobile = isMobileViewport();
    const totalTargetPts = mobile ? 65000 : 120000;

    let totalWeightedArea = 0;
    for (const mesh of rawMeshes) {
      const surf = computeMeshSurfaceData(mesh);
      mesh.userData.surfData = surf;
      mesh.userData.weightedArea = surf.totalArea * (mesh.userData.isBone ? 0.24 : 1.0);
      totalWeightedArea += mesh.userData.weightedArea;
    }

    let totalPoints = 0;
    for (const mesh of rawMeshes) {
      const origMat = mesh.userData.origMat;
      const origMap = origMat && origMat.map ? origMat.map : null;
      const origColor = origMat && origMat.color ? origMat.color : new THREE.Color(0xc2483f);
      const sampler = origMap ? getTextureSampler(origMap) : null;

      const share = totalWeightedArea > 1e-8 ? mesh.userData.weightedArea / totalWeightedArea : 1 / Math.max(1, rawMeshes.length);
      const meshBudget = Math.max(24, Math.round(totalTargetPts * share));

      const pts = sampleMeshUniformPoints(
        mesh,
        mesh.userData.surfData,
        meshBudget,
        sampler,
        origColor,
        mesh.userData.isBone
      );
      mesh.userData.surfData = null;
      mesh.userData.sampledPoints = pts;
      totalPoints += pts.length;

      const ptsObj = buildPointsObjectForMesh(mesh, pts, atlas, mobile);
      mesh.userData.pointsObj = ptsObj;
      pointsRoot.add(ptsObj);
    }

    state.selectedMesh = null;
    state.hoveredMesh = null;
    state.hiddenMeshes.clear();
    state.isIsolated = false;

    if (modelStatusEl) {
      modelStatusEl.textContent = label;
      modelStatusEl.classList.toggle("is-live", isLiveModel);
    }
    if (meshCounterEl) {
      meshCounterEl.textContent = `${state.meshes.length} MESH · ${Math.round(totalPoints / 1000)}K`;
    }

    resizeRenderer();
    fitCameraToModel(false);
    applyVisualState();
    renderMeshChips(searchEl ? searchEl.value : "");
    renderDetailPanel(false);
  }

  function fitCameraToModel(smooth = false) {
    const box = new THREE.Box3().setFromObject(modelRoot);
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    box.getCenter(center);
    box.getSize(size);
    const maxDim = Math.max(size.x, size.y, size.z, 1.5);
    state.defaultTarget.set(center.x, center.y - maxDim * 0.02, center.z);
    state.defaultCamPos.set(center.x, center.y + maxDim * 0.06, center.z + maxDim * 2.25);
    if (smooth) {
      state.camAnim = {
        pos: state.defaultCamPos.clone(),
        target: state.defaultTarget.clone(),
      };
    } else {
      state.camAnim = null;
      camera.position.copy(state.defaultCamPos);
      controls.target.copy(state.defaultTarget);
      controls.update();
    }
  }

  function focusCameraOnMesh(mesh) {
    if (!mesh) return;
    const box = new THREE.Box3().setFromObject(mesh);
    if (box.isEmpty()) return;
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    box.getCenter(center);
    box.getSize(size);
    const maxDim = Math.max(size.x, size.y, size.z, 0.25);

    const offset = camera.position.clone().sub(controls.target);
    const curDist = offset.length();
    const targetDist = Math.min(curDist, Math.max(1.15, maxDim * 3.0));
    if (curDist > 0.001) {
      offset.multiplyScalar(targetDist / curDist);
    } else {
      offset.set(0, 0.08, targetDist);
    }
    state.camAnim = {
      target: center,
      pos: center.clone().add(offset),
    };
  }

  function showLockOverlay(title, desc, showSignIn = true) {
    if (!lockOverlayEl) {
      registerLoadedObject(buildDummyAnatomyRig(), "MODEL: DUMMY RIG", false);
      return;
    }
    clearSceneAssets();
    state.meshes = [];
    state.selectedMesh = null;
    state.hoveredMesh = null;
    state.hiddenMeshes.clear();
    state.isIsolated = false;

    if (lockTitleEl) lockTitleEl.textContent = title;
    if (lockDescEl) lockDescEl.textContent = desc;
    if (btnLockSignin) btnLockSignin.style.display = showSignIn ? "inline-flex" : "none";
    lockOverlayEl.hidden = false;

    if (modelStatusEl) {
      modelStatusEl.textContent = "MODEL: LOCKED";
      modelStatusEl.classList.remove("is-live");
    }
    if (meshCounterEl) meshCounterEl.textContent = "MESHES : 0";
    applyVisualState();
    renderMeshChips("");
    renderDetailPanel(false);
  }

  function hideLockOverlay() {
    if (lockOverlayEl) lockOverlayEl.hidden = true;
  }

  function loadGlbFromUrl(url, statusLabel, allowLocalFallback = true) {
    hideLockOverlay();
    if (modelStatusEl) modelStatusEl.textContent = "LOADING 3D...";
    gltfLoader.load(
      url,
      (gltf) => {
        registerLoadedObject(gltf.scene, statusLabel, true);
      },
      undefined,
      (err) => {
        console.warn("[ANATOMY 3D] GLB load failed:", err);
        if (allowLocalFallback && IS_LOCAL_HOST) {
          gltfLoader.load(
            LOCAL_DEV_MODEL_URL,
            (gltf) => registerLoadedObject(gltf.scene, "MODEL: LOCAL DEV (anatomy.glb)", true),
            undefined,
            () => registerLoadedObject(buildDummyAnatomyRig(), "MODEL: DUMMY RIG (FALLBACK)", false)
          );
        } else {
          registerLoadedObject(buildDummyAnatomyRig(), "MODEL: DUMMY RIG (FALLBACK)", false);
        }
      }
    );
  }

  async function resolveAndLoadModel(forceReload = false) {
    const params = new URLSearchParams(window.location.search);
    const forceLocked = params.get("locked") === "1";
    const forceDemo = params.get("demo") === "1";
    const customModel = params.get("model");
    const forceLocal = params.get("local") === "1";

    const sourceKey = `${forceLocked}|${forceDemo}|${customModel || ""}|${forceLocal}`;
    if (!forceReload && state.loadedSourceKey === sourceKey) {
      return;
    }
    state.loadedSourceKey = sourceKey;

    if (forceLocked) {
      showLockOverlay("ADMIN AUTHENTICATION REQUIRED", "잠금 미리보기 모드입니다.", !isAdminUser());
      return;
    }

    if (forceDemo) {
      hideLockOverlay();
      registerLoadedObject(buildDummyAnatomyRig(), "MODEL: DUMMY RIG (DEMO)", false);
      return;
    }

    if (customModel || forceLocal) {
      loadGlbFromUrl(customModel || LOCAL_DEV_MODEL_URL, "MODEL: LOCAL DEV (anatomy.glb)", false);
      return;
    }

    if (sb) {
      try {
        if (modelStatusEl) modelStatusEl.textContent = "CONNECTING 3D ASSET...";
        const { data, error } = await sb.storage
          .from(STORAGE_BUCKET)
          .createSignedUrl(STORAGE_MODEL_PATH, SIGNED_URL_TTL_SEC);

        if (!error && data && data.signedUrl) {
          loadGlbFromUrl(data.signedUrl, "MODEL: LIVE", true);
          return;
        }
        console.warn("[ANATOMY 3D] Signed URL unavailable:", error ? error.message : "empty response");
      } catch (err) {
        console.warn("[ANATOMY 3D] Signed URL request failed:", err);
      }
    }

    if (IS_LOCAL_HOST) {
      loadGlbFromUrl(LOCAL_DEV_MODEL_URL, "MODEL: LOCAL DEV (anatomy.glb)", false);
    } else {
      registerLoadedObject(buildDummyAnatomyRig(), "MODEL: DUMMY RIG (FALLBACK)", false);
    }
  }

  // =========================================================
  // VISUAL STATE SYNC (TYPO / MESH / 4 SCRIPTS / MONO / COLOR)
  // =========================================================
  const SCRIPT_LABEL_MAP = {
    ko: "한글",
    hanja: "한자어",
    eng: "ENG",
    ascii: "ASCII",
  };

  function applyVisualState() {
    const hasSel = Boolean(state.selectedMesh);
    const isTypo = state.renderMode === "typo";
    const isColor = state.colorEnabled;
    const scriptNum =
      state.scriptMode === "hanja" ? 1.0 :
      state.scriptMode === "eng" ? 2.0 :
      state.scriptMode === "ascii" ? 3.0 : 0.0;

    if (layoutEl) {
      layoutEl.classList.toggle("has-selection", hasSel);
    }

    for (const mesh of state.meshes) {
      const isSelected = mesh === state.selectedMesh;
      const isHovered = mesh === state.hoveredMesh;
      const isHidden = state.hiddenMeshes.has(mesh.name);

      if (state.isIsolated && state.selectedMesh) {
        mesh.visible = isSelected;
      } else {
        mesh.visible = !isHidden;
      }

      if (isTypo) {
        mesh.material = state.wireframe ? occlusionMatWire : occlusionMatSolid;
      } else {
        const mvMat = mesh.userData.meshViewMat;
        if (mvMat) {
          mesh.material = mvMat;
          mvMat.wireframe = state.wireframe;
          mvMat.uniforms.uColorEnabled.value = isColor ? 1.0 : 0.0;
          mvMat.uniforms.uSelected.value = isSelected ? 1.0 : 0.0;
          mvMat.uniforms.uHovered.value = isHovered ? 1.0 : 0.0;
          mvMat.uniforms.uDimmed.value = hasSel && !isSelected ? 1.0 : 0.0;
        }
      }

      const ptsObj = mesh.userData.pointsObj;
      if (ptsObj) {
        ptsObj.visible = isTypo && mesh.visible;
        const u = ptsObj.material.uniforms;
        u.uScriptMode.value = scriptNum;
        u.uColorEnabled.value = isColor ? 1.0 : 0.0;
        u.uSelected.value = isSelected ? 1.0 : 0.0;
        u.uHovered.value = isHovered ? 1.0 : 0.0;
        u.uDimmed.value = hasSel && !isSelected ? 1.0 : 0.0;
      }
    }

    if (btnModeTypo) btnModeTypo.classList.toggle("active", isTypo);
    if (btnModeMesh) btnModeMesh.classList.toggle("active", !isTypo);

    if (scriptControlsEl) {
      scriptControlsEl.classList.toggle("is-disabled", !isTypo);
    }
    for (const btn of scriptButtons) {
      btn.classList.toggle("active", btn.getAttribute("data-script") === state.scriptMode);
    }

    if (btnColor) {
      btnColor.classList.toggle("active", isColor);
      btnColor.textContent = isColor ? "COLOR : ON" : "COLOR : OFF";
    }
    if (toneBadgeEl) {
      const modeDesc = isTypo ? `TYPO (${SCRIPT_LABEL_MAP[state.scriptMode] || "한글"})` : "MESH";
      toneBadgeEl.textContent = `MODE : ${modeDesc} · COLOR : ${isColor ? "ON" : "OFF"}`;
    }
    if (btnIsolate) {
      btnIsolate.disabled = !hasSel;
      btnIsolate.classList.toggle("active", state.isIsolated);
      btnIsolate.textContent = state.isIsolated ? "ISOLATE : ON" : "ISOLATE : OFF";
    }
    if (btnHide) btnHide.disabled = !hasSel;
    if (btnWireframe) {
      btnWireframe.classList.toggle("active", state.wireframe);
      btnWireframe.textContent = state.wireframe ? "WIREFRAME : ON" : "WIREFRAME : OFF";
    }
    if (btnAutoRotate) {
      btnAutoRotate.classList.toggle("active", state.autoRotate);
      btnAutoRotate.textContent = state.autoRotate ? "ROTATE : ON" : "ROTATE : OFF";
    }

    const hiddenCount = state.hiddenMeshes.size;
    if (hiddenBadgeEl) hiddenBadgeEl.textContent = `HIDDEN ${hiddenCount}`;
    if (telemetryEl) {
      telemetryEl.textContent = `SELECTED : ${state.selectedMesh ? state.selectedMesh.name : "NONE"} · ISOLATE : ${state.isIsolated ? "ON" : "OFF"} · HIDDEN : ${hiddenCount}`;
    }
  }

  function selectMesh(mesh, { focus = true, scrollMobile = false } = {}) {
    state.selectedMesh = mesh || null;
    if (!mesh) {
      state.isIsolated = false;
    } else if (state.hiddenMeshes.has(mesh.name)) {
      state.hiddenMeshes.delete(mesh.name);
    }

    if (mesh && focus) {
      focusCameraOnMesh(mesh);
    }

    applyVisualState();
    renderMeshChips(searchEl ? searchEl.value : "");
    renderDetailPanel(true);

    if (mesh && scrollMobile && window.innerWidth <= 860 && detailBodyEl) {
      const panelEl = detailBodyEl.closest(".av-panel");
      if (panelEl) {
        panelEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    }
  }

  function toggleIsolate() {
    if (!state.selectedMesh) return;
    state.isIsolated = !state.isIsolated;
    applyVisualState();
    renderDetailPanel(false);
  }

  function hideSelectedMesh() {
    if (!state.selectedMesh) return;
    state.hiddenMeshes.add(state.selectedMesh.name);
    state.isIsolated = false;
    state.selectedMesh = null;
    applyVisualState();
    renderMeshChips(searchEl ? searchEl.value : "");
    renderDetailPanel(true);
  }

  function resetViewer() {
    state.selectedMesh = null;
    state.hoveredMesh = null;
    state.hiddenMeshes.clear();
    state.isIsolated = false;
    state.wireframe = false;
    fitCameraToModel(true);
    applyVisualState();
    renderMeshChips(searchEl ? searchEl.value : "");
    renderDetailPanel(true);
  }

  function renderMeshChips(filterText = "") {
    if (!chipsEl) return;
    const q = (filterText || "").trim().toLowerCase();
    const items = state.meshes.filter((mesh) => {
      if (!q) return true;
      const rec = findMuscleRecord(mesh.name);
      return (
        mesh.name.toLowerCase().includes(q) ||
        (rec && (rec.name_ko || "").toLowerCase().includes(q)) ||
        (rec && (rec.other_names || "").toLowerCase().includes(q)) ||
        (rec && (rec.name_en || "").toLowerCase().includes(q))
      );
    });

    if (items.length === 0) {
      chipsEl.innerHTML = `<span style="font-size:0.73rem; color:var(--muted);">표시할 메쉬가 없습니다.</span>`;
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

  function renderDetailPanel(animate = false) {
    if (!detailBodyEl) return;
    if (!state.selectedMesh) {
      detailBodyEl.innerHTML = `
        <div class="av-empty-state">
          <div class="av-empty-title">SELECT A MUSCLE MESH</div>
          <p>독립 문자로 조형된 3D 근육을 클릭하거나 상단 칩을 선택하면 해당 근육만 순백 고대비로 강조되며 기시·정지·지배신경·작용 정보가 표시됩니다.</p>
        </div>
      `;
      return;
    }

    const meshName = state.selectedMesh.name;
    const rec = findMuscleRecord(meshName);
    const regionLabel = rec ? (REGION_LABELS[rec.region] || rec.region || "ANATOMY") : "UNMAPPED MESH";
    const newKo = rec && rec.other_names ? String(rec.other_names).split(/[·(]/)[0].trim() : "";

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

    const koDisplay = rec ? (newKo && newKo !== rec.name_ko ? `${newKo} (${rec.name_ko})` : rec.name_ko) : meshName;

    detailBodyEl.innerHTML = `
      <div class="${animate ? "av-detail-view" : ""}">
        <div class="av-detail-top">
          <div class="av-detail-head-row">
            <span class="av-region-tag">${escHtml(regionLabel)}</span>
            <button type="button" class="btn-sm" data-action="deselect">← OVERVIEW</button>
          </div>
          <div class="av-name-ko">${escHtml(koDisplay)}</div>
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
      </div>
    `;
  }

  // =========================================================
  // AUTH MODAL & SUPABASE SESSION SYNC
  // =========================================================
  function updateAuthUI(user) {
    state.user = user || null;
    const admin = isAdminUser();
    const adminNavEls = document.querySelectorAll(".admin-only");

    if (authBtnEl && authLoggedOutEl && authLoggedInEl && authUserInfoEl) {
      if (state.user) {
        authBtnEl.classList.add("signed-in");
        authBtnEl.innerHTML = `${escHtml(state.user.email)} ${admin ? '<span class="badge-admin">ADMIN</span>' : ""}`;
        authLoggedOutEl.style.display = "none";
        authLoggedInEl.style.display = "block";
        authUserInfoEl.innerHTML = `SIGNED IN AS <strong>${escHtml(state.user.email)}</strong> ${admin ? '<span class="badge-admin">ADMIN</span>' : ""}`;
      } else {
        authBtnEl.classList.remove("signed-in");
        authBtnEl.textContent = "SIGN IN";
        authLoggedOutEl.style.display = "block";
        authLoggedInEl.style.display = "none";
        authUserInfoEl.textContent = "";
      }

      adminNavEls.forEach((el) => {
        el.style.display = admin
          ? (el.classList.contains("nav-divider") ? "inline-block" : "inline-flex")
          : "none";
      });
    }
  }

  function openAuthModal() {
    if (!authModalEl) return;
    if (authMsgEl) authMsgEl.textContent = "";
    authModalEl.classList.add("open");
    if (!state.user && signinEmailEl) {
      setTimeout(() => signinEmailEl.focus(), 50);
    }
  }

  function closeAuthModal() {
    if (authModalEl) authModalEl.classList.remove("open");
  }

  if (authBtnEl) authBtnEl.addEventListener("click", openAuthModal);
  if (btnLockSignin) btnLockSignin.addEventListener("click", openAuthModal);
  if (authCloseBtn) authCloseBtn.addEventListener("click", closeAuthModal);
  if (authModalEl) {
    authModalEl.addEventListener("click", (ev) => {
      if (ev.target === authModalEl) closeAuthModal();
    });
  }

  if (signinFormEl) {
    signinFormEl.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      if (!sb) {
        if (authMsgEl) authMsgEl.textContent = "Supabase 클라이언트를 초기화하지 못했습니다.";
        return;
      }
      const email = signinEmailEl.value.trim();
      const password = signinPasswordEl.value;
      if (authMsgEl) authMsgEl.textContent = "SIGNING IN...";

      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error) {
        if (authMsgEl) authMsgEl.textContent = "SIGN IN FAILED : " + error.message;
        return;
      }

      updateAuthUI(data.user);
      closeAuthModal();
    });
  }

  if (signoutBtnEl) {
    signoutBtnEl.addEventListener("click", async () => {
      if (!sb) return;
      await sb.auth.signOut();
      updateAuthUI(null);
      closeAuthModal();
    });
  }

  // =========================================================
  // EVENTS (RAYCASTER + SEARCH AUTOFILL GUARD + CONTROLS)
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
    if (state.meshes.length === 0) return;
    const hit = raycastFromEvent(ev);
    if (hit !== state.hoveredMesh) {
      state.hoveredMesh = hit;
      renderer.domElement.style.cursor = hit ? "pointer" : "grab";
      applyVisualState();
    }
  });

  renderer.domElement.addEventListener("pointerup", (ev) => {
    if (state.meshes.length === 0) return;
    const dist = Math.hypot(ev.clientX - pointerDownPos.x, ev.clientY - pointerDownPos.y);
    if (dist > 6) return;
    const hit = raycastFromEvent(ev);
    if (hit) {
      selectMesh(hit, { focus: true, scrollMobile: true });
    }
  });

  if (chipsEl) {
    chipsEl.addEventListener("click", (ev) => {
      const btn = ev.target.closest(".av-chip");
      if (!btn) return;
      const targetName = btn.getAttribute("data-mesh-name");
      const mesh = state.meshes.find((m) => m.name === targetName);
      if (mesh) selectMesh(mesh, { focus: true, scrollMobile: false });
    });
  }

  if (detailBodyEl) {
    detailBodyEl.addEventListener("click", (ev) => {
      const btn = ev.target.closest("[data-action]");
      if (!btn) return;
      const act = btn.getAttribute("data-action");
      if (act === "isolate") toggleIsolate();
      else if (act === "hide") hideSelectedMesh();
      else if (act === "reset") resetViewer();
      else if (act === "deselect") {
        selectMesh(null, { focus: false, scrollMobile: false });
        fitCameraToModel(true);
      }
    });
  }

  if (searchEl) {
    const unlockSearchInput = () => {
      if (searchEl.hasAttribute("readonly")) {
        searchEl.removeAttribute("readonly");
      }
    };
    searchEl.addEventListener("pointerdown", unlockSearchInput);
    searchEl.addEventListener("focus", unlockSearchInput);
    searchEl.addEventListener("input", (ev) => renderMeshChips(ev.target.value));

    const enforceEmptySearchOnBoot = () => {
      if (document.activeElement !== searchEl && searchEl.value) {
        searchEl.value = "";
        renderMeshChips("");
      }
    };
    enforceEmptySearchOnBoot();
    setTimeout(enforceEmptySearchOnBoot, 150);
    setTimeout(enforceEmptySearchOnBoot, 500);
  }

  if (btnModeTypo) {
    btnModeTypo.addEventListener("click", () => {
      state.renderMode = "typo";
      applyVisualState();
    });
  }
  if (btnModeMesh) {
    btnModeMesh.addEventListener("click", () => {
      state.renderMode = "mesh";
      applyVisualState();
    });
  }
  for (const btn of scriptButtons) {
    btn.addEventListener("click", () => {
      const nextScript = btn.getAttribute("data-script");
      if (!nextScript) return;
      state.scriptMode = nextScript;
      if (state.renderMode !== "typo") {
        state.renderMode = "typo";
      }
      applyVisualState();
    });
  }
  if (btnColor) {
    btnColor.addEventListener("click", () => {
      state.colorEnabled = !state.colorEnabled;
      applyVisualState();
    });
  }
  if (btnIsolate) btnIsolate.addEventListener("click", toggleIsolate);
  if (btnHide) btnHide.addEventListener("click", hideSelectedMesh);
  if (btnReset) btnReset.addEventListener("click", resetViewer);
  if (btnWireframe) {
    btnWireframe.addEventListener("click", () => {
      state.wireframe = !state.wireframe;
      applyVisualState();
    });
  }
  if (btnAutoRotate) {
    btnAutoRotate.addEventListener("click", () => {
      state.autoRotate = !state.autoRotate;
      controls.autoRotate = state.autoRotate;
      controls.autoRotateSpeed = 1.4;
      applyVisualState();
    });
  }

  function resizeRenderer() {
    const w = hostEl.clientWidth;
    const h = hostEl.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);

    const fovRad = (camera.fov * Math.PI) / 180;
    const projScale = h / (2 * Math.tan(fovRad / 2));
    for (const mesh of state.meshes) {
      const ptsObj = mesh.userData.pointsObj;
      if (ptsObj && ptsObj.material && ptsObj.material.uniforms) {
        ptsObj.material.uniforms.uProjectionScale.value = projScale;
        ptsObj.material.uniforms.uDpr.value = dpr;
      }
    }
  }

  window.resizeAnatomy3dViewer = resizeRenderer;
  window.addEventListener("resize", resizeRenderer);
  if (typeof ResizeObserver !== "undefined") {
    new ResizeObserver(resizeRenderer).observe(hostEl);
  }
  resizeRenderer();

  function animate() {
    requestAnimationFrame(animate);
    const parentSec = hostEl.closest(".section");
    if (parentSec && !parentSec.classList.contains("active")) return;

    if (state.camAnim) {
      camera.position.lerp(state.camAnim.pos, 0.12);
      controls.target.lerp(state.camAnim.target, 0.12);
      if (
        camera.position.distanceTo(state.camAnim.pos) < 0.004 &&
        controls.target.distanceTo(state.camAnim.target) < 0.004
      ) {
        camera.position.copy(state.camAnim.pos);
        controls.target.copy(state.camAnim.target);
        state.camAnim = null;
      }
    }

    controls.update();
    renderer.render(scene, camera);
  }
  animate();

  (async () => {
    if (document.fonts && document.fonts.ready) {
      await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 900))]);
    }
    await loadMuscleDatabase();

    if (sb) {
      try {
        const { data } = await sb.auth.getSession();
        updateAuthUI(data && data.session ? data.session.user : null);
      } catch (err) {
        console.warn("[ANATOMY 3D] Session check failed:", err);
        updateAuthUI(null);
      }

      sb.auth.onAuthStateChange((_event, session) => {
        updateAuthUI(session ? session.user : null);
      });
    } else {
      updateAuthUI(null);
    }

    await resolveAndLoadModel(false);
  })();
}
