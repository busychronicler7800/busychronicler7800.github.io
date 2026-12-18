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

const ASCII_RAMP = ["-", "=", "+", "*", "#", "%", "@"];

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
  temporoparietalis: { ko: "관자마루근", hanja: "측두두정근", en: "TEMPOROPARIETALIS" },
  masseter: { ko: "깨물근", hanja: "교근", en: "MASSETER" },
  frontalis: { ko: "이마근", hanja: "전두근", en: "FRONTALIS" },
  occipitofrontalis: { ko: "뒤통수이마근", hanja: "후두전두근", en: "OCCIPITOFRONTALIS" },
  orbicularis_oculi: { ko: "눈둘레근", hanja: "안륜근", en: "ORBICULARIS OCULI" },
  orbicularis_oris: { ko: "입둘레근", hanja: "구륜근", en: "ORBICULARIS ORIS" },
  zygomaticus_major: { ko: "큰광대근", hanja: "대관골근", en: "ZYGOMATICUS MAJOR" },
  zygomaticus_minor: { ko: "작은광대근", hanja: "소관골근", en: "ZYGOMATICUS MINOR" },
  levator_labii_superioris: { ko: "윗입술올림근", hanja: "상순거근", en: "LEVATOR LABII" },
  depressor_anguli_oris: { ko: "입꼬리내림근", hanja: "구각하제근", en: "DEPRESSOR ANGULI ORIS" },
  depressor_labii_inferioris: { ko: "아랫입술내림근", hanja: "하순하제근", en: "DEPRESSOR LABII" },
  mentalis: { ko: "턱끝근", hanja: "이근", en: "MENTALIS" },
  nasalis: { ko: "코근", hanja: "비근", en: "NASALIS" },
  procerus: { ko: "눈살근", hanja: "비근근", en: "PROCERUS" },
  corrugator_supercilii: { ko: "눈썹주름근", hanja: "추미근", en: "CORRUGATOR" },
  greater_alar_cartilage: { ko: "코방울연골", hanja: "비익연골", en: "NASAL CARTILAGE" },
  lateral_nasal_cartilage: { ko: "코연골", hanja: "외측비연골", en: "NASAL CARTILAGE" },
  septal_cartilage: { ko: "코사이막", hanja: "비중격연골", en: "SEPTAL CARTILAGE" },
  auricular_cartilage: { ko: "귀바퀴연골", hanja: "이개연골", en: "AURICULAR CARTILAGE" },
  platysma: { ko: "넓은목근", hanja: "광경근", en: "PLATYSMA" },
  splenius_capitis: { ko: "머리널판근", hanja: "두판상근", en: "SPLENIUS CAPITIS" },
  rhomboid_minor: { ko: "작은마름근", hanja: "소능형근", en: "RHOMBOID MINOR" },
};

const BONE_TERMS_MAP = {
  skull: { ko: "머리뼈", hanja: "두개골", en: "SKULL" },
  cranium: { ko: "머리뼈", hanja: "두개골", en: "CRANIUM" },
  mandible: { ko: "아래턱뼈", hanja: "하악골", en: "MANDIBLE" },
  nasal: { ko: "코연골", hanja: "비연골", en: "NASAL" },
  auricular: { ko: "귀바퀴", hanja: "이개", en: "AURICLE" },
  eyes: { ko: "안구", hanja: "안구", en: "EYE" },
  clavicle: { ko: "빗장뼈", hanja: "쇄골", en: "CLAVICLE" },
  sternum: { ko: "복장뼈", hanja: "흉골", en: "STERNUM" },
  scapula: { ko: "어깨뼈", hanja: "견갑골", en: "SCAPULA" },
  humerus: { ko: "위팔뼈", hanja: "상완골", en: "HUMERUS" },
  radius: { ko: "노뼈", hanja: "요골", en: "RADIUS" },
  ulna: { ko: "자뼈", hanja: "척골", en: "ULNA" },
  rib: { ko: "갈비뼈", hanja: "늑골", en: "RIB" },
  pelvis: { ko: "골반뼈", hanja: "골반", en: "PELVIS" },
  sacrum: { ko: "엉치뼈", hanja: "천골", en: "SACRUM" },
  femur: { ko: "넙다리뼈", hanja: "대퇴골", en: "FEMUR" },
  patella: { ko: "무릎뼈", hanja: "슬개골", en: "PATELLA" },
  tibia: { ko: "정강뼈", hanja: "경골", en: "TIBIA" },
  fibula: { ko: "종아리뼈", hanja: "비골", en: "FIBULA" },
  cartilage: { ko: "연골", hanja: "연골", en: "CARTILAGE" },
  ligament: { ko: "인대", hanja: "인대", en: "LIGAMENT" },
  skeleton: { ko: "뼈대골격", hanja: "골격계통", en: "SKELETON" },
  head: { ko: "머리뼈", hanja: "두개골", en: "SKULL" },
  tendon: { ko: "힘줄조직", hanja: "건조직", en: "TENDON" },
  aponeurosis: { ko: "널힘줄", hanja: "건막", en: "APONEUROSIS" },
  fascia: { ko: "근막조직", hanja: "근막조직", en: "FASCIA" },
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
  renderMode: "typo",    // "typo" (GPU micro-typography for ko/hanja/eng + point-cloud for ascii/num) | "mesh"
  scriptMode: "ko",      // "ko" (한글) | "hanja" (한자어) | "eng" (ENG) | "ascii" (ASCII) | "num" (NUM/IKEDA)
  colorEnabled: false,   // false (default strict monochrome) | true
  panelOpen: false,      // false (gallery-first full stage) | true (drawer / bottom sheet)
  atlasInfo: null,       // { texture, gridSize, charMap, digitBase }
  phraseTex: null,       // THREE.DataTexture(32 x 768)
  mergedTypoMesh: null,  // single draw-call GPU micro-typography mesh (ko/hanja/eng)
  mergedPoints: null,    // single draw-call THREE.Points (ascii/num)
  mergedOccMesh: null,   // single draw-call depth occluder for point cloud (ascii/num)
  pointCloudReady: false,
  isMobile: false,
  meshStateData: null,   // Uint8Array(256 * 4)
  meshStateTex: null,    // THREE.DataTexture(256 x 1)
  totalPointCount: 0,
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
  const btnPanelToggle = document.getElementById("btn-av-panel-toggle");
  const btnPanelClose = document.getElementById("btn-av-panel-close");
  const sheetBackdropEl = document.getElementById("av-sheet-backdrop");
  const panelEl = layoutEl ? layoutEl.querySelector(".av-panel") : null;

  // =========================================================
  // THREE.JS SCENE SETUP (GALLERY SPOTLIGHT STAGE)
  // =========================================================
  const scene = new THREE.Scene();
  scene.background = null;

  const camera = new THREE.PerspectiveCamera(42, 1, 0.02, 40);
  camera.position.copy(state.defaultCamPos);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  hostEl.appendChild(renderer.domElement);

  const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.rotateSpeed = 0.78;
  controls.zoomSpeed = 0.88;
  controls.panSpeed = 0.82;
  controls.minDistance = 0.045;
  controls.maxDistance = 9.0;
  controls.target.copy(state.defaultTarget);
  controls.update();

  controls.addEventListener("start", () => {
    state.camAnim = null;
  });

  const gridHelper = new THREE.GridHelper(3.8, 16, 0x15151a, 0x0b0b0e);
  gridHelper.position.y = 0;
  gridHelper.material.transparent = true;
  gridHelper.material.opacity = 0.26;
  scene.add(gridHelper);

  // Original picking meshes live in modelRoot (layer 1 in TYPO mode); single merged glyph & occlusion objects live in pointsRoot (layer 0).
  const modelRoot = new THREE.Group();
  scene.add(modelRoot);

  const pointsRoot = new THREE.Group();
  scene.add(pointsRoot);

  const raycaster = new THREE.Raycaster();
  raycaster.layers.enable(1);
  const pointer = new THREE.Vector2();
  let pointerDownPos = { x: 0, y: 0 };
  let isPointerDragging = false;
  let lastHoverCheckTime = 0;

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

  function isPointCloudScript(mode) {
    return mode === "ascii" || mode === "num";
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

  const SUPPRESS_GLYPH_RE =
    /^(teeth_upper|teeth_lower|genioglossus|hyoid|digastric|mylohyoid|masseter_deep|buccinator|risorius|depressor_septi_nasi|depressor_supercilii|corrugator_supercilii|auricularis_anterior|auricularis_posterior|auricularis_superior|anal_sphincter.*|coccygeus|deep_transverse_perineal|superficial_transverse_perineal|iliococygeus|pubococcygeus|puborectalis)$/i;

  const HEAD_REGION_RE =
    /(skull|cranium|mandible|eyes|occipitofrontalis|temporalis|temporoparietalis|orbicularis_oculi|orbicularis_oris|procerus|nasalis|greater_alar|lateral_nasal|septal_cartilage|auricular|levator_labii|zygomaticus|depressor_anguli|depressor_labii|mentalis|masseter)/i;

  const FACIAL_MUSCLE_RE =
    /(orbicularis_oculi|orbicularis_oris|procerus|nasalis|levator_labii|zygomaticus|depressor_anguli|depressor_labii|mentalis|masseter_superficial|greater_alar|lateral_nasal|septal_cartilage)/i;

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
    let s = String(raw || "")
      .replace(/[.·]+/g, " ")
      .trim();
    if (!s) return "근육";
    if (isEnglish) {
      s = s.toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
      if (!s) return "MUSCLE";
      return s.includes(" ") ? s : `${s} `;
    }
    s = s.replace(/\s+/g, "");
    return s || "근육";
  }

  function getMeshTermSet(meshName, isBone = false) {
    const rec = isBone ? null : findMuscleRecord(meshName);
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
    const dict = isBone ? BONE_TERMS_MAP : MUSCLE_TERMS_MAP;
    let bestKey = null;
    for (const k of Object.keys(dict)) {
      if (nMesh.includes(k)) {
        if (!bestKey || k.length > bestKey.length) bestKey = k;
      }
    }
    if (bestKey) {
      const t = dict[bestKey];
      return {
        ko: formatGlyphPhrase(t.ko, false),
        hanja: formatGlyphPhrase(t.hanja, false),
        eng: formatGlyphPhrase(t.en, true),
      };
    }

    const cleanedEn = String(meshName || (isBone ? "BONE" : "MUSCLE"))
      .replace(/_[LR]$/i, "")
      .replace(/_/g, " ")
      .trim()
      .toUpperCase();
    const engPhrase = formatGlyphPhrase(cleanedEn || (isBone ? "BONE" : "MUSCLE"), true);
    return {
      ko: isBone ? "뼈대골격" : engPhrase,
      hanja: isBone ? "골격계통" : engPhrase,
      eng: engPhrase,
    };
  }

  // =========================================================
  // UNIFIED GLYPH ATLAS (INDEX 0 = BLANK SPACE, ZERO DOTS)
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

    // Index 0 MUST remain blank transparent space (clean word gap, no dots)
    addChar(" ");

    // Indices 1..7 are clean non-dot ASCII density symbols
    for (const ch of ASCII_RAMP) addChar(ch);

    // Latin uppercase + digits (no '.' or '·')
    for (const ch of "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789") {
      addChar(ch);
    }

    // Collect every unique Korean / Hanja character used across loaded meshes
    for (const mesh of meshes) {
      const terms = getMeshTermSet(mesh.name, Boolean(mesh.userData.isBone));
      mesh.userData.terms = terms;
      for (const ch of terms.ko) addChar(ch);
      for (const ch of terms.hanja) addChar(ch);
      for (const ch of terms.eng) addChar(ch);
    }

    const total = chars.length;
    const gridSize = total <= 256 ? 16 : Math.ceil(Math.sqrt(total));
    const cellSize = 96;
    const canvas = document.createElement("canvas");
    canvas.width = gridSize * cellSize;
    canvas.height = gridSize * cellSize;

    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    for (let i = 1; i < chars.length; i++) {
      const ch = chars[i];
      const col = i % gridSize;
      const row = Math.floor(i / gridSize);
      const cx = col * cellSize + cellSize / 2;
      const cy = row * cellSize + cellSize / 2 + 1;

      const isHangulOrHanja = /[\uAC00-\uD7A3\u4E00-\u9FFF]/.test(ch);
      if (isHangulOrHanja) {
        ctx.font = `300 ${Math.floor(cellSize * 0.64)}px "IBM Plex Sans KR", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif`;
      } else {
        ctx.font = `400 ${Math.floor(cellSize * 0.66)}px "IBM Plex Mono", "SFMono-Regular", Menlo, Consolas, monospace`;
      }
      ctx.fillText(ch, cx, cy);
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.flipY = false;
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.anisotropy = maxAnisotropy;
    texture.needsUpdate = true;

    return { texture, gridSize, charMap, digitBase: charMap.get("0") || 34 };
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
  // GPU 3D SURFACE ULTRA-MICRO TYPOGRAPHY ENGINE (SINGLE DRAW CALL)
  // =========================================================
  function extractMeshWorldData(mesh, opts = {}) {
    const geom = mesh.geometry;
    if (!geom || !geom.attributes.position) {
      return { worldPos: null, worldNorm: null, worldAo: null, uvAttr: null, indexAttr: null, vertCount: 0, triCount: 0 };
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
    const worldAo = new Float32Array(vertCount);
    worldAo.fill(1.0);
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

    if (triCount > 0 && vertCount > 0) {
      // Weld UV-seam vertices by quantized world position so smoothing spans seam boundaries
      const weldId = new Int32Array(vertCount);
      const keyMap = new Map();
      let uCount = 0;
      const uTemp = [];
      for (let i = 0; i < vertCount; i++) {
        const px = worldPos[i * 3];
        const py = worldPos[i * 3 + 1];
        const pz = worldPos[i * 3 + 2];
        const key = `${Math.round(px * 10000)}|${Math.round(py * 10000)}|${Math.round(pz * 10000)}`;
        let id = keyMap.get(key);
        if (id === undefined) {
          id = uCount++;
          keyMap.set(key, id);
          uTemp.push(px, py, pz);
        }
        weldId[i] = id;
      }

      const uPos = Float32Array.from(uTemp);
      const uPosNext = new Float32Array(uCount * 3);
      const adj = Array.from({ length: uCount }, () => []);
      const addEdge = (a, b) => {
        if (a === b) return;
        const listA = adj[a];
        if (!listA.includes(b)) listA.push(b);
        const listB = adj[b];
        if (!listB.includes(a)) listB.push(a);
      };

      for (let t = 0; t < triCount; t++) {
        const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
        const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
        const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;
        const w0 = weldId[i0], w1 = weldId[i1], w2 = weldId[i2];
        addEdge(w0, w1);
        addEdge(w1, w2);
        addEdge(w2, w0);
      }

      // Shrink-free Taubin smoothing (light pass preserves crisp muscle bellies & facial anatomy)
      const runPosStep = (factor) => {
        for (let u = 0; u < uCount; u++) {
          const nb = adj[u];
          const b = u * 3;
          if (nb.length < 2) {
            uPosNext[b] = uPos[b];
            uPosNext[b + 1] = uPos[b + 1];
            uPosNext[b + 2] = uPos[b + 2];
            continue;
          }
          let sx = 0, sy = 0, sz = 0;
          for (let k = 0; k < nb.length; k++) {
            const j = nb[k] * 3;
            sx += uPos[j];
            sy += uPos[j + 1];
            sz += uPos[j + 2];
          }
          const inv = 1 / nb.length;
          uPosNext[b] = uPos[b] + factor * (sx * inv - uPos[b]);
          uPosNext[b + 1] = uPos[b + 1] + factor * (sy * inv - uPos[b + 1]);
          uPosNext[b + 2] = uPos[b + 2] + factor * (sz * inv - uPos[b + 2]);
        }
        uPos.set(uPosNext);
      };

      const taubinPasses = opts.isHead ? 2 : 1;
      for (let pass = 0; pass < taubinPasses; pass++) {
        runPosStep(0.34);
        runPosStep(-0.32);
      }

      // Recompute area-weighted normals from smoothed triangles across welded vertices
      const uNorm = new Float32Array(uCount * 3);
      for (let t = 0; t < triCount; t++) {
        const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
        const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
        const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;
        const w0 = weldId[i0], w1 = weldId[i1], w2 = weldId[i2];
        const b0 = w0 * 3, b1 = w1 * 3, b2 = w2 * 3;
        const e1x = uPos[b1] - uPos[b0], e1y = uPos[b1 + 1] - uPos[b0 + 1], e1z = uPos[b1 + 2] - uPos[b0 + 2];
        const e2x = uPos[b2] - uPos[b0], e2y = uPos[b2 + 1] - uPos[b0 + 1], e2z = uPos[b2 + 2] - uPos[b0 + 2];
        const fx = e1y * e2z - e1z * e2y;
        const fy = e1z * e2x - e1x * e2z;
        const fz = e1x * e2y - e1y * e2x;
        uNorm[b0] += fx; uNorm[b0 + 1] += fy; uNorm[b0 + 2] += fz;
        uNorm[b1] += fx; uNorm[b1 + 1] += fy; uNorm[b1 + 2] += fz;
        uNorm[b2] += fx; uNorm[b2 + 1] += fy; uNorm[b2 + 2] += fz;
      }
      for (let u = 0; u < uCount; u++) {
        const b = u * 3;
        const len = Math.hypot(uNorm[b], uNorm[b + 1], uNorm[b + 2]);
        if (len > 1e-8) {
          uNorm[b] /= len; uNorm[b + 1] /= len; uNorm[b + 2] /= len;
        }
      }

      // Gently tuck protruding mouth ring for calm classical youth lip contour
      if (opts.isMouth) {
        for (let u = 0; u < uCount; u++) {
          const b = u * 3;
          const fwd = Math.max(0, uNorm[b + 2]);
          uPos[b + 2] -= 0.0018 * fwd;
        }
      }

      for (let i = 0; i < vertCount; i++) {
        const b = weldId[i] * 3;
        worldPos[i * 3] = uPos[b];
        worldPos[i * 3 + 1] = uPos[b + 1];
        worldPos[i * 3 + 2] = uPos[b + 2];
      }

      // Laplacian normal smoothing (4 passes on head/face, 2 on body)
      const uNormNext = new Float32Array(uCount * 3);
      const normPasses = opts.isHead ? 4 : 2;
      for (let pass = 0; pass < normPasses; pass++) {
        for (let u = 0; u < uCount; u++) {
          const nb = adj[u];
          const b = u * 3;
          if (nb.length === 0) {
            uNormNext[b] = uNorm[b]; uNormNext[b + 1] = uNorm[b + 1]; uNormNext[b + 2] = uNorm[b + 2];
            continue;
          }
          let nx = 0, ny = 0, nz = 0;
          for (let k = 0; k < nb.length; k++) {
            const j = nb[k] * 3;
            nx += uNorm[j]; ny += uNorm[j + 1]; nz += uNorm[j + 2];
          }
          const inv = 1 / nb.length;
          const mx = uNorm[b] * 0.45 + (nx * inv) * 0.55;
          const my = uNorm[b + 1] * 0.45 + (ny * inv) * 0.55;
          const mz = uNorm[b + 2] * 0.45 + (nz * inv) * 0.55;
          const ml = Math.hypot(mx, my, mz);
          if (ml > 1e-8) {
            uNormNext[b] = mx / ml; uNormNext[b + 1] = my / ml; uNormNext[b + 2] = mz / ml;
          } else {
            uNormNext[b] = uNorm[b]; uNormNext[b + 1] = uNorm[b + 1]; uNormNext[b + 2] = uNorm[b + 2];
          }
        }
        uNorm.set(uNormNext);
      }

      // Gentle classical bust normal harmonization preserving brow, nose bridge, cheekbones & lips
      if (opts.isHead && opts.headCenter) {
        const cx = opts.headCenter.x;
        const cy = opts.headCenter.y;
        const cz = opts.headCenter.z;
        const blend = opts.isFacialMuscle ? 0.28 : 0.16;
        for (let u = 0; u < uCount; u++) {
          const b = u * 3;
          const rx = (uPos[b] - cx) / 0.88;
          const ry = (uPos[b + 1] - cy) / 1.18;
          const rz = (uPos[b + 2] - cz) / 0.96;
          const rLen = Math.hypot(rx, ry, rz);
          if (rLen > 1e-6) {
            const bx = rx / rLen;
            const by = ry / rLen;
            const bz = rz / rLen;
            const hx = uNorm[b] * (1 - blend) + bx * blend;
            const hy = uNorm[b + 1] * (1 - blend) + by * blend;
            const hz = uNorm[b + 2] * (1 - blend) + bz * blend;
            const hLen = Math.hypot(hx, hy, hz);
            if (hLen > 1e-8) {
              uNorm[b] = hx / hLen;
              uNorm[b + 1] = hy / hLen;
              uNorm[b + 2] = hz / hLen;
            }
          }
        }
      }

      // Local convexity / crevice AO so muscle bellies pop and inter-muscle crevices darken naturally
      const uAo = new Float32Array(uCount);
      for (let u = 0; u < uCount; u++) {
        const nb = adj[u];
        const b = u * 3;
        if (nb.length === 0) {
          uAo[u] = 1.0;
          continue;
        }
        let sx = 0, sy = 0, sz = 0;
        for (let k = 0; k < nb.length; k++) {
          const j = nb[k] * 3;
          sx += uPos[j];
          sy += uPos[j + 1];
          sz += uPos[j + 2];
        }
        const inv = 1 / nb.length;
        const dx = sx * inv - uPos[b];
        const dy = sy * inv - uPos[b + 1];
        const dz = sz * inv - uPos[b + 2];
        const concav = dx * uNorm[b] + dy * uNorm[b + 1] + dz * uNorm[b + 2];
        uAo[u] = Math.max(0.62, Math.min(1.12, 1.0 - concav * 140.0));
      }

      for (let i = 0; i < vertCount; i++) {
        const uid = weldId[i];
        const b = uid * 3;
        const len = Math.hypot(uNorm[b], uNorm[b + 1], uNorm[b + 2]);
        if (len > 1e-8) {
          worldNorm[i * 3] = uNorm[b];
          worldNorm[i * 3 + 1] = uNorm[b + 1];
          worldNorm[i * 3 + 2] = uNorm[b + 2];
        }
        worldAo[i] = uAo[uid];
      }
    }

    return { worldPos, worldNorm, worldAo, uvAttr, indexAttr, vertCount, triCount };
  }

  function buildPhraseTexture(meshes, atlas) {
    const width = 32;
    const height = 256 * 3; // 3 rows per mesh: 0=ko, 1=hanja, 2=eng
    const data = new Uint8Array(width * height * 4);

    const toIdxArr = (phrase) => {
      const out = [];
      for (const ch of phrase) {
        const idx = atlas.charMap.get(ch);
        if (idx !== undefined) out.push(idx);
        if (out.length >= 31) break;
      }
      return out.length > 0 ? out : [0];
    };

    const writeRow = (row, arr) => {
      const len = Math.min(31, arr.length);
      for (let k = 0; k < len; k++) {
        const idx = arr[k];
        const base = (row * width + k) * 4;
        data[base] = idx & 255;
        data[base + 1] = (idx >> 8) & 255;
        data[base + 2] = 0;
        data[base + 3] = 255;
      }
      const lenBase = (row * width + 31) * 4;
      data[lenBase] = len;
      data[lenBase + 3] = 255;
    };

    for (let mIdx = 0; mIdx < meshes.length && mIdx < 256; mIdx++) {
      const mesh = meshes[mIdx];
      const terms = getMeshTermSet(mesh.name, Boolean(mesh.userData.isBone));
      mesh.userData.terms = terms;

      writeRow(mIdx * 3 + 0, toIdxArr(terms.ko));
      writeRow(mIdx * 3 + 1, toIdxArr(terms.hanja));
      writeRow(mIdx * 3 + 2, toIdxArr(terms.eng));
    }

    const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.minFilter = THREE.NearestFilter;
    tex.magFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    return tex;
  }

  function buildMergedTypoMesh(meshes, totalTris, atlas, phraseTex, mobile) {
    // 1. State DataTexture (256x1 RGBA: R=visible, G=selected, B=hovered, A=dimmed)
    const stateData = new Uint8Array(256 * 4);
    for (let i = 0; i < meshes.length && i < 256; i++) {
      stateData[i * 4] = 255;
    }
    const stateTex = new THREE.DataTexture(stateData, 256, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
    stateTex.minFilter = THREE.NearestFilter;
    stateTex.magFilter = THREE.NearestFilter;
    stateTex.generateMipmaps = false;
    stateTex.needsUpdate = true;
    state.meshStateData = stateData;
    state.meshStateTex = stateTex;

    // 2. Single Non-Indexed Merged Geometry for all anatomical surfaces
    const vertTotal = Math.max(3, totalTris * 3);
    const positions = new Float32Array(vertTotal * 3);
    const normals = new Float32Array(vertTotal * 3);
    const colors = new Float32Array(vertTotal * 3);
    const meshMeta = new Float32Array(vertTotal * 4);
    const aoArr = new Float32Array(vertTotal);

    let vCursor = 0;
    for (let mIdx = 0; mIdx < meshes.length; mIdx++) {
      const mesh = meshes[mIdx];
      const sd = mesh.userData.surfData;
      if (!sd || !sd.worldPos || sd.triCount === 0) continue;

      const { worldPos, worldNorm, worldAo, uvAttr, indexAttr, triCount } = sd;
      const isBoneFlag = mesh.userData.isBone ? 1.0 : 0.0;
      const toneScale = mesh.userData.toneScale !== undefined ? mesh.userData.toneScale : 1.0;
      const densityScale = mesh.userData.densityScale !== undefined ? mesh.userData.densityScale : 1.0;
      const texSampler = mesh.userData.texSampler || null;
      const origColor = mesh.userData.origColor || new THREE.Color(0xc2483f);

      for (let t = 0; t < triCount; t++) {
        const idx3 = [
          indexAttr ? indexAttr.getX(t * 3) : t * 3,
          indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1,
          indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2,
        ];

        for (let k = 0; k < 3; k++) {
          const vi = idx3[k];
          const p3 = vCursor * 3;
          positions[p3] = worldPos[vi * 3];
          positions[p3 + 1] = worldPos[vi * 3 + 1];
          positions[p3 + 2] = worldPos[vi * 3 + 2];

          normals[p3] = worldNorm[vi * 3];
          normals[p3 + 1] = worldNorm[vi * 3 + 1];
          normals[p3 + 2] = worldNorm[vi * 3 + 2];

          const u = uvAttr ? uvAttr.getX(vi) : 0.5;
          const v = uvAttr ? uvAttr.getY(vi) : 0.5;
          const rgb = sampleTexColor(texSampler, u, v, origColor);
          colors[p3] = rgb[0];
          colors[p3 + 1] = rgb[1];
          colors[p3 + 2] = rgb[2];

          const p4 = vCursor * 4;
          meshMeta[p4] = mIdx;
          meshMeta[p4 + 1] = isBoneFlag;
          meshMeta[p4 + 2] = toneScale;
          meshMeta[p4 + 3] = densityScale;

          aoArr[vCursor] = worldAo ? worldAo[vi] : 1.0;
          vCursor++;
        }
      }
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute("position", new THREE.BufferAttribute(positions.subarray(0, vCursor * 3), 3));
    geom.setAttribute("normal", new THREE.BufferAttribute(normals.subarray(0, vCursor * 3), 3));
    geom.setAttribute("aColor", new THREE.BufferAttribute(colors.subarray(0, vCursor * 3), 3));
    geom.setAttribute("aMeshMeta", new THREE.BufferAttribute(meshMeta.subarray(0, vCursor * 4), 4));
    geom.setAttribute("aAo", new THREE.BufferAttribute(aoArr.subarray(0, vCursor), 1));

    const scriptNum =
      state.scriptMode === "hanja" ? 1.0 :
      state.scriptMode === "eng" ? 2.0 : 0.0;

    const typoMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: {
        uAtlas: { value: atlas.texture },
        uGridSize: { value: atlas.gridSize },
        uPhraseTex: { value: phraseTex },
        uMeshStateTex: { value: stateTex },
        uDensity: { value: mobile ? 960.0 : 1150.0 },
        uScriptMode: { value: scriptNum },
        uColorEnabled: { value: state.colorEnabled ? 1.0 : 0.0 },
      },
      wireframe: state.wireframe,
      transparent: false,
      depthWrite: true,
      depthTest: true,
      side: THREE.DoubleSide,
      vertexShader: `
        in vec3 aColor;
        in vec4 aMeshMeta;
        in float aAo;

        uniform sampler2D uMeshStateTex;

        out vec3 vWorldPos;
        out vec3 vWorldNormal;
        out vec3 vViewNormal;
        out vec3 vViewPos;
        out vec3 vColor;
        flat out vec4 vMeshMeta;
        out float vAo;

        void main() {
          vec4 mState = texelFetch(uMeshStateTex, ivec2(int(aMeshMeta.x + 0.5), 0), 0);
          if (mState.r < 0.5) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            return;
          }
          vWorldPos = position;
          vWorldNormal = normalize(normal);
          vViewNormal = normalize(normalMatrix * normal);
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vViewPos = mvPos.xyz;
          vColor = aColor;
          vMeshMeta = aMeshMeta;
          vAo = aAo;
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform sampler2D uAtlas;
        uniform float uGridSize;
        uniform sampler2D uPhraseTex;
        uniform sampler2D uMeshStateTex;
        uniform float uDensity;
        uniform float uScriptMode;
        uniform float uColorEnabled;

        in vec3 vWorldPos;
        in vec3 vWorldNormal;
        in vec3 vViewNormal;
        in vec3 vViewPos;
        in vec3 vColor;
        flat in vec4 vMeshMeta;
        in float vAo;

        out vec4 fragColor;

        void main() {
          vec4 mState = texelFetch(uMeshStateTex, ivec2(int(vMeshMeta.x + 0.5), 0), 0);
          if (mState.r < 0.5) discard;

          float toneScale = vMeshMeta.z;

          vec3 N = normalize(vViewNormal);
          vec3 WN = normalize(vWorldNormal);
          if (!gl_FrontFacing) {
            N = -N;
            WN = -WN;
          }
          vec3 V = normalize(-vViewPos);

          // Dramatic museum 3/4 chiaroscuro + anatomical crevice AO
          vec3 keyDir = normalize(vec3(-0.56, 0.52, 0.65));
          vec3 fillDir = normalize(vec3(0.72, -0.08, 0.36));
          vec3 H = normalize(keyDir + V);

          float keyDot = dot(N, keyDir);
          float lambert = max(keyDot, 0.0);
          float wrapSoft = pow(clamp((keyDot + 0.14) / 1.14, 0.0, 1.0), 1.85);
          float diff = mix(lambert, wrapSoft, 0.36);
          float spec = pow(max(dot(N, H), 0.0), 22.0) * 0.28;
          float fill = max(dot(N, fillDir), 0.0) * 0.09;
          float ndotv = clamp(dot(N, V), 0.0, 1.0);
          float rim = pow(1.0 - ndotv, 3.0) * 0.28;
          float hemi = mix(0.86, 1.08, smoothstep(0.05, 1.65, vWorldPos.y));

          float rawShade = clamp((0.025 + diff * 0.88 + fill + spec + rim) * hemi * vAo, 0.0, 1.0);
          float shade = pow(rawShade, 1.30);

          // Suppressed internal meshes (teeth, tongue, deep slivers) render as subtle dark matte recess without glyphs
          if (toneScale < 0.01) {
            fragColor = vec4(vec3(0.06 * shade), 1.0);
            return;
          }

          // Exact 3D surface-anchored dominant-axis projection (left-to-right on every plane, zero overlap)
          vec3 aN = abs(WN);
          vec2 projPos;
          if (aN.y >= aN.x && aN.y >= aN.z) {
            projPos = vec2(vWorldPos.x, vWorldPos.z);
          } else if (aN.z >= aN.x) {
            projPos = vec2(WN.z >= 0.0 ? vWorldPos.x : -vWorldPos.x, -vWorldPos.y);
          } else {
            projPos = vec2(WN.x >= 0.0 ? -vWorldPos.z : vWorldPos.z, -vWorldPos.y);
          }

          float density = uDensity * vMeshMeta.w;
          vec2 gridPos = projPos * density;
          vec2 cellId = floor(gridPos);
          vec2 cellUv = fract(gridPos);

          float charIdx = 0.0;
          if (uScriptMode > 2.5) {
            charIdx = 1.0 + clamp(floor(shade * 6.99), 0.0, 6.0);
          } else {
            int rowIdx = int(vMeshMeta.x + 0.5) * 3 + int(uScriptMode + 0.5);
            vec4 lenTex = texelFetch(uPhraseTex, ivec2(31, rowIdx), 0);
            float pLen = max(1.0, floor(lenTex.r * 255.0 + 0.5));
            float rawSlot = mod(cellId.x + cellId.y * 2.0, pLen);
            int slot = int(clamp(floor(rawSlot + 0.5), 0.0, 30.0));
            vec4 chTex = texelFetch(uPhraseTex, ivec2(slot, rowIdx), 0);
            charIdx = floor(chTex.r * 255.0 + 0.5) + floor(chTex.g * 255.0 + 0.5) * 256.0;
          }

          float worldPx = max(length(dFdx(vWorldPos)), length(dFdy(vWorldPos)));
          float cellPx = worldPx * density;
          float safeFootprint = min(cellPx, 0.36);
          float atlasGrad = (safeFootprint * 0.90) / uGridSize;

          float col = mod(charIdx, uGridSize);
          float row = floor(charIdx / uGridSize);
          vec2 localUv = mix(vec2(0.03), vec2(0.97), cellUv);
          vec2 atlasUv = (vec2(col, row) + localUv) / uGridSize;
          float glyphInk = (charIdx < 0.5) ? 0.0 : pow(textureGrad(uAtlas, atlasUv, vec2(atlasGrad, 0.0), vec2(0.0, atlasGrad)).a, 0.80);

          // 30-deg rotated micro-stipple dissolving smoothly to matte chiaroscuro before Nyquist aliasing
          float dotScale = density * 0.36;
          vec2 rotP = vec2(projPos.x * 0.866 - projPos.y * 0.5, projPos.x * 0.5 + projPos.y * 0.866);
          vec2 dotUv = fract(rotP * dotScale) - 0.5;
          float dotDist = length(dotUv);
          float dotPx = worldPx * dotScale;
          float dotRadius = mix(0.14, 0.45, pow(shade, 0.72));
          float dotSoft = clamp(dotPx * 0.75, 0.08, 0.30);
          float microDot = 1.0 - smoothstep(dotRadius - dotSoft, dotRadius + dotSoft, dotDist);
          float dotCoverage = mix(0.30, 0.68, microDot);
          float matteCoverage = mix(0.34, 0.62, pow(shade, 0.82));
          float nyquistFade = smoothstep(0.24, 0.48, dotPx);
          float farCoverage = mix(dotCoverage, matteCoverage, nyquistFade);
          float farMix = smoothstep(0.42, 1.20, cellPx);
          float ink = mix(glyphInk, farCoverage, farMix);

          float isSelected = step(0.5, mState.g);
          float isHovered = step(0.5, mState.b);
          float isDimmed = step(0.5, mState.a);

          vec3 outCol;
          if (uColorEnabled > 0.5) {
            float gray = dot(vColor, vec3(0.299, 0.587, 0.114));
            vec3 mutedRgb = mix(vec3(gray), vColor, 0.68);
            vec3 shadedCol = mutedRgb * mix(0.05, 1.00, shade) * toneScale;
            if (isSelected > 0.5) {
              shadedCol = mix(shadedCol * 1.24, vec3(0.98), 0.18 + rim * 0.35);
            } else if (isDimmed > 0.5) {
              shadedCol *= 0.22;
            } else if (isHovered > 0.5) {
              shadedCol = shadedCol * 1.14 + vec3(rim * 0.18);
            }
            vec3 subCol = mutedRgb * (isSelected > 0.5 ? 0.08 : 0.025) * shade * toneScale;
            outCol = max(subCol, shadedCol * ink);
          } else {
            vec3 galleryTone = vec3(0.97, 0.98, 1.0);
            float lum;
            if (isSelected > 0.5) {
              lum = mix(0.28, 1.00, clamp(shade * 1.15 + rim * 0.45, 0.0, 1.0));
            } else if (isHovered > 0.5) {
              lum = mix(0.12, 0.98, clamp(shade * 1.08 + rim * 0.28, 0.0, 1.0)) * toneScale;
            } else if (isDimmed > 0.5) {
              lum = mix(0.02, 0.22, shade) * toneScale;
            } else {
              lum = mix(0.03, 1.00, shade) * toneScale;
            }
            float sub = (isSelected > 0.5 ? 0.06 : 0.018) * shade * toneScale;
            outCol = galleryTone * max(sub, lum * ink);
          }

          fragColor = vec4(clamp(outCol, 0.0, 1.0), 1.0);
        }
      `,
    });

    const mergedTypoMesh = new THREE.Mesh(geom, typoMat);
    mergedTypoMesh.name = "ANATOMY_MERGED_MICRO_TYPO";
    mergedTypoMesh.frustumCulled = false;
    state.mergedTypoMesh = mergedTypoMesh;
    pointsRoot.add(mergedTypoMesh);
  }

  // =========================================================
  // POINT-CLOUD SCULPTURE ENGINE FOR [ASCII] & [NUM / IKEDA]
  // =========================================================
  function sampleMeshContourRows(mesh, surfData, isBone, mobile, texSampler, origColor, opts = {}) {
    const { worldPos, worldNorm, uvAttr, indexAttr, vertCount, triCount } = surfData;
    if (!worldPos || vertCount === 0 || triCount === 0) return [];
    if (opts.suppressGlyphs) return [];

    const sizeScale = opts.sizeScale || 1.0;
    const stepRow = (mobile ? 0.0056 : 0.0044) * sizeScale;
    const stepCol = (mobile ? 0.0052 : 0.0040) * sizeScale;
    const normalOffset = 0.0012;
    const minGap = stepCol * 0.88;
    const minGapSq = minGap * minGap;
    const globalGrid = opts.globalGrid || null;
    const globalGap = stepCol * 0.58;
    const globalGapSq = globalGap * globalGap;

    const getVert = (idx) => ({
      x: worldPos[idx * 3],
      y: worldPos[idx * 3 + 1],
      z: worldPos[idx * 3 + 2],
      nx: worldNorm[idx * 3],
      ny: worldNorm[idx * 3 + 1],
      nz: worldNorm[idx * 3 + 2],
      u: uvAttr ? uvAttr.getX(idx) : 0.5,
      v: uvAttr ? uvAttr.getY(idx) : 0.5,
    });

    const intersectEdgeAxis = (pA, pB, planeVal, axis) => {
      const a = pA[axis] <= pB[axis] ? pA : pB;
      const b = pA[axis] <= pB[axis] ? pB : pA;
      const d = b[axis] - a[axis];
      if (d < 1e-8) return null;
      if (planeVal < a[axis] - 1e-7 || planeVal > b[axis] + 1e-7) return null;
      const t = Math.max(0, Math.min(1, (planeVal - a[axis]) / d));
      return {
        x: axis === "x" ? planeVal : a.x + (b.x - a.x) * t,
        y: axis === "y" ? planeVal : a.y + (b.y - a.y) * t,
        z: axis === "z" ? planeVal : a.z + (b.z - a.z) * t,
        nx: a.nx + (b.nx - a.nx) * t,
        ny: a.ny + (b.ny - a.ny) * t,
        nz: a.nz + (b.nz - a.nz) * t,
        u: a.u + (b.u - a.u) * t,
        v: a.v + (b.v - a.v) * t,
      };
    };

    const rowSegments = new Map();
    const capRowSegments = new Map();

    for (let t = 0; t < triCount; t++) {
      const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
      const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;
      const A = getVert(i0);
      const B = getVert(i1);
      const C = getVert(i2);

      const e1x = B.x - A.x, e1y = B.y - A.y, e1z = B.z - A.z;
      const e2x = C.x - A.x, e2y = C.y - A.y, e2z = C.z - A.z;
      const cx = e1y * e2z - e1z * e2y;
      const cy = e1z * e2x - e1x * e2z;
      const cz = e1x * e2y - e1y * e2x;
      const area2 = Math.hypot(cx, cy, cz);
      const triNy = area2 > 1e-8 ? Math.abs(cy) / area2 : 0;

      if (triNy > 0.58) {
        const minZ = Math.min(A.z, B.z, C.z);
        const maxZ = Math.max(A.z, B.z, C.z);
        const rzMin = Math.ceil(minZ / stepRow);
        const rzMax = Math.floor(maxZ / stepRow);
        for (let rz = rzMin; rz <= rzMax; rz++) {
          const planeZ = rz * stepRow;
          const hits = [];
          const hAB = intersectEdgeAxis(A, B, planeZ, "z");
          const hBC = intersectEdgeAxis(B, C, planeZ, "z");
          const hCA = intersectEdgeAxis(C, A, planeZ, "z");
          if (hAB) hits.push(hAB);
          if (hBC) hits.push(hBC);
          if (hCA) hits.push(hCA);
          if (hits.length < 2) continue;

          let P0 = hits[0];
          let P1 = hits[1];
          if (hits.length > 2) {
            let bestD2 = -1;
            for (let a = 0; a < hits.length; a++) {
              for (let b = a + 1; b < hits.length; b++) {
                const d2 = (hits[a].x - hits[b].x) ** 2 + (hits[a].y - hits[b].y) ** 2;
                if (d2 > bestD2) {
                  bestD2 = d2;
                  P0 = hits[a];
                  P1 = hits[b];
                }
              }
            }
          }
          const segLen = Math.hypot(P1.x - P0.x, P1.y - P0.y);
          if (segLen < 1e-6) continue;
          if (P1.x < P0.x) {
            const tmp = P0;
            P0 = P1;
            P1 = tmp;
          }
          let list = capRowSegments.get(rz);
          if (!list) {
            list = [];
            capRowSegments.set(rz, list);
          }
          list.push({ p0: P0, p1: P1, len: segLen });
        }
        continue;
      }

      const minY = Math.min(A.y, B.y, C.y);
      const maxY = Math.max(A.y, B.y, C.y);
      const rMin = Math.ceil(minY / stepRow);
      const rMax = Math.floor(maxY / stepRow);

      for (let r = rMin; r <= rMax; r++) {
        const planeY = r * stepRow;
        const hits = [];
        const hAB = intersectEdgeAxis(A, B, planeY, "y");
        const hBC = intersectEdgeAxis(B, C, planeY, "y");
        const hCA = intersectEdgeAxis(C, A, planeY, "y");
        if (hAB) hits.push(hAB);
        if (hBC) hits.push(hBC);
        if (hCA) hits.push(hCA);
        if (hits.length < 2) continue;

        let P0 = hits[0];
        let P1 = hits[1];
        if (hits.length > 2) {
          let bestD2 = -1;
          for (let a = 0; a < hits.length; a++) {
            for (let b = a + 1; b < hits.length; b++) {
              const d2 = (hits[a].x - hits[b].x) ** 2 + (hits[a].z - hits[b].z) ** 2;
              if (d2 > bestD2) {
                bestD2 = d2;
                P0 = hits[a];
                P1 = hits[b];
              }
            }
          }
        }

        const segLen = Math.hypot(P1.x - P0.x, P1.z - P0.z);
        if (segLen < 1e-6) continue;

        const avgNx = (P0.nx + P1.nx) * 0.5;
        const avgNz = (P0.nz + P1.nz) * 0.5;
        const dotRight = (P1.x - P0.x) * avgNz + (P1.z - P0.z) * -avgNx;
        if (dotRight < 0) {
          const tmp = P0;
          P0 = P1;
          P1 = tmp;
        }

        let list = rowSegments.get(r);
        if (!list) {
          list = [];
          rowSegments.set(r, list);
        }
        list.push({ p0: P0, p1: P1, len: segLen });
      }
    }

    const occupiedGrid = new Map();
    const points = [];

    const hasNearbyPoint = (gridMap, ox, oy, oz, gapSize, gapSq) => {
      const gx = Math.round(ox / gapSize);
      const gy = Math.round(oy / gapSize);
      const gz = Math.round(oz / gapSize);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dz = -1; dz <= 1; dz++) {
            const bucket = gridMap.get(`${gx + dx}|${gy + dy}|${gz + dz}`);
            if (!bucket) continue;
            for (let k = 0; k < bucket.length; k++) {
              const qx = bucket[k][0] - ox;
              const qy = bucket[k][1] - oy;
              const qz = bucket[k][2] - oz;
              if (qx * qx + qy * qy + qz * qz < gapSq) return true;
            }
          }
        }
      }
      return false;
    };

    const insertIntoGrid = (gridMap, ox, oy, oz, gapSize) => {
      const gx = Math.round(ox / gapSize);
      const gy = Math.round(oy / gapSize);
      const gz = Math.round(oz / gapSize);
      const centerKey = `${gx}|${gy}|${gz}`;
      let centerBucket = gridMap.get(centerKey);
      if (!centerBucket) {
        centerBucket = [];
        gridMap.set(centerKey, centerBucket);
      }
      centerBucket.push([ox, oy, oz]);
    };

    const pushPoint = (p) => {
      const nl = Math.hypot(p.nx, p.ny, p.nz);
      if (nl < 1e-6) return false;
      const ux = p.nx / nl;
      const uy = p.ny / nl;
      const uz = p.nz / nl;
      const ox = p.x + ux * normalOffset;
      const oy = p.y + uy * normalOffset;
      const oz = p.z + uz * normalOffset;

      if (hasNearbyPoint(occupiedGrid, ox, oy, oz, minGap, minGapSq)) return false;
      if (isBone && globalGrid && hasNearbyPoint(globalGrid, ox, oy, oz, globalGap, globalGapSq)) {
        return false;
      }

      insertIntoGrid(occupiedGrid, ox, oy, oz, minGap);
      if (globalGrid) {
        insertIntoGrid(globalGrid, ox, oy, oz, globalGap);
      }

      const rgb = sampleTexColor(texSampler, p.u, p.v, origColor);
      points.push({
        x: ox,
        y: oy,
        z: oz,
        nx: ux,
        ny: uy,
        nz: uz,
        r: rgb[0],
        g: rgb[1],
        b: rgb[2],
      });
      return true;
    };

    const stitchAndSampleRows = (segMap, keyFn, sortDesc = true) => {
      const sortedKeys = Array.from(segMap.keys()).sort((a, b) => (sortDesc ? b - a : a - b));
      for (const r of sortedKeys) {
        const segs = segMap.get(r);
        const nSeg = segs.length;
        if (nSeg === 0) continue;

        const outAdj = new Map();
        const inSet = new Set();
        for (let i = 0; i < nSeg; i++) {
          const sk = keyFn(segs[i].p0);
          const ek = keyFn(segs[i].p1);
          let arr = outAdj.get(sk);
          if (!arr) {
            arr = [];
            outAdj.set(sk, arr);
          }
          arr.push(i);
          inSet.add(ek);
        }

        const used = new Uint8Array(nSeg);
        const chains = [];

        const traceFrom = (startIdx) => {
          const chain = [];
          let cur = startIdx;
          while (cur !== -1 && !used[cur]) {
            used[cur] = 1;
            chain.push(segs[cur]);
            const ek = keyFn(segs[cur].p1);
            const nextList = outAdj.get(ek);
            let nextIdx = -1;
            if (nextList) {
              for (let j = 0; j < nextList.length; j++) {
                if (!used[nextList[j]]) {
                  nextIdx = nextList[j];
                  break;
                }
              }
            }
            cur = nextIdx;
          }
          if (chain.length > 0) chains.push(chain);
        };

        for (let i = 0; i < nSeg; i++) {
          if (!used[i] && !inSet.has(keyFn(segs[i].p0))) traceFrom(i);
        }
        for (let i = 0; i < nSeg; i++) {
          if (!used[i]) traceFrom(i);
        }

        for (const chain of chains) {
          let totalLen = 0;
          for (const s of chain) totalLen += s.len;
          if (totalLen < stepCol * 0.45) continue;

          let segIdx = 0;
          let segStartDist = 0;

          for (let d = 0; d <= totalLen + 1e-6; d += stepCol) {
            const targetD = Math.min(d, totalLen);
            while (segIdx < chain.length - 1 && segStartDist + chain[segIdx].len < targetD) {
              segStartDist += chain[segIdx].len;
              segIdx++;
            }
            const seg = chain[segIdx];
            const tLocal = seg.len > 1e-7 ? Math.max(0, Math.min(1, (targetD - segStartDist) / seg.len)) : 0;
            const a = seg.p0;
            const b = seg.p1;
            pushPoint({
              x: a.x + (b.x - a.x) * tLocal,
              y: a.y + (b.y - a.y) * tLocal,
              z: a.z + (b.z - a.z) * tLocal,
              nx: a.nx + (b.nx - a.nx) * tLocal,
              ny: a.ny + (b.ny - a.ny) * tLocal,
              nz: a.nz + (b.nz - a.nz) * tLocal,
              u: a.u + (b.u - a.u) * tLocal,
              v: a.v + (b.v - a.v) * tLocal,
            });
          }
        }
      }
    };

    const ptKeyXZ = (p) => `${Math.round(p.x * 2000)},${Math.round(p.z * 2000)}`;
    const ptKeyXY = (p) => `${Math.round(p.x * 2000)},${Math.round(p.y * 2000)}`;

    stitchAndSampleRows(rowSegments, ptKeyXZ, true);
    stitchAndSampleRows(capRowSegments, ptKeyXY, false);

    if (points.length < 8) {
      const fallbackPts = [];
      for (let i = 0; i < vertCount; i++) {
        fallbackPts.push(getVert(i));
      }
      fallbackPts.sort((a, b) => (Math.abs(b.y - a.y) > stepRow ? b.y - a.y : a.x - b.x));
      for (let i = 0; i < fallbackPts.length; i++) {
        pushPoint(fallbackPts[i]);
      }
    }

    return points;
  }

  function ensurePointCloudBuilt() {
    if (state.pointCloudReady || !state.meshes.length || !state.atlasInfo || !state.meshStateTex) return;

    const meshes = state.meshes;
    const atlas = state.atlasInfo;
    const stateTex = state.meshStateTex;
    const mobile = state.isMobile;
    const globalGrid = new Map();

    let totalTris = 0;
    let totalPoints = 0;

    const sampleOrder = [...meshes].sort((a, b) => Number(a.userData.isBone) - Number(b.userData.isBone));
    for (const mesh of sampleOrder) {
      const sd = mesh.userData.surfData;
      if (!sd) continue;
      totalTris += sd.triCount;
      const pts = sampleMeshContourRows(
        mesh,
        sd,
        mesh.userData.isBone,
        mobile,
        mesh.userData.texSampler || null,
        mesh.userData.origColor || new THREE.Color(0xc2483f),
        {
          suppressGlyphs: mesh.userData.suppressGlyphs,
          sizeScale: mesh.userData.sizeScale,
          globalGrid,
        }
      );
      mesh.userData.sampledPoints = pts;
      totalPoints += pts.length;
    }

    // 1. Merged Depth-Occlusion Geometry for Point Cloud
    const occPositions = new Float32Array(Math.max(3, totalTris * 9));
    const occMeshIds = new Float32Array(Math.max(3, totalTris * 3));
    let occTriCursor = 0;

    for (let mIdx = 0; mIdx < meshes.length; mIdx++) {
      const mesh = meshes[mIdx];
      const sd = mesh.userData.surfData;
      if (!sd || !sd.worldPos || sd.triCount === 0) continue;
      const { worldPos, indexAttr, triCount } = sd;
      for (let t = 0; t < triCount; t++) {
        const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
        const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
        const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;

        const pBase = occTriCursor * 9;
        occPositions[pBase] = worldPos[i0 * 3];
        occPositions[pBase + 1] = worldPos[i0 * 3 + 1];
        occPositions[pBase + 2] = worldPos[i0 * 3 + 2];
        occPositions[pBase + 3] = worldPos[i1 * 3];
        occPositions[pBase + 4] = worldPos[i1 * 3 + 1];
        occPositions[pBase + 5] = worldPos[i1 * 3 + 2];
        occPositions[pBase + 6] = worldPos[i2 * 3];
        occPositions[pBase + 7] = worldPos[i2 * 3 + 1];
        occPositions[pBase + 8] = worldPos[i2 * 3 + 2];

        const idBase = occTriCursor * 3;
        occMeshIds[idBase] = mIdx;
        occMeshIds[idBase + 1] = mIdx;
        occMeshIds[idBase + 2] = mIdx;
        occTriCursor++;
      }
      mesh.userData.surfData = null;
      mesh.userData.texSampler = null;
    }

    const occGeom = new THREE.BufferGeometry();
    occGeom.setAttribute("position", new THREE.BufferAttribute(occPositions.subarray(0, occTriCursor * 9), 3));
    occGeom.setAttribute("aMeshId", new THREE.BufferAttribute(occMeshIds.subarray(0, occTriCursor * 3), 1));

    const occVertexShader = `
      attribute float aMeshId;
      uniform sampler2D uMeshStateTex;
      void main() {
        float vis = texture2D(uMeshStateTex, vec2((aMeshId + 0.5) / 256.0, 0.5)).r;
        if (vis < 0.5) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        mvPos.z -= 0.0038;
        gl_Position = projectionMatrix * mvPos;
      }
    `;

    const occMatSolid = new THREE.ShaderMaterial({
      uniforms: { uMeshStateTex: { value: stateTex } },
      vertexShader: occVertexShader,
      fragmentShader: `void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); }`,
      colorWrite: false,
      depthWrite: true,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: 1.5,
      polygonOffsetUnits: 2.0,
    });

    const occMatWire = new THREE.ShaderMaterial({
      uniforms: { uMeshStateTex: { value: stateTex } },
      vertexShader: occVertexShader,
      fragmentShader: `void main() { gl_FragColor = vec4(0.16, 0.16, 0.19, 1.0); }`,
      wireframe: true,
      depthWrite: true,
      side: THREE.DoubleSide,
    });

    const mergedOccMesh = new THREE.Mesh(occGeom, state.wireframe ? occMatWire : occMatSolid);
    mergedOccMesh.name = "ANATOMY_MERGED_OCCLUDER";
    mergedOccMesh.renderOrder = 1;
    mergedOccMesh.frustumCulled = false;
    mergedOccMesh.userData.occMatSolid = occMatSolid;
    mergedOccMesh.userData.occMatWire = occMatWire;
    state.mergedOccMesh = mergedOccMesh;
    pointsRoot.add(mergedOccMesh);

    // 2. Merged Point-Cloud Geometry for [ASCII] & [NUM] (Ryoji Ikeda)
    const safePts = Math.max(1, totalPoints);
    const positions = new Float32Array(safePts * 3);
    const normals = new Float32Array(safePts * 3);
    const colors = new Float32Array(safePts * 3);
    const meshMeta = new Float32Array(safePts * 4);

    let ptCursor = 0;
    for (let mIdx = 0; mIdx < meshes.length; mIdx++) {
      const mesh = meshes[mIdx];
      const pts = mesh.userData.sampledPoints || [];
      const isBoneFlag = mesh.userData.isBone ? 1.0 : 0.0;
      const toneScale = mesh.userData.toneScale !== undefined ? mesh.userData.toneScale : 1.0;
      const sizeScale = mesh.userData.sizeScale !== undefined ? mesh.userData.sizeScale : 1.0;

      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const i3 = (ptCursor + i) * 3;
        positions[i3] = p.x;
        positions[i3 + 1] = p.y;
        positions[i3 + 2] = p.z;
        normals[i3] = p.nx;
        normals[i3 + 1] = p.ny;
        normals[i3 + 2] = p.nz;
        colors[i3] = p.r;
        colors[i3 + 1] = p.g;
        colors[i3 + 2] = p.b;

        const i4 = (ptCursor + i) * 4;
        meshMeta[i4] = mIdx;
        meshMeta[i4 + 1] = isBoneFlag;
        meshMeta[i4 + 2] = toneScale;
        meshMeta[i4 + 3] = sizeScale;
      }
      ptCursor += pts.length;
      mesh.userData.sampledPoints = null;
    }

    const ptGeom = new THREE.BufferGeometry();
    ptGeom.setAttribute("position", new THREE.BufferAttribute(positions.subarray(0, ptCursor * 3), 3));
    ptGeom.setAttribute("aNormal", new THREE.BufferAttribute(normals.subarray(0, ptCursor * 3), 3));
    ptGeom.setAttribute("aColor", new THREE.BufferAttribute(colors.subarray(0, ptCursor * 3), 3));
    ptGeom.setAttribute("aMeshMeta", new THREE.BufferAttribute(meshMeta.subarray(0, ptCursor * 4), 4));

    const worldSize = mobile ? 0.0050 : 0.0039;
    const h = hostEl.clientHeight || 700;
    const fovRad = (camera.fov * Math.PI) / 180;
    const projScale = h / (2 * Math.tan(fovRad / 2));
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const scriptNum = state.scriptMode === "num" ? 4.0 : 3.0;

    const ptMat = new THREE.ShaderMaterial({
      uniforms: {
        uAtlas: { value: atlas.texture },
        uGridSize: { value: atlas.gridSize },
        uMeshStateTex: { value: stateTex },
        uWorldSize: { value: worldSize },
        uProjectionScale: { value: projScale },
        uDpr: { value: dpr },
        uScriptMode: { value: scriptNum },
        uColorEnabled: { value: state.colorEnabled ? 1.0 : 0.0 },
        uDigitBase: { value: atlas.digitBase || 34 },
        uTick: { value: 0.0 },
      },
      vertexShader: `
        attribute vec3 aNormal;
        attribute vec3 aColor;
        attribute vec4 aMeshMeta;

        uniform sampler2D uMeshStateTex;
        uniform float uWorldSize;
        uniform float uProjectionScale;
        uniform float uDpr;
        uniform float uDigitBase;
        uniform float uTick;

        varying vec3 vColor;
        varying vec4 vMeshState;
        varying float vToneScale;
        varying float vOverdrawAtten;
        varying float vCloseBoost;
        varying float vShade;
        varying float vRim;
        varying float vFacing;
        varying float vDigitIdx;
        varying float vBandTone;

        void main() {
          vec4 mState = texture2D(uMeshStateTex, vec2((aMeshMeta.x + 0.5) / 256.0, 0.5));
          vMeshState = mState;
          if (mState.r < 0.5) {
            gl_PointSize = 0.0;
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            return;
          }

          vec3 N = normalize(normalMatrix * aNormal);
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;

          vec3 V = normalize(-mvPosition.xyz);
          float ndotv = dot(N, V);
          vFacing = ndotv;
          vColor = aColor;
          vToneScale = aMeshMeta.z;

          float dist = max(0.06, -mvPosition.z);
          float angleShrink = mix(0.84, 1.0, smoothstep(0.05, 0.45, ndotv));
          float rawPx = (uWorldSize * aMeshMeta.w * angleShrink * uProjectionScale * uDpr) / dist;
          float ptSize = clamp(rawPx, 1.45 * uDpr, 48.0 * uDpr);
          gl_PointSize = (ndotv < 0.02) ? 0.0 : ptSize;

          vOverdrawAtten = clamp(rawPx / max(ptSize, 0.001), 0.28, 1.0);
          vCloseBoost = mix(1.0, 1.24, smoothstep(6.0 * uDpr, 24.0 * uDpr, rawPx));

          // Dramatic 3/4 Rembrandt Chiaroscuro
          vec3 keyDir = normalize(vec3(-0.56, 0.50, 0.66));
          vec3 fillDir = normalize(vec3(0.68, -0.08, 0.42));
          vec3 H = normalize(keyDir + V);

          float keyDot = dot(N, keyDir);
          float lambert = max(keyDot, 0.0);
          float wrapSoft = pow(clamp((keyDot + 0.16) / 1.16, 0.0, 1.0), 1.75);
          float diff = mix(lambert, wrapSoft, 0.40);
          float spec = pow(max(dot(N, H), 0.0), 22.0) * 0.24;
          float fill = max(dot(N, fillDir), 0.0) * 0.11;
          float rim = pow(1.0 - clamp(ndotv, 0.0, 1.0), 3.0) * 0.26;
          float hemi = mix(0.88, 1.06, smoothstep(0.05, 1.60, position.y));

          float rawShade = clamp((0.03 + diff * 0.86 + fill + spec + rim) * hemi, 0.0, 1.0);
          vRim = rim;
          vShade = pow(rawShade, 1.26);

          // Ryoji Ikeda horizontal telemetry bands & binary/decimal numeric stream
          float band = floor(position.y * 64.0);
          float colCell = floor(position.x * 260.0 + position.z * 260.0);
          float cellHash = fract(sin(dot(vec2(colCell, band), vec2(12.9898, 78.233))) * 43758.5453);
          float bandHash = fract(sin(band * 91.37) * 43758.5453);
          float isLiveBand = step(0.76, bandHash);
          float isBinaryBand = step(0.52, fract(sin(band * 43.17) * 19371.13));
          float rawDigit = isBinaryBand > 0.5
            ? mod(floor(cellHash * 17.0 + isLiveBand * uTick), 2.0)
            : mod(floor(cellHash * 97.0 + isLiveBand * uTick), 10.0);
          vDigitIdx = uDigitBase + rawDigit;
          vBandTone = mix(0.86, 1.08, step(0.48, fract(band * 0.25)));
        }
      `,
      fragmentShader: `
        uniform sampler2D uAtlas;
        uniform float uGridSize;
        uniform float uScriptMode;
        uniform float uColorEnabled;

        varying vec3 vColor;
        varying vec4 vMeshState;
        varying float vToneScale;
        varying float vOverdrawAtten;
        varying float vCloseBoost;
        varying float vShade;
        varying float vRim;
        varying float vFacing;
        varying float vDigitIdx;
        varying float vBandTone;

        void main() {
          float edgeFade = smoothstep(0.02, 0.24, vFacing);
          if (edgeFade <= 0.005) discard;

          float isIkedaNum = step(3.5, uScriptMode);
          float charIdx = isIkedaNum > 0.5
            ? vDigitIdx
            : (1.0 + clamp(floor(vShade * 6.99), 0.0, 6.0));

          if (charIdx < 0.5) discard;

          float col = mod(charIdx, uGridSize);
          float row = floor(charIdx / uGridSize);
          vec2 localCoord = mix(vec2(0.04), vec2(0.96), gl_PointCoord);
          vec2 uv = vec2(
            (col + localCoord.x) / uGridSize,
            (row + localCoord.y) / uGridSize
          );

          float rawGlyph = texture2D(uAtlas, uv).a;
          float glyph = isIkedaNum > 0.5 ? pow(rawGlyph, 0.85) : rawGlyph;
          if (glyph < 0.03) discard;

          float isSelected = step(0.5, vMeshState.g);
          float isHovered = step(0.5, vMeshState.b);
          float isDimmed = step(0.5, vMeshState.a);
          float distAlpha = mix(0.36, 1.0, pow(vOverdrawAtten, 0.72));
          float toneScale = max(0.25, vToneScale);
          float shadeEff = isIkedaNum > 0.5 ? pow(vShade, 1.15) : vShade;

          vec3 outCol;
          float alpha;

          if (uColorEnabled > 0.5) {
            float gray = dot(vColor, vec3(0.299, 0.587, 0.114));
            vec3 mutedRgb = mix(vec3(gray), vColor, 0.66);
            vec3 shadedCol = mutedRgb * mix(0.06, 1.00, shadeEff) * toneScale * vCloseBoost + vec3(vRim * 0.12 * toneScale);
            if (isIkedaNum > 0.5) shadedCol *= vBandTone;

            if (isSelected > 0.5) {
              outCol = mix(shadedCol * 1.18, vec3(0.98), 0.16 + vRim * 0.28);
              alpha = glyph * edgeFade * distAlpha * mix(0.72, 1.0, shadeEff);
            } else if (isDimmed > 0.5) {
              outCol = shadedCol * 0.28;
              alpha = glyph * edgeFade * distAlpha * mix(0.14, 0.46, shadeEff);
            } else if (isHovered > 0.5) {
              outCol = shadedCol * 1.12 + vec3(vRim * 0.16);
              alpha = glyph * edgeFade * distAlpha * mix(0.52, 0.98, shadeEff);
            } else {
              outCol = shadedCol;
              alpha = glyph * edgeFade * distAlpha * mix(0.18, 0.98, smoothstep(0.0, 0.82, shadeEff)) * mix(0.45, 1.0, toneScale);
            }
          } else {
            vec3 monoTone = isIkedaNum > 0.5 ? vec3(1.0) : vec3(0.97, 0.98, 1.0);
            float cadence = isIkedaNum > 0.5 ? vBandTone : 1.0;

            if (isSelected > 0.5) {
              float selLum = mix(0.32, 1.00, clamp(shadeEff * 1.18 + vRim * 0.38, 0.0, 1.0)) * vCloseBoost;
              outCol = monoTone * selLum;
              alpha = glyph * edgeFade * distAlpha * mix(0.72, 1.0, shadeEff);
            } else if (isHovered > 0.5) {
              float hovLum = mix(0.14, 0.98, clamp(shadeEff * 1.10 + vRim * 0.24, 0.0, 1.0)) * toneScale * vCloseBoost * cadence;
              outCol = monoTone * hovLum;
              alpha = glyph * edgeFade * distAlpha * mix(0.44, 0.98, shadeEff);
            } else if (isDimmed > 0.5) {
              outCol = monoTone * (mix(0.03, 0.22, shadeEff) * toneScale);
              alpha = glyph * edgeFade * distAlpha * mix(0.14, 0.46, shadeEff);
            } else {
              outCol = monoTone * (mix(0.04, 1.00, shadeEff) * toneScale * vCloseBoost * cadence);
              alpha = glyph * edgeFade * distAlpha * mix(0.16, 0.98, smoothstep(0.0, 0.82, shadeEff)) * mix(0.45, 1.0, toneScale);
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

    const mergedPoints = new THREE.Points(ptGeom, ptMat);
    mergedPoints.name = "ANATOMY_MERGED_GLYPHS";
    mergedPoints.renderOrder = 2;
    mergedPoints.frustumCulled = false;
    state.mergedPoints = mergedPoints;
    pointsRoot.add(mergedPoints);

    state.totalPointCount = ptCursor;
    state.pointCloudReady = true;
    resizeRenderer();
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
          vec3 keyDir = normalize(vec3(-0.36, 0.48, 0.80));
          vec3 fillDir = normalize(vec3(0.58, 0.16, 0.65));
          vec3 backDir = normalize(vec3(0.20, 0.45, -0.82));

          float lambert = max(dot(N, keyDir), 0.0);
          float wrap = clamp(dot(N, keyDir) * 0.5 + 0.5, 0.0, 1.0);
          float keyDiff = mix(lambert, wrap * wrap, 0.58);
          float fillDiff = max(dot(N, fillDir), 0.0) * 0.26;
          float backDiff = max(dot(N, backDir), 0.0) * 0.14;
          vec3 H = normalize(keyDir + V);
          float spec = pow(max(dot(N, H), 0.0), 26.0) * 0.10;
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.6);
          float lightScalar = pow(clamp(0.18 + keyDiff * 0.66 + fillDiff + backDiff, 0.0, 1.0), 0.96);

          vec3 col;
          if (uColorEnabled > 0.5) {
            vec3 texRgb = uHasOrigTex > 0.5 ? texture2D(uOrigTex, vUv).rgb : uOrigColor;
            float g = dot(texRgb, vec3(0.299, 0.587, 0.114));
            vec3 mutedRgb = mix(vec3(g), texRgb, 0.68);
            col = mutedRgb * lightScalar + vec3(spec * 0.7);
            if (uSelected > 0.5) col = col * 1.18 + vec3(0.22 * fresnel);
            else if (uDimmed > 0.5) col *= 0.30;
            else if (uHovered > 0.5) col = col * 1.10 + vec3(0.12 * fresnel);
          } else {
            float baseTone = uIsBone > 0.5 ? 0.66 : 0.78;
            if (uSelected > 0.5) baseTone = 0.92;
            else if (uHovered > 0.5) baseTone = 0.84;
            else if (uDimmed > 0.5) baseTone *= 0.32;
            float v = 0.08 + baseTone * lightScalar + spec * (uSelected > 0.5 ? 0.8 : 0.35) + (uSelected > 0.5 ? 0.22 : 0.10) * fresnel;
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
    if (state.phraseTex) {
      state.phraseTex.dispose();
      state.phraseTex = null;
    }
    if (state.meshStateTex) {
      state.meshStateTex.dispose();
      state.meshStateTex = null;
      state.meshStateData = null;
    }
    if (state.mergedTypoMesh) {
      if (state.mergedTypoMesh.geometry) state.mergedTypoMesh.geometry.dispose();
      if (state.mergedTypoMesh.material) state.mergedTypoMesh.material.dispose();
      state.mergedTypoMesh = null;
    }
    if (state.mergedOccMesh) {
      const m = state.mergedOccMesh;
      if (m.userData.occMatSolid) m.userData.occMatSolid.dispose();
      if (m.userData.occMatWire) m.userData.occMatWire.dispose();
      if (m.geometry) m.geometry.dispose();
      state.mergedOccMesh = null;
    }
    if (state.mergedPoints) {
      if (state.mergedPoints.geometry) state.mergedPoints.geometry.dispose();
      if (state.mergedPoints.material) state.mergedPoints.material.dispose();
      state.mergedPoints = null;
    }
    state.pointCloudReady = false;
    state.totalPointCount = 0;

    while (pointsRoot.children.length > 0) {
      const child = pointsRoot.children[0];
      pointsRoot.remove(child);
    }
    while (modelRoot.children.length > 0) {
      modelRoot.remove(modelRoot.children[0]);
    }
  }

  function rebuildAllGlyphIndices() {
    if (!state.meshes.length || !state.mergedTypoMesh) return;
    if (state.atlasInfo && state.atlasInfo.texture) {
      state.atlasInfo.texture.dispose();
    }
    if (state.phraseTex) {
      state.phraseTex.dispose();
    }
    const atlas = buildGlyphAtlas(state.meshes);
    state.atlasInfo = atlas;
    const phraseTex = buildPhraseTexture(state.meshes, atlas);
    state.phraseTex = phraseTex;

    const u = state.mergedTypoMesh.material.uniforms;
    u.uAtlas.value = atlas.texture;
    u.uGridSize.value = atlas.gridSize;
    u.uPhraseTex.value = phraseTex;

    if (state.mergedPoints && state.mergedPoints.material && state.mergedPoints.material.uniforms) {
      const pu = state.mergedPoints.material.uniforms;
      pu.uAtlas.value = atlas.texture;
      pu.uGridSize.value = atlas.gridSize;
      pu.uDigitBase.value = atlas.digitBase || 34;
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
    let skullMesh = null;
    rootObj.traverse((child) => {
      if (!child.isMesh || child.userData.nonInteractive) return;
      if (!child.name) child.name = `Mesh_${rawMeshes.length + 1}`;
      const origMat = Array.isArray(child.material) ? child.material[0] : child.material;
      const isBone = isBoneOrNonMuscle(child.name, origMat ? origMat.name : "");
      const isHead = HEAD_REGION_RE.test(child.name);
      const isFacialMuscle = FACIAL_MUSCLE_RE.test(child.name);
      const suppressGlyphs = SUPPRESS_GLYPH_RE.test(child.name);

      let toneScale = isBone ? 0.78 : 1.0;
      if (suppressGlyphs) toneScale = 0.0;
      else if (/^eyes$/i.test(child.name)) toneScale = 0.56;
      else if (/^orbicularis_oris$/i.test(child.name)) toneScale = 0.82;
      else if (/^orbicularis_oculi$/i.test(child.name)) toneScale = 0.90;

      child.userData.isBone = isBone;
      child.userData.isHead = isHead;
      child.userData.isFacialMuscle = isFacialMuscle;
      child.userData.suppressGlyphs = suppressGlyphs;
      child.userData.toneScale = toneScale;
      child.userData.densityScale = isHead ? 1.14 : 1.0;
      child.userData.sizeScale = isHead ? 0.84 : 1.0;
      child.userData.origMat = origMat;
      child.userData.meshViewMat = createSolidMeshViewMaterial(child, origMat);
      child.material = child.userData.meshViewMat;
      child.userData.meshIndex = rawMeshes.length;
      child.layers.set(1);
      if (/^skull$/i.test(child.name)) skullMesh = child;
      rawMeshes.push(child);
    });

    let headCenter = null;
    if (skullMesh) {
      const skullBox = new THREE.Box3().setFromObject(skullMesh);
      if (!skullBox.isEmpty()) {
        const sc = new THREE.Vector3();
        const ss = new THREE.Vector3();
        skullBox.getCenter(sc);
        skullBox.getSize(ss);
        headCenter = new THREE.Vector3(sc.x, sc.y - ss.y * 0.06, sc.z + ss.z * 0.06);
      }
    }

    state.meshes = rawMeshes;
    const atlas = buildGlyphAtlas(rawMeshes);
    state.atlasInfo = atlas;
    const phraseTex = buildPhraseTexture(rawMeshes, atlas);
    state.phraseTex = phraseTex;

    const mobile = isMobileViewport();
    state.isMobile = mobile;
    let totalTris = 0;

    for (const mesh of rawMeshes) {
      const surf = extractMeshWorldData(mesh, {
        isHead: mesh.userData.isHead,
        isFacialMuscle: mesh.userData.isFacialMuscle,
        isMouth: /^orbicularis_oris$/i.test(mesh.name),
        headCenter,
      });
      mesh.userData.surfData = surf;
      totalTris += surf.triCount;

      const origMat = mesh.userData.origMat;
      const origMap = origMat && origMat.map ? origMat.map : null;
      mesh.userData.origColor = origMat && origMat.color ? origMat.color : new THREE.Color(0xc2483f);
      mesh.userData.texSampler = origMap ? getTextureSampler(origMap) : null;
    }

    state.totalPointCount = totalTris * 3;
    buildMergedTypoMesh(rawMeshes, totalTris, atlas, phraseTex, mobile);

    state.selectedMesh = null;
    state.hoveredMesh = null;
    state.hiddenMeshes.clear();
    state.isIsolated = false;

    if (modelStatusEl) {
      modelStatusEl.textContent = label;
      modelStatusEl.classList.toggle("is-live", isLiveModel);
    }
    if (meshCounterEl) {
      meshCounterEl.textContent = `${state.meshes.length} MESH · GPU MICRO`;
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
    const targetDist = Math.min(curDist, Math.max(0.65, maxDim * 2.4));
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
    num: "NUM (IKEDA)",
  };

  function applyVisualState() {
    const hasSel = Boolean(state.selectedMesh);
    const isTypo = state.renderMode === "typo";
    const isColor = state.colorEnabled;
    const usePoints = isTypo && isPointCloudScript(state.scriptMode);
    const scriptNum =
      state.scriptMode === "hanja" ? 1.0 :
      state.scriptMode === "eng" ? 2.0 :
      state.scriptMode === "ascii" ? 3.0 :
      state.scriptMode === "num" ? 4.0 : 0.0;

    if (usePoints && !state.pointCloudReady && state.meshes.length > 0) {
      ensurePointCloudBuilt();
    }

    if (layoutEl) {
      layoutEl.classList.toggle("has-selection", hasSel);
    }

    const stateData = state.meshStateData;
    const stateTex = state.meshStateTex;

    for (let i = 0; i < state.meshes.length; i++) {
      const mesh = state.meshes[i];
      const isSelected = mesh === state.selectedMesh;
      const isHovered = mesh === state.hoveredMesh;
      const isHidden = state.hiddenMeshes.has(mesh.name);

      if (state.isIsolated && state.selectedMesh) {
        mesh.visible = isSelected;
      } else {
        mesh.visible = !isHidden;
      }

      if (stateData && i < 256) {
        const b = i * 4;
        stateData[b] = mesh.visible ? 255 : 0;
        stateData[b + 1] = isSelected ? 255 : 0;
        stateData[b + 2] = isHovered ? 255 : 0;
        stateData[b + 3] = hasSel && !isSelected ? 255 : 0;
      }

      if (isTypo) {
        mesh.layers.set(1);
      } else {
        mesh.layers.set(0);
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
    }

    if (stateTex) {
      stateTex.needsUpdate = true;
    }

    if (state.mergedTypoMesh) {
      state.mergedTypoMesh.visible = isTypo && !usePoints;
      state.mergedTypoMesh.material.wireframe = state.wireframe;
      const u = state.mergedTypoMesh.material.uniforms;
      u.uScriptMode.value = scriptNum;
      u.uColorEnabled.value = isColor ? 1.0 : 0.0;
    }

    if (state.mergedOccMesh) {
      state.mergedOccMesh.visible = usePoints;
      state.mergedOccMesh.material = state.wireframe
        ? state.mergedOccMesh.userData.occMatWire
        : state.mergedOccMesh.userData.occMatSolid;
    }

    if (state.mergedPoints) {
      state.mergedPoints.visible = usePoints;
      const pu = state.mergedPoints.material.uniforms;
      pu.uScriptMode.value = scriptNum;
      pu.uColorEnabled.value = isColor ? 1.0 : 0.0;
    }

    if (meshCounterEl && state.meshes.length > 0) {
      meshCounterEl.textContent = usePoints
        ? `${state.meshes.length} MESH · ${Math.round(state.totalPointCount / 1000)}K PT`
        : `${state.meshes.length} MESH · GPU MICRO`;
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
      btnColor.textContent = "COLOR";
    }
    if (toneBadgeEl) {
      const modeDesc = isTypo ? `TYPO (${SCRIPT_LABEL_MAP[state.scriptMode] || "한글"})` : "MESH";
      toneBadgeEl.textContent = `${modeDesc} · ${isColor ? "COLOR" : "MONO"}`;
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

  function setPanelOpen(open) {
    state.panelOpen = Boolean(open);
    if (layoutEl) {
      layoutEl.classList.toggle("panel-open", state.panelOpen);
    }
    if (btnPanelToggle) {
      btnPanelToggle.classList.toggle("active", state.panelOpen);
      btnPanelToggle.setAttribute("aria-expanded", state.panelOpen ? "true" : "false");
    }
    resizeRenderer();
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

    if (mesh) {
      setPanelOpen(true);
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
    setPanelOpen(false);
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
    const hits = raycaster.intersectObjects(modelRoot.children, true);
    for (let i = 0; i < hits.length; i++) {
      const obj = hits[i].object;
      if (obj.isMesh && obj.visible) return obj;
    }
    return null;
  }

  renderer.domElement.addEventListener("pointerdown", (ev) => {
    isPointerDragging = true;
    pointerDownPos = { x: ev.clientX, y: ev.clientY };
  });

  window.addEventListener("pointerup", () => {
    isPointerDragging = false;
  });

  renderer.domElement.addEventListener("pointermove", (ev) => {
    if (isPointerDragging || state.meshes.length === 0) return;
    const now = performance.now();
    if (now - lastHoverCheckTime < 32) return;
    lastHoverCheckTime = now;

    const hit = raycastFromEvent(ev);
    if (hit !== state.hoveredMesh) {
      state.hoveredMesh = hit;
      renderer.domElement.style.cursor = hit ? "pointer" : "grab";
      applyVisualState();
    }
  });

  renderer.domElement.addEventListener("pointerup", (ev) => {
    isPointerDragging = false;
    if (state.meshes.length === 0) return;
    const dist = Math.hypot(ev.clientX - pointerDownPos.x, ev.clientY - pointerDownPos.y);
    if (dist > 6) return;
    const hit = raycastFromEvent(ev);
    if (hit) {
      selectMesh(hit, { focus: true, scrollMobile: true });
    } else if (state.selectedMesh || state.panelOpen) {
      selectMesh(null, { focus: false, scrollMobile: false });
      setPanelOpen(false);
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
  if (btnPanelToggle) {
    btnPanelToggle.addEventListener("click", () => {
      setPanelOpen(!state.panelOpen);
    });
  }
  if (btnPanelClose) {
    btnPanelClose.addEventListener("click", () => {
      selectMesh(null, { focus: false, scrollMobile: false });
      setPanelOpen(false);
    });
  }
  if (sheetBackdropEl) {
    sheetBackdropEl.addEventListener("click", () => {
      selectMesh(null, { focus: false, scrollMobile: false });
      setPanelOpen(false);
    });
  }
  if (panelEl) {
    panelEl.addEventListener("transitionend", resizeRenderer);
  }
  window.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && state.panelOpen) {
      selectMesh(null, { focus: false, scrollMobile: false });
      setPanelOpen(false);
    }
  });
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
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    renderer.setPixelRatio(dpr);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);

    if (state.mergedPoints && state.mergedPoints.material && state.mergedPoints.material.uniforms) {
      const fovRad = (camera.fov * Math.PI) / 180;
      const projScale = h / (2 * Math.tan(fovRad / 2));
      state.mergedPoints.material.uniforms.uProjectionScale.value = projScale;
      state.mergedPoints.material.uniforms.uDpr.value = dpr;
    }
  }

  window.resizeAnatomy3dViewer = resizeRenderer;
  window.addEventListener("resize", resizeRenderer);
  if (typeof ResizeObserver !== "undefined") {
    new ResizeObserver(resizeRenderer).observe(hostEl);
  }
  resizeRenderer();

  let perfFrameCount = 0;
  let perfLastSample = performance.now();
  window.__avPerf = { fps: 0, drawCalls: 0, points: 0, meshes: 0 };

  function animate() {
    requestAnimationFrame(animate);
    const parentSec = hostEl.closest(".section");
    if (parentSec && !parentSec.classList.contains("active")) return;

    if (state.camAnim) {
      camera.position.lerp(state.camAnim.pos, 0.14);
      controls.target.lerp(state.camAnim.target, 0.14);
      if (
        camera.position.distanceTo(state.camAnim.pos) < 0.004 &&
        controls.target.distanceTo(state.camAnim.target) < 0.004
      ) {
        camera.position.copy(state.camAnim.pos);
        controls.target.copy(state.camAnim.target);
        state.camAnim = null;
      }
    }

    if (state.mergedPoints && state.mergedPoints.visible && state.scriptMode === "num") {
      state.mergedPoints.material.uniforms.uTick.value = Math.floor(performance.now() / 220) % 1000;
    }

    controls.update();
    renderer.render(scene, camera);

    perfFrameCount++;
    const now = performance.now();
    const elapsed = now - perfLastSample;
    if (elapsed >= 450) {
      const fps = Math.round((perfFrameCount * 1000) / elapsed);
      const drawCalls = renderer.info.render.calls;
      window.__avPerf.fps = fps;
      window.__avPerf.drawCalls = drawCalls;
      window.__avPerf.points = state.totalPointCount;
      window.__avPerf.meshes = state.meshes.length;
      hostEl.dataset.fps = String(fps);
      hostEl.dataset.drawCalls = String(drawCalls);
      hostEl.dataset.points = String(state.totalPointCount);
      perfFrameCount = 0;
      perfLastSample = now;
    }
  }
  animate();

  (async () => {
    if (document.fonts && document.fonts.load) {
      await Promise.race([
        Promise.allSettled([
          document.fonts.load('300 48px "IBM Plex Sans KR"', "큰가슴근복장뼈머리뼈어깨세모근등세모근배곧은근"),
          document.fonts.load('400 48px "IBM Plex Mono"', "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-=+*#%@"),
        ]),
        new Promise((r) => setTimeout(r, 1200)),
      ]);
    }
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
