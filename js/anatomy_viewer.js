import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { createAnatomyAudioEngine } from "./anatomy_audio.js?v=6";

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
const CACHE_DB_NAME = "bc7800_anatomy_cache_v1";
const CACHE_STORE_NAME = "bundles";
const CACHE_SCHEMA_VERSION = "v36";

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
  sternohyoid: { ko: "복장목뿔근", hanja: "흉골설골근", en: "STERNOHYOID" },
  omohyoid: { ko: "어깨목뿔근", hanja: "견갑설골근", en: "OMOHYOID" },
  thyrohyoid: { ko: "방패목뿔근", hanja: "갑상설골근", en: "THYROHYOID" },
  sternothyroid: { ko: "복장방패근", hanja: "흉골갑상근", en: "STERNOTHYROID" },
  scalene: { ko: "목갈비근", hanja: "사각근", en: "SCALENE" },
  abductor_pollicis_longus: { ko: "긴엄지벌림근", hanja: "장무지외전근", en: "ABDUCTOR POLLICIS LONGUS" },
  abductor_pollicis_brevis: { ko: "짧은엄지벌림근", hanja: "단무지외전근", en: "ABDUCTOR POLLICIS BREVIS" },
  extensor_pollicis_longus: { ko: "긴엄지폄근", hanja: "장무지신근", en: "EXTENSOR POLLICIS LONGUS" },
  extensor_pollicis_brevis: { ko: "짧은엄지폄근", hanja: "단무지신근", en: "EXTENSOR POLLICIS BREVIS" },
  flexor_pollicis_longus: { ko: "긴엄지굽힘근", hanja: "장무지굴근", en: "FLEXOR POLLICIS LONGUS" },
  flexor_digitorum: { ko: "손가락굽힘근", hanja: "지굴근", en: "FLEXOR DIGITORUM" },
  extensor_carpi_ulnaris: { ko: "자쪽손목폄근", hanja: "척측수근신근", en: "EXTENSOR CARPI ULNARIS" },
  palmaris_longus: { ko: "긴손바닥근", hanja: "장장근", en: "PALMARIS LONGUS" },
  anconeus: { ko: "팔꿈치근", hanja: "주근", en: "ANCONEUS" },
  supinator: { ko: "손뒤침근", hanja: "회외근", en: "SUPINATOR" },
  pronator_quadratus: { ko: "네모엎침근", hanja: "방형회내근", en: "PRONATOR QUADRATUS" },
  adductor_brevis: { ko: "짧은모음근", hanja: "단내전근", en: "ADDUCTOR BREVIS" },
  vastus_intermedius: { ko: "중간넓은근", hanja: "중간광근", en: "VASTUS INTERMEDIUS" },
  tibialis_posterior: { ko: "뒤정강근", hanja: "후경골근", en: "TIBIALIS POSTERIOR" },
  fibularis_brevis: { ko: "짧은종아리근", hanja: "단비골근", en: "FIBULARIS BREVIS" },
  peroneus_brevis: { ko: "짧은종아리근", hanja: "단비골근", en: "PERONEUS BREVIS" },
  popliteus: { ko: "오금근", hanja: "슬와근", en: "POPLITEUS" },
  flexor_hallucis: { ko: "엄지발가락굽힘근", hanja: "무지굴근", en: "FLEXOR HALLUCIS" },
  extensor_hallucis: { ko: "엄지발가락폄근", hanja: "무지신근", en: "EXTENSOR HALLUCIS" },
  quadratus_lumborum: { ko: "허리네모근", hanja: "요방형근", en: "QUADRATUS LUMBORUM" },
  quadratus_femoris: { ko: "넙다리네모근", hanja: "대퇴방형근", en: "QUADRATUS FEMORIS" },
  iliacus: { ko: "엉덩근", hanja: "장골근", en: "ILIACUS" },
  psoas: { ko: "허리근", hanja: "요근", en: "PSOAS" },
  gluteus_minimus: { ko: "작은볼기근", hanja: "소둔근", en: "GLUTEUS MINIMUS" },
  obturator: { ko: "폐쇄근", hanja: "폐쇄근", en: "OBTURATOR" },
  intercostal: { ko: "갈비사이근", hanja: "늑간근", en: "INTERCOSTAL" },
  transversus_abdominis: { ko: "배가로근", hanja: "복횡근", en: "TRANSVERSUS ABDOMINIS" },
  interossei: { ko: "뼈사이근", hanja: "골간근", en: "INTEROSSEI" },
  lumbrical: { ko: "벌레근", hanja: "충양근", en: "LUMBRICAL" },
  abductor_digiti_minimi: { ko: "새끼벌림근", hanja: "소지외전근", en: "ABDUCTOR DIGITI MINIMI" },
  opponens_pollicis: { ko: "엄지맞섬근", hanja: "무지대립근", en: "OPPONENS POLLICIS" },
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
  renderMode: "typo",    // "typo" (halftone variable-weight point-cloud sculpture) | "mesh"
  scriptMode: "eng",     // "eng" (default) | "ko" | "hanja" | "ascii" | "num"
  colorEnabled: false,   // false (default strict monochrome) | true
  invertMode: document.documentElement.dataset.theme === "light",     // false (DARK #000000) | true (LIGHT #F6F6F6)
  flowEnabled: false,    // false | true (Ryoji Ikeda GPU micro-text flow)
  audioEnabled: true,    // true | false (Ryoji Ikeda Sub-Bass Web Audio synth, unlocks on first gesture)
  reelAnim: null,        // Shift+V 10s 9:16 Instagram Reel cinematic sweep
  mountFadeStartTs: 0,   // Smooth initial fade-in timestamp
  contextLost: false,    // WebGL context-lost guard
  flowMix: 0.0,          // Smooth 0->1 water-flow blend (0.6s ramp)
  flowTime: 0.0,         // Continuous water-flow phase clock
  lastFlowTs: 0,         // Last timestamp for flow dt
  panelOpen: false,      // false (gallery-first full stage) | true (drawer / bottom sheet)
  atlasInfo: null,       // { tex, gridSize, charMap, digitBase, chars }
  phraseData: null,      // Uint8Array(64 * 256 * 4)
  phraseTex: null,       // THREE.DataTexture(64 x 256)
  mergedPoints: null,    // single draw-call THREE.Points
  mergedOccMesh: null,   // single draw-call depth occlusion mesh
  meshStateData: null,   // Uint8Array(256 * 4)
  meshStateTex: null,    // THREE.DataTexture(256 x 1)
  totalPointCount: 0,
  loadedSourceKey: null,
  mountedFromCache: false,
  mountedDbSig: null,
  hasMountedPointCloud: false,
  activeCacheKey: null,
  activeWorker: null,
  activeWorkerJobId: 0,
  camAnim: null,
  introAnim: null,
  hasPlayedIntro: false,
  defaultCamPos: new THREE.Vector3(0, 1.26, 1.70),
  defaultTarget: new THREE.Vector3(0, 1.21, 0),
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
  const bootStartTs = performance.now();
  window.__avBootTiming = { start: bootStartTs };
  let fontsReadyPromise = Promise.resolve();
  let dbReadyPromise = Promise.resolve();

  const layoutEl = hostEl.closest(".av-layout");
  const modelStatusEl = document.getElementById("av-model-status");

  // --- MONOCHROME BOOT LOADING GRAPH OVERLAY ---
  const LOADER_BAR_COUNT = 24;
  const LOADER_BAR_PROFILE = Array.from({ length: LOADER_BAR_COUNT }, (_, i) => {
    const t = i / (LOADER_BAR_COUNT - 1);
    const wave = 0.32 + 0.56 * Math.sin(t * Math.PI * 0.85 + 0.25) + 0.12 * Math.sin(i * 1.9);
    return Math.max(0.22, Math.min(1.0, wave));
  });

  let bootLoaderEl = null;
  let loaderPctEl = null;
  let loaderFillEl = null;
  let loaderStageEl = null;
  let loaderBarEls = [];
  let loaderStepEls = [];
  const bootLoaderState = {
    targetPct: 6,
    displayPct: 0,
    done: false,
    rafId: 0,
    pendingFinish: false,
  };

  function ensureBootLoader() {
    if (bootLoaderEl) return bootLoaderEl;
    const stageShell = hostEl.parentElement;
    if (!stageShell) return null;
    hostEl.classList.add("av-canvas-booting");
    const el = document.createElement("div");
    el.id = "av-boot-loader";
    el.className = "av-boot-loader";
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    el.innerHTML = `
      <div class="av-loader-card">
        <div class="av-loader-head">
          <span class="av-loader-title">LOADING 3D SCULPTURE // 모델 로딩</span>
          <span class="av-loader-pct" id="av-loader-pct">000%</span>
        </div>
        <div class="av-loader-graph" id="av-loader-graph" aria-hidden="true">
          ${Array.from({ length: LOADER_BAR_COUNT }, () => '<span class="av-loader-bar"></span>').join("")}
        </div>
        <div class="av-loader-track"><div class="av-loader-fill" id="av-loader-fill"></div></div>
        <div class="av-loader-steps" id="av-loader-steps">
          <span data-step="0" class="is-active">01 CACHE</span>
          <span data-step="1">02 FETCH</span>
          <span data-step="2">03 BUILD</span>
          <span data-step="3">04 MOUNT</span>
        </div>
        <div class="av-loader-foot">
          <span id="av-loader-stage">초기화 중 · INITIALIZING</span>
          <span>anatomic boy</span>
        </div>
      </div>
    `;
    stageShell.appendChild(el);
    bootLoaderEl = el;
    loaderPctEl = el.querySelector("#av-loader-pct");
    loaderFillEl = el.querySelector("#av-loader-fill");
    loaderStageEl = el.querySelector("#av-loader-stage");
    loaderBarEls = Array.from(el.querySelectorAll(".av-loader-bar"));
    loaderStepEls = Array.from(el.querySelectorAll("#av-loader-steps span"));
    tickBootLoader();
    return el;
  }

  function renderBootLoaderVisual(pct) {
    const clamped = Math.max(0, Math.min(100, pct));
    const rounded = Math.round(clamped);
    if (loaderPctEl) loaderPctEl.textContent = `${String(rounded).padStart(3, "0")}%`;
    if (loaderFillEl) loaderFillEl.style.width = `${clamped.toFixed(1)}%`;
    const activeBars = Math.round((clamped / 100) * LOADER_BAR_COUNT);
    for (let i = 0; i < loaderBarEls.length; i++) {
      const bar = loaderBarEls[i];
      const filled = i < activeBars;
      const isHead = i === activeBars && rounded < 100;
      bar.classList.toggle("is-filled", filled);
      bar.classList.toggle("is-head", isHead);
      const scale = filled ? LOADER_BAR_PROFILE[i] : isHead ? LOADER_BAR_PROFILE[i] * 0.55 : 0.16;
      bar.style.transform = `scaleY(${scale.toFixed(3)})`;
    }
    const stepIdx = clamped >= 95 ? 3 : clamped >= 74 ? 2 : clamped >= 22 ? 1 : 0;
    for (let i = 0; i < loaderStepEls.length; i++) {
      loaderStepEls[i].classList.toggle("is-active", i <= stepIdx);
    }
  }

  function tickBootLoader() {
    if (bootLoaderState.done) return;
    const diff = bootLoaderState.targetPct - bootLoaderState.displayPct;
    const speed = bootLoaderState.pendingFinish ? 0.24 : 0.14;
    if (Math.abs(diff) < 0.35) {
      bootLoaderState.displayPct = bootLoaderState.targetPct;
    } else {
      bootLoaderState.displayPct += diff * speed;
    }
    renderBootLoaderVisual(bootLoaderState.displayPct);

    if (bootLoaderState.pendingFinish && bootLoaderState.displayPct >= 99.4) {
      bootLoaderState.displayPct = 100;
      renderBootLoaderVisual(100);
      bootLoaderState.done = true;
      if (bootLoaderEl) bootLoaderEl.classList.add("is-done");
      hostEl.classList.remove("av-canvas-booting");
      return;
    }
    bootLoaderState.rafId = requestAnimationFrame(tickBootLoader);
  }

  function setBootProgress(pct, stageText) {
    if (bootLoaderState.done) return;
    ensureBootLoader();
    if (typeof pct === "number" && pct > bootLoaderState.targetPct) {
      bootLoaderState.targetPct = Math.min(99, pct);
    }
    if (stageText && loaderStageEl) {
      loaderStageEl.textContent = stageText;
    }
  }

  function finishBootLoader() {
    if (bootLoaderState.done) return;
    ensureBootLoader();
    bootLoaderState.targetPct = 100;
    bootLoaderState.pendingFinish = true;
    if (loaderStageEl) loaderStageEl.textContent = "렌더 준비 완료 · READY";
  }

  function hideBootLoaderImmediate() {
    bootLoaderState.done = true;
    if (bootLoaderState.rafId) cancelAnimationFrame(bootLoaderState.rafId);
    if (bootLoaderEl) bootLoaderEl.classList.add("is-done");
    hostEl.classList.remove("av-canvas-booting");
  }

  ensureBootLoader();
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
  const btnInvert = document.getElementById("btn-av-invert");
  const btnFlow = document.getElementById("btn-av-flow");
  const btnAudio = document.getElementById("btn-av-audio");
  const audioEngine = createAnatomyAudioEngine(true);
  let promoRec = null;
  let prevCamAzimuth = null;
  let prevCamPolar = null;
  let prevAudioFrameTs = performance.now();

  const guideBarEl = document.getElementById("av-guide-bar");
  const guideTextEl = document.getElementById("av-guide-text");
  const soundHintEl = document.getElementById("av-sound-hint");
  let audioUnlocked = false;

  const isTouchDevice =
    (typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches) ||
    "ontouchstart" in window ||
    window.innerWidth <= 768;
  if (guideTextEl) {
    guideTextEl.textContent = isTouchDevice
      ? "드래그 회전 · 두 손가락 확대 · 탭 근육 선택"
      : "DRAG 회전 · SCROLL 확대 · CLICK 근육 정보";
  }

  function syncSoundHint() {
    if (!soundHintEl) return;
    soundHintEl.hidden = audioUnlocked || !state.audioEnabled;
  }
  syncSoundHint();

  function markGuideInteracted() {
    if (guideBarEl && !guideBarEl.classList.contains("is-interacted")) {
      guideBarEl.classList.add("is-interacted");
    }
  }

  // Global gesture unlock for Autoplay Policy (removes listeners only after AudioContext actually runs)
  const removeUnlockListeners = () => {
    window.removeEventListener("pointerdown", unlockAudioOnce, true);
    window.removeEventListener("touchstart", unlockAudioOnce, true);
    window.removeEventListener("wheel", unlockAudioOnce, true);
    window.removeEventListener("keydown", unlockAudioOnce, true);
  };
  const onAudioUnlocked = () => {
    audioUnlocked = true;
    removeUnlockListeners();
    syncSoundHint();
  };
  const unlockAudioOnce = () => {
    if (!state.audioEnabled) {
      removeUnlockListeners();
      syncSoundHint();
      return;
    }
    try {
      audioEngine.unlockFromGesture(onAudioUnlocked);
    } catch (err) {
      console.warn("[ANATOMY AUDIO] Gesture unlock failed:", err);
      removeUnlockListeners();
    }
  };
  window.addEventListener("pointerdown", unlockAudioOnce, { capture: true, passive: true });
  window.addEventListener("touchstart", unlockAudioOnce, { capture: true, passive: true });
  window.addEventListener("wheel", unlockAudioOnce, { capture: true, passive: true });
  window.addEventListener("keydown", unlockAudioOnce, { capture: true, passive: true });

  function getMeshAudioSpatial(mesh) {
    if (!mesh) return { normY: 0.5, pan: 0, pointCount: 8000 };
    let box = new THREE.Box3().setFromObject(mesh);
    if (box.isEmpty() && mesh.userData && mesh.userData.cachedBox && !mesh.userData.cachedBox.isEmpty()) {
      box = mesh.userData.cachedBox;
    }
    const c = new THREE.Vector3(0, 0.9, 0);
    if (!box.isEmpty()) box.getCenter(c);
    const normY = Math.max(0, Math.min(1, c.y / 1.8));
    const ndc = c.clone().project(camera);
    const pan = Math.max(-0.85, Math.min(0.85, Number.isFinite(ndc.x) ? ndc.x : 0));
    const pointCount = (mesh.userData && mesh.userData.pointCount) || 8000;
    return { normY, pan, pointCount };
  }
  const btnIsolate = document.getElementById("btn-av-isolate");
  const btnHide = document.getElementById("btn-av-hide");
  const btnReset = document.getElementById("btn-av-reset");
  const btnWireframe = document.getElementById("btn-av-wireframe");
  const btnAutoRotate = document.getElementById("btn-av-autorotate");
  const btnPanelToggle = document.getElementById("btn-av-panel-toggle");
  const btnPanelClose = document.getElementById("btn-av-panel-close");
  const sheetBackdropEl = document.getElementById("av-sheet-backdrop");
  const panelEl = layoutEl ? layoutEl.querySelector(".av-panel") : null;
  const avRootShell =
    document.getElementById("av-root-shell") ||
    document.querySelector(".av-embedded-wrap") ||
    document.querySelector(".av-main");
  const btnControlsToggle = document.getElementById("btn-av-controls-toggle");
  const mobileAuthBtnEl = document.getElementById("av-mobile-auth-btn");

  let controlsCollapsed = window.innerWidth <= 768;
  function setControlsCollapsed(collapsed) {
    controlsCollapsed = Boolean(collapsed);
    const isMobileViewport = window.innerWidth <= 768;
    if (avRootShell) {
      avRootShell.classList.toggle("av-controls-collapsed", controlsCollapsed);
    }
    if (btnControlsToggle) {
      btnControlsToggle.setAttribute("aria-expanded", controlsCollapsed ? "false" : "true");
      btnControlsToggle.classList.toggle("is-open", !controlsCollapsed);
      if (controlsCollapsed) {
        btnControlsToggle.textContent = "CONTROLS ▾";
      } else {
        btnControlsToggle.textContent = isMobileViewport ? "닫기 ✕" : "HIDE UI";
      }
    }
    setTimeout(() => {
      if (typeof resizeRenderer === "function") resizeRenderer();
    }, 45);
  }
  setControlsCollapsed(controlsCollapsed);
  if (btnControlsToggle) {
    btnControlsToggle.addEventListener("click", () => {
      setControlsCollapsed(!controlsCollapsed);
    });
  }

  // Standalone anatomy.html mobile hamburger drawer binding (when app.js is not loaded)
  if (typeof window.closeMobileMenu !== "function") {
    const mToggle = document.getElementById("mobile-menu-toggle");
    const mClose = document.getElementById("mobile-menu-close");
    const mDrawer = document.getElementById("mobile-nav-drawer");
    const mBackdrop = document.getElementById("mobile-nav-backdrop");
    const setStandaloneMenu = (open) => {
      if (!mDrawer || !mBackdrop) return;
      const next = Boolean(open);
      mDrawer.classList.toggle("is-open", next);
      mBackdrop.classList.toggle("is-open", next);
      mDrawer.setAttribute("aria-hidden", next ? "false" : "true");
      mBackdrop.setAttribute("aria-hidden", next ? "false" : "true");
      if (mToggle) {
        mToggle.classList.toggle("is-open", next);
        mToggle.setAttribute("aria-expanded", next ? "true" : "false");
        mToggle.setAttribute("aria-label", next ? "메뉴 닫기" : "메뉴 열기");
      }
      document.body.classList.toggle("mobile-nav-open", next);
    };
    if (mToggle) mToggle.addEventListener("click", () => setStandaloneMenu(!(mDrawer && mDrawer.classList.contains("is-open"))));
    if (mClose) mClose.addEventListener("click", () => setStandaloneMenu(false));
    if (mBackdrop) mBackdrop.addEventListener("click", () => setStandaloneMenu(false));
    window.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && mDrawer && mDrawer.classList.contains("is-open")) {
        setStandaloneMenu(false);
      }
    });
    if (mobileAuthBtnEl) {
      mobileAuthBtnEl.addEventListener("click", () => {
        setStandaloneMenu(false);
        openAuthModal();
      });
    }
  }

  // =========================================================
  // THREE.JS SCENE SETUP (GALLERY SPOTLIGHT STAGE)
  // =========================================================
  const scene = new THREE.Scene();
  scene.background = null;

  const camera = new THREE.PerspectiveCamera(42, 1, 0.012, 20);
  camera.position.copy(state.defaultCamPos);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    powerPreference: "high-performance",
    logarithmicDepthBuffer: false,
  });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, (window.innerWidth <= 860 ? 1.5 : 2.0)));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  hostEl.appendChild(renderer.domElement);

  renderer.domElement.addEventListener(
    "webglcontextlost",
    (ev) => {
      ev.preventDefault();
      state.contextLost = true;
      showRecToast("WEBGL CONTEXT LOST — RECOVERING...", true, 0);
    },
    false
  );
  renderer.domElement.addEventListener(
    "webglcontextrestored",
    () => {
      state.contextLost = false;
      resizeRenderer();
      showRecToast("WEBGL RESTORED", false, 2200);
    },
    false
  );

  const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.rotateSpeed = 0.78;
  controls.zoomSpeed = 2.8;
  controls.panSpeed = 0.82;
  controls.minDistance = 0.035;
  controls.maxDistance = 9.0;
  controls.target.copy(state.defaultTarget);
  controls.update();

  controls.addEventListener("start", () => {
    state.camAnim = null;
    state.introAnim = null;
  });

  const gridHelper = new THREE.GridHelper(3.8, 16, 0x15151a, 0x0b0b0e);
  gridHelper.position.y = 0;
  gridHelper.material.transparent = true;
  gridHelper.material.opacity = 0.26;
  scene.add(gridHelper);

  const lightGridHelper = new THREE.GridHelper(3.8, 16, 0xc8c8d0, 0xdcdcde);
  lightGridHelper.position.y = 0;
  lightGridHelper.material.transparent = true;
  lightGridHelper.material.opacity = 0.42;
  lightGridHelper.visible = false;
  scene.add(lightGridHelper);

  // Original picking meshes live in modelRoot (layer 1 in TYPO mode); points & occluder live in offscreen pointsScene for OIT compositing.
  const modelRoot = new THREE.Group();
  scene.add(modelRoot);

  const pointsScene = new THREE.Scene();
  const pointsRoot = new THREE.Group();
  pointsScene.add(pointsRoot);

  const glCtx = renderer.getContext();
  const gpuPtRange = glCtx.getParameter(glCtx.ALIASED_POINT_SIZE_RANGE) || [1, 64];
  const gpuMaxPtSize = Number(gpuPtRange[1]) > 0 ? Number(gpuPtRange[1]) : 64;
  const getMaxPointSizePx = (dpr) => Math.max(16.0, Math.min(36.0 * dpr, gpuMaxPtSize));
  const hasHalfFloatRT = Boolean(
    renderer.capabilities.isWebGL2 &&
      (glCtx.getExtension("EXT_color_buffer_float") || glCtx.getExtension("EXT_color_buffer_half_float"))
  );
  const ACCUM_SCALE = hasHalfFloatRT ? 1.0 : 0.125;
  const initDpr = getTargetDpr();
  const initRtW = Math.max(1, Math.round((hostEl.clientWidth || 800) * initDpr));
  const initRtH = Math.max(1, Math.round((hostEl.clientHeight || 600) * initDpr));
  const accumRT = new THREE.WebGLRenderTarget(initRtW, initRtH, {
    type: hasHalfFloatRT ? THREE.HalfFloatType : THREE.UnsignedByteType,
    format: THREE.RGBAFormat,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
    stencilBuffer: true,
  });

  const compositeScene = new THREE.Scene();
  const compositeCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const compositeMat = new THREE.ShaderMaterial({
    uniforms: {
      uAccumTex: { value: accumRT.texture },
      uAccumScale: { value: ACCUM_SCALE },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uAccumTex;
      uniform float uAccumScale;
      varying vec2 vUv;
      void main() {
        vec4 acc = texture2D(uAccumTex, vUv) / max(uAccumScale, 1e-4);
        float totalInk = acc.a;
        if (totalInk < 0.001) discard;
        vec3 avgCol = acc.rgb / max(totalInk, 1e-4);
        float coverage = 1.0 - exp(-totalInk * 1.08);
        gl_FragColor = vec4(clamp(avgCol, 0.0, 1.0), clamp(coverage, 0.0, 1.0));
      }
    `,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const compositeQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), compositeMat);
  compositeQuad.frustumCulled = false;
  compositeScene.add(compositeQuad);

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

  function getTargetDpr() {
    return Math.min(window.devicePixelRatio || 1, isMobileViewport() ? 1.5 : 2.0);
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
      s = s.toUpperCase().replace(/[^A-Z0-9]+/g, "");
      return s || "MUSCLE";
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
    const tokDict = [
      ["longus", "긴", "장"], ["brevis", "짧은", "단"], ["major", "큰", "대"], ["minor", "작은", "소"],
      ["maximus", "큰", "대"], ["medius", "중간", "중"], ["minimus", "작은", "소"],
      ["anterior", "앞", "전"], ["posterior", "뒤", "후"], ["lateralis", "가쪽", "외측"], ["medialis", "안쪽", "내측"],
      ["superior", "위", "상"], ["inferior", "아래", "하"], ["superficial", "얕은", "천"], ["profundus", "깊은", "심"],
      ["pollicis", "엄지", "무지"], ["hallucis", "엄지발가락", "무지"], ["digitorum", "손가락", "지"], ["digiti", "손가락", "지"],
      ["carpi", "손목", "수근"], ["radialis", "노쪽", "요측"], ["ulnaris", "자쪽", "척측"],
      ["femoris", "넙다리", "대퇴"], ["tibialis", "정강", "경골"], ["fibularis", "종아리", "비골"], ["peroneus", "종아리", "비골"],
      ["brachii", "위팔", "상완"], ["capitis", "머리", "두"], ["cervicis", "목", "경"], ["thoracis", "등", "흉"], ["lumborum", "허리", "요"],
      ["sterno", "복장", "흉골"], ["hyoid", "목뿔", "설골"], ["thyroid", "방패", "갑상"], ["omo", "어깨", "견갑"],
      ["flexor", "굽힘근", "굴근"], ["extensor", "폄근", "신근"], ["abductor", "벌림근", "외전근"], ["adductor", "모음근", "내전근"],
      ["levator", "올림근", "거근"], ["depressor", "내림근", "하제근"], ["pronator", "엎침근", "회내근"], ["supinator", "뒤침근", "회외근"],
      ["rotator", "돌림근", "회선근"], ["sphincter", "조임근", "괄약근"], ["tensor", "긴장근", "장근"], ["opponens", "맞섬근", "대립근"],
      ["quadratus", "네모", "방형"], ["oblique", "빗", "사"], ["rectus", "곧은", "직"], ["transvers", "가로", "횡"],
      ["intercost", "갈비사이", "늑간"], ["inteross", "뼈사이", "골간"], ["metacarp", "손허리뼈", "중수골"], ["metatars", "발허리뼈", "중족골"],
      ["phalan", "손발가락뼈", "지골"], ["carpal", "손목뼈", "수근골"], ["tarsal", "발목뼈", "족근골"], ["vertebr", "척추뼈", "추골"],
    ];
    const lowerRaw = cleanedEn.toLowerCase();
    const koParts = [];
    const hjParts = [];
    for (const [root, kWord, hWord] of tokDict) {
      if (lowerRaw.includes(root)) {
        if (!koParts.includes(kWord)) koParts.push(kWord);
        if (!hjParts.includes(hWord)) hjParts.push(hWord);
      }
    }
    const buildTranslated = (parts, fallbackWord) => {
      if (!parts.length) return fallbackWord;
      let joined = parts.slice(0, 3).join("");
      if (!isBone && !joined.endsWith("근")) joined += "근";
      return formatGlyphPhrase(joined, false);
    };
    return {
      ko: buildTranslated(koParts, isBone ? "뼈대골격" : "근육조직"),
      hanja: buildTranslated(hjParts, isBone ? "골격계통" : "근육조직"),
      eng: engPhrase,
    };
  }

  // =========================================================
  // 4-CHANNEL MULTI-SCALE SDF + PRE-FILTERED LOD GLYPH ATLAS
  // R = Smooth 2D Euclidean SDF, G = Mid-range Gaussian ink,
  // B = Far-field radial mass, A = Optical ink density balance
  // =========================================================
  function edt1d(f, n, v, z, out) {
    let k = 0;
    v[0] = 0;
    z[0] = -1e20;
    z[1] = 1e20;
    for (let q = 1; q < n; q++) {
      let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (k > 0 && s <= z[k]) {
        k--;
        s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      }
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = 1e20;
    }
    k = 0;
    for (let q = 0; q < n; q++) {
      while (z[k + 1] < q) k++;
      const dx = q - v[k];
      out[q] = dx * dx + f[v[k]];
    }
  }

  function edt2d(grid, size, f, d1, v, z) {
    for (let x = 0; x < size; x++) {
      for (let y = 0; y < size; y++) f[y] = grid[y * size + x];
      edt1d(f, size, v, z, d1);
      for (let y = 0; y < size; y++) grid[y * size + x] = d1[y];
    }
    for (let y = 0; y < size; y++) {
      const rowOff = y * size;
      for (let x = 0; x < size; x++) f[x] = grid[rowOff + x];
      edt1d(f, size, v, z, d1);
      for (let x = 0; x < size; x++) grid[rowOff + x] = d1[x];
    }
  }

  function boxBlurPass(src, dst, size, radius, horizontal) {
    const win = radius * 2 + 1;
    const inv = 1 / win;
    if (horizontal) {
      for (let y = 0; y < size; y++) {
        const off = y * size;
        let sum = src[off] * (radius + 1);
        for (let x = 1; x <= radius; x++) sum += src[off + (x < size ? x : size - 1)];
        for (let x = 0; x < size; x++) {
          dst[off + x] = sum * inv;
          const addIdx = x + radius + 1;
          const remIdx = x - radius;
          sum += src[off + (addIdx < size ? addIdx : size - 1)] - src[off + (remIdx >= 0 ? remIdx : 0)];
        }
      }
    } else {
      for (let x = 0; x < size; x++) {
        let sum = src[x] * (radius + 1);
        for (let y = 1; y <= radius; y++) sum += src[(y < size ? y : size - 1) * size + x];
        for (let y = 0; y < size; y++) {
          dst[y * size + x] = sum * inv;
          const addY = y + radius + 1;
          const remY = y - radius;
          sum += src[(addY < size ? addY : size - 1) * size + x] - src[(remY >= 0 ? remY : 0) * size + x];
        }
      }
    }
  }

  function gaussianBlur2d(src, dst, tmp, size, radius, _sigma) {
    const r = Math.max(1, Math.round(radius * 0.72));
    boxBlurPass(src, tmp, size, r, true);
    boxBlurPass(tmp, dst, size, r, false);
    boxBlurPass(dst, tmp, size, r, true);
    boxBlurPass(tmp, dst, size, r, false);
  }

  function idbOpen() {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === "undefined") {
        reject(new Error("IndexedDB unavailable"));
        return;
      }
      const req = indexedDB.open(CACHE_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(CACHE_STORE_NAME)) {
          db.createObjectStore(CACHE_STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error("IDB open failed"));
    });
  }

  async function idbGetBundle(key) {
    if (!key) return null;
    try {
      const db = await Promise.race([
        idbOpen(),
        new Promise((_, rej) => setTimeout(() => rej(new Error("IDB open timeout")), 1000)),
      ]);
      return await Promise.race([
        new Promise((resolve) => {
          const tx = db.transaction(CACHE_STORE_NAME, "readonly");
          const req = tx.objectStore(CACHE_STORE_NAME).get(key);
          req.onsuccess = () => {
            const val = req.result;
            resolve(val && val.schema === CACHE_SCHEMA_VERSION ? val : null);
          };
          req.onerror = () => resolve(null);
        }),
        new Promise((resolve) => setTimeout(() => resolve(null), 1200)),
      ]);
    } catch (_err) {
      return null;
    }
  }

  async function idbPutBundle(key, record) {
    if (!key || !record) return;
    try {
      const db = await idbOpen();
      await new Promise((resolve) => {
        const tx = db.transaction(CACHE_STORE_NAME, "readwrite");
        tx.objectStore(CACHE_STORE_NAME).put(record, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      });
    } catch (_err) {
      // Ignore quota / incognito storage blocks cleanly
    }
  }

  function computeDbSig() {
    if (!Array.isArray(state.musclesData) || state.musclesData.length === 0) return "0";
    return `${state.musclesData.length}:${state.musclesData
      .map((m) => `${m.mesh_key || ""}=${m.name_ko || ""}`)
      .join("|")}`;
  }

  function buildCharMapFromArray(chars) {
    const charMap = new Map();
    for (let i = 0; i < chars.length; i++) {
      charMap.set(chars[i], i);
    }
    return charMap;
  }

  function makeAtlasDataTexture(atlasData, atlasDim) {
    const tex = new THREE.DataTexture(atlasData, atlasDim, atlasDim, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.flipY = false;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = 1;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.colorSpace = THREE.NoColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  function rasterizeGlyphSheet(meshes, _mobile) {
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
    for (const ch of ASCII_RAMP) addChar(ch);
    for (const ch of "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789") addChar(ch);

    for (const mesh of meshes) {
      const terms = getMeshTermSet(mesh.name, Boolean(mesh.userData.isBone));
      mesh.userData.terms = terms;
      for (const ch of terms.ko) addChar(ch);
      for (const ch of terms.hanja) addChar(ch);
      for (const ch of terms.eng) addChar(ch);
    }

    const total = chars.length;
    const gridSize = total <= 256 ? 16 : Math.ceil(Math.sqrt(total));
    const cellSize = _mobile ? 64 : 96;
    const cellPx = cellSize * cellSize;
    const atlasDim = gridSize * cellSize;
    const glyphAlphas = new Uint8Array(total * cellPx);
    const previewAtlasData = new Uint8Array(atlasDim * atlasDim * 4);

    const cellCanvas = document.createElement("canvas");
    cellCanvas.width = cellSize;
    cellCanvas.height = cellSize;
    const ctx = cellCanvas.getContext("2d", { willReadFrequently: true });
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    // High-contrast 2048px+ bold glyph atlas (prevents thin glyphs like I/1/L from dropping out)
    const hangulFont = `700 ${Math.floor(cellSize * 0.60)}px "IBM Plex Sans KR", "Apple SD Gothic Neo", sans-serif`;
    const monoFont = `700 ${Math.floor(cellSize * 0.64)}px "IBM Plex Mono", "SFMono-Regular", Menlo, Consolas, monospace`;

    for (let i = 1; i < chars.length; i++) {
      const ch = chars[i];
      ctx.clearRect(0, 0, cellSize, cellSize);
      ctx.fillStyle = "#ffffff";
      const isHangulOrHanja = /[\uAC00-\uD7A3\u4E00-\u9FFF]/.test(ch);
      ctx.font = isHangulOrHanja ? hangulFont : monoFont;
      ctx.fillText(ch, cellSize / 2, cellSize / 2 + 1);

      const img = ctx.getImageData(0, 0, cellSize, cellSize).data;
      const glyphOff = i * cellPx;
      const col = i % gridSize;
      const row = Math.floor(i / gridSize);
      const baseX = col * cellSize;
      const baseY = row * cellSize;

      for (let y = 0; y < cellSize; y++) {
        const atlasRowOff = (baseY + y) * atlasDim + baseX;
        const cellRowOff = y * cellSize;
        for (let x = 0; x < cellSize; x++) {
          const k = cellRowOff + x;
          const a = img[k * 4 + 3];
          glyphAlphas[glyphOff + k] = a;
          const outIdx = (atlasRowOff + x) * 4;
          previewAtlasData[outIdx] = a;
          previewAtlasData[outIdx + 1] = a;
          previewAtlasData[outIdx + 2] = a;
          previewAtlasData[outIdx + 3] = 170;
        }
      }
    }

    return {
      chars,
      charMap,
      digitBase: charMap.get("0") || 34,
      cellSize,
      gridSize,
      atlasDim,
      glyphAlphas,
      previewAtlasData,
    };
  }

  function buildMultiScaleSdfAtlas(meshes, mobile) {
    const sheet = rasterizeGlyphSheet(meshes, mobile);
    const { chars, charMap, digitBase, cellSize, gridSize, atlasDim, glyphAlphas } = sheet;
    const atlasData = new Uint8Array(atlasDim * atlasDim * 4);

    const cellPx = cellSize * cellSize;
    const alphaBuf = new Float32Array(cellPx);
    const outerGrid = new Float32Array(cellPx);
    const innerGrid = new Float32Array(cellPx);
    const blurTmp = new Float32Array(cellPx);
    const softInk = new Float32Array(cellPx);
    const farMass = new Float32Array(cellPx);
    const edtF = new Float32Array(cellSize);
    const edtD1 = new Float32Array(cellSize);
    const edtV = new Int32Array(cellSize);
    const edtZ = new Float32Array(cellSize + 1);

    const INF = 1e10;
    const spread = cellSize * 0.12;

    for (let i = 1; i < chars.length; i++) {
      const glyphOff = i * cellPx;
      let sumAlpha = 0;
      for (let k = 0; k < cellPx; k++) {
        const a = glyphAlphas[glyphOff + k] / 255;
        alphaBuf[k] = a;
        sumAlpha += a;
        if (a >= 1.0) {
          outerGrid[k] = 0;
          innerGrid[k] = INF;
        } else if (a <= 0.0) {
          outerGrid[k] = INF;
          innerGrid[k] = 0;
        } else {
          const dOutSub = Math.max(0, 0.5 - a);
          const dInSub = Math.max(0, a - 0.5);
          outerGrid[k] = dOutSub * dOutSub;
          innerGrid[k] = dInSub * dInSub;
        }
      }

      edt2d(outerGrid, cellSize, edtF, edtD1, edtV, edtZ);
      edt2d(innerGrid, cellSize, edtF, edtD1, edtV, edtZ);
      gaussianBlur2d(alphaBuf, farMass, blurTmp, cellSize, cellSize >= 128 ? 8 : 6, cellSize >= 128 ? 4.2 : 3.2);

      const avgInk = sumAlpha / cellPx;
      const inkComp = Math.max(0.84, Math.min(1.22, Math.sqrt(0.18 / Math.max(avgInk, 0.045))));
      const inkByte = Math.round(Math.max(0, Math.min(1, inkComp / 1.5)) * 255);

      const col = i % gridSize;
      const row = Math.floor(i / gridSize);
      const baseX = col * cellSize;
      const baseY = row * cellSize;

      for (let y = 0; y < cellSize; y++) {
        const atlasRowOff = (baseY + y) * atlasDim + baseX;
        const cellRowOff = y * cellSize;
        for (let x = 0; x < cellSize; x++) {
          const k = cellRowOff + x;
          const dOut = outerGrid[k] < 1e9 ? Math.sqrt(outerGrid[k]) : spread * 2;
          const dIn = innerGrid[k] < 1e9 ? Math.sqrt(innerGrid[k]) : spread * 2;
          const sdfNorm = Math.max(0, Math.min(1, 0.5 + (dIn - dOut) / (2 * spread)));

          const outIdx = (atlasRowOff + x) * 4;
          atlasData[outIdx] = Math.round(sdfNorm * 255);
          atlasData[outIdx + 1] = glyphAlphas[glyphOff + k];
          atlasData[outIdx + 2] = Math.round(Math.min(1, farMass[k] * 1.55) * 255);
          atlasData[outIdx + 3] = inkByte;
        }
      }
    }

    const tex = makeAtlasDataTexture(atlasData, atlasDim);
    return { tex, gridSize, charMap, digitBase, chars, atlasData, atlasDim };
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

      const taubinPasses = 0;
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

      // Laplacian normal smoothing (6 passes on head/face, 3 on body)
      const uNormNext = new Float32Array(uCount * 3);
      const normPasses = opts.isHead ? 6 : 3;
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
        uAo[u] = Math.max(0.70, Math.min(1.08, 1.0 - concav * 105.0));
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

  // =========================================================
  // HALFTONE VARIABLE-WEIGHT POINT-CLOUD SCULPTURE ENGINE
  // =========================================================
  function sampleMeshContourRows(mesh, surfData, isBone, mobile, texSampler, origColor, opts = {}) {
    const { worldPos, worldNorm, worldAo, uvAttr, indexAttr, vertCount, triCount } = surfData;
    if (!worldPos || vertCount === 0 || triCount === 0) return [];
    if (opts.suppressGlyphs) return [];

    const sizeScale = opts.sizeScale || 1.0;
    const stepRow = (mobile ? 0.00245 : 0.00172) * sizeScale;
    const stepCol = (mobile ? 0.00220 : 0.00156) * sizeScale;
    const normalOffset = 0.00024;
    const minGap = stepCol * 0.80;
    const minGapSq = minGap * minGap;
    const globalGrid = isBone ? null : (opts.globalGrid || null);
    const globalGap = stepCol * 0.32;
    const globalGapSq = globalGap * globalGap;

    const getVert = (idx) => ({
      x: worldPos[idx * 3],
      y: worldPos[idx * 3 + 1],
      z: worldPos[idx * 3 + 2],
      nx: worldNorm[idx * 3],
      ny: worldNorm[idx * 3 + 1],
      nz: worldNorm[idx * 3 + 2],
      ao: worldAo ? worldAo[idx] : 1.0,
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
        ao: a.ao + (b.ao - a.ao) * t,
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

      if (triNy > 0.72) {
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
        const kx = (gx + dx + 4096) * 67108864;
        for (let dy = -1; dy <= 1; dy++) {
          const kxy = kx + (gy + dy + 4096) * 8192;
          for (let dz = -1; dz <= 1; dz++) {
            const bucket = gridMap.get(kxy + (gz + dz + 4096));
            if (!bucket) continue;
            for (let k = 0; k < bucket.length; k += 3) {
              const qx = bucket[k] - ox;
              const qy = bucket[k + 1] - oy;
              const qz = bucket[k + 2] - oz;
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
      const centerKey = (gx + 4096) * 67108864 + (gy + 4096) * 8192 + (gz + 4096);
      let centerBucket = gridMap.get(centerKey);
      if (!centerBucket) {
        centerBucket = [];
        gridMap.set(centerKey, centerBucket);
      }
      centerBucket.push(ox, oy, oz);
    };

    const pushPoint = (p, colIdx) => {
      const nl = Math.hypot(p.nx, p.ny, p.nz);
      if (nl < 1e-6) return false;
      const ux = p.nx / nl;
      const uy = p.ny / nl;
      const uz = p.nz / nl;
      const ox = p.x + ux * normalOffset;
      const oy = p.y + uy * normalOffset;
      const oz = p.z + uz * normalOffset;

      if (hasNearbyPoint(occupiedGrid, ox, oy, oz, minGap, minGapSq)) return false;
      if (globalGrid && hasNearbyPoint(globalGrid, ox, oy, oz, globalGap, globalGapSq)) {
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
        ao: p.ao !== undefined ? p.ao : 1.0,
        r: rgb[0],
        g: rgb[1],
        b: rgb[2],
        col: colIdx || 0,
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

        // Gentle golden-ratio stagger across rows prevents vertical moire rings while keeping words horizontally legible
        let colCursor = (((r * 3) % 19) + 19) % 19;
        const rowPhase = ((((r * 0.381966011) % 1) + 1) % 1) * stepCol;
        for (const chain of chains) {
          let totalLen = 0;
          for (const s of chain) totalLen += s.len;
          if (totalLen < stepCol * 1.45) continue;

          let segIdx = 0;
          let segStartDist = 0;
          const startD = rowPhase <= totalLen ? rowPhase : totalLen * 0.5;

          for (let d = startD; d <= totalLen + 1e-6; d += stepCol) {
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
              ao: a.ao + (b.ao - a.ao) * tLocal,
              u: a.u + (b.u - a.u) * tLocal,
              v: a.v + (b.v - a.v) * tLocal,
            }, colCursor++);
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
        pushPoint(fallbackPts[i], i);
      }
    }

    return points;
  }

  function fillMergedPointCharIndices(meshes, charIdxAttr, atlas) {
    if (!charIdxAttr || !atlas) return;
    const arr = charIdxAttr.array;

    const fallbackGlyphIdx = Math.max(1, atlas.charMap.get("M") || atlas.charMap.get("A") || 1);
    const toIdxArr = (phrase) => {
      const cleaned = String(phrase || "").replace(/\s+/g, "");
      const out = [];
      for (const ch of cleaned) {
        const idx = atlas.charMap.get(ch);
        if (idx !== undefined && idx > 0) out.push(idx);
      }
      return out.length > 0 ? out : [fallbackGlyphIdx];
    };

    for (const mesh of meshes) {
      const pts = mesh.userData.sampledPoints;
      const offset = mesh.userData.pointOffset || 0;
      const count = mesh.userData.pointCount || 0;
      if (count === 0) continue;

      const terms = getMeshTermSet(mesh.name, Boolean(mesh.userData.isBone));
      mesh.userData.terms = terms;

      const koArr = toIdxArr(terms.ko);
      const hanjaArr = toIdxArr(terms.hanja);
      const engArr = toIdxArr(terms.eng);

      for (let i = 0; i < count; i++) {
        const col = pts && pts[i] ? pts[i].col || 0 : i;
        const base = (offset + i) * 3;
        arr[base] = koArr[col % koArr.length];
        arr[base + 1] = hanjaArr[col % hanjaArr.length];
        arr[base + 2] = engArr[col % engArr.length];
      }
    }
    charIdxAttr.needsUpdate = true;
  }

  function disposePointCloudAssets() {
    if (state.atlasInfo && state.atlasInfo.tex) {
      state.atlasInfo.tex.dispose();
    }
    state.atlasInfo = null;

    if (state.meshStateTex) {
      state.meshStateTex.dispose();
      state.meshStateTex = null;
      state.meshStateData = null;
    }
    if (state.occWireMesh) {
      const w = state.occWireMesh;
      if (w.material) w.material.dispose();
      scene.remove(w);
      state.occWireMesh = null;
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
    state.totalPointCount = 0;
    while (pointsRoot.children.length > 0) {
      pointsRoot.remove(pointsRoot.children[0]);
    }
  }

  function mountPackedPointCloud(bundle, mobile, preserveCamera = false) {
    disposePointCloudAssets();

    const meshCount = state.meshes.length;
    if (bundle.pointOffsets && bundle.pointCounts) {
      for (let i = 0; i < meshCount && i < bundle.pointOffsets.length; i++) {
        state.meshes[i].userData.pointOffset = bundle.pointOffsets[i];
        state.meshes[i].userData.pointCount = bundle.pointCounts[i];
      }
    }

    // 1. State DataTexture (256x1 RGBA: R=visible, G=selected, B=hovered, A=dimmed)
    const stateData = new Uint8Array(256 * 4);
    for (let i = 0; i < meshCount && i < 256; i++) {
      stateData[i * 4] = 255;
    }
    const stateTex = new THREE.DataTexture(stateData, 256, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
    stateTex.minFilter = THREE.NearestFilter;
    stateTex.magFilter = THREE.NearestFilter;
    stateTex.generateMipmaps = false;
    stateTex.needsUpdate = true;
    state.meshStateData = stateData;
    state.meshStateTex = stateTex;

    // 2. Merged Depth-Occlusion Geometry (1 draw call, compact Int8 normal + Uint16 meshId)
    const occGeom = new THREE.BufferGeometry();
    occGeom.setAttribute("position", new THREE.BufferAttribute(bundle.occPositions, 3));
    occGeom.setAttribute("aNormal", new THREE.BufferAttribute(bundle.occNormalsI8, 3, true));
    occGeom.setAttribute("aMeshId", new THREE.BufferAttribute(bundle.occMeshIdsU16, 1, false));
    occGeom.computeBoundingSphere();

    const occVertexShader = `
      attribute float aMeshId;
      attribute vec3 aNormal;
      uniform sampler2D uMeshStateTex;
      void main() {
        float vis = texture2D(uMeshStateTex, vec2((aMeshId + 0.5) / 256.0, 0.5)).r;
        if (vis < 0.5) {
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }
        vec3 Nocc = length(aNormal) > 1e-4 ? normalize(aNormal) : vec3(0.0, 0.0, 1.0);
        vec3 shrunkPos = position - Nocc * 0.0014;
        vec4 mvPos = modelViewMatrix * vec4(shrunkPos, 1.0);
        float viewDist = max(0.005, -mvPos.z);
        vec3 Vdir = length(mvPos.xyz) > 1e-4 ? normalize(-mvPos.xyz) : vec3(0.0, 0.0, 1.0);
        mvPos.xyz -= Vdir * (0.0018 + viewDist * 0.00045);
        gl_Position = projectionMatrix * mvPos;
      }
    `;

    const occMatSolid = new THREE.ShaderMaterial({
      uniforms: { uMeshStateTex: { value: stateTex } },
      vertexShader: occVertexShader,
      fragmentShader: `
        void main() {
          gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
        }
      `,
      colorWrite: false,
      depthWrite: true,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: 2.5,
      polygonOffsetUnits: 2.5,
    });

    const occMatWire = new THREE.ShaderMaterial({
      uniforms: { uMeshStateTex: { value: stateTex } },
      vertexShader: occVertexShader,
      fragmentShader: `
        void main() {
          gl_FragColor = vec4(0.16, 0.16, 0.19, 1.0);
        }
      `,
      wireframe: true,
      depthWrite: true,
      side: THREE.DoubleSide,
    });

    const mergedOccMesh = new THREE.Mesh(occGeom, occMatSolid);
    mergedOccMesh.name = "ANATOMY_MERGED_OCCLUDER";
    mergedOccMesh.renderOrder = 1;
    mergedOccMesh.frustumCulled = false;
    mergedOccMesh.userData.occMatSolid = occMatSolid;
    mergedOccMesh.userData.occMatWire = occMatWire;
    state.mergedOccMesh = mergedOccMesh;
    pointsRoot.add(mergedOccMesh);

    const occWireMesh = new THREE.Mesh(occGeom, occMatWire);
    occWireMesh.name = "ANATOMY_MERGED_WIRE";
    occWireMesh.renderOrder = 1;
    occWireMesh.frustumCulled = false;
    occWireMesh.visible = Boolean(state.renderMode === "typo" && state.wireframe);
    state.occWireMesh = occWireMesh;
    scene.add(occWireMesh);

    // 3. Single-Draw-Call Halftone Multi-Scale SDF Point-Cloud Geometry (compact typed arrays)
    const ptGeom = new THREE.BufferGeometry();
    ptGeom.setAttribute("position", new THREE.BufferAttribute(bundle.positions, 3));
    ptGeom.setAttribute("aNormal", new THREE.BufferAttribute(bundle.normalsI8, 3, true));
    ptGeom.setAttribute("aColor", new THREE.BufferAttribute(bundle.colorsU8, 3, true));
    ptGeom.setAttribute("aCharIdx", new THREE.BufferAttribute(bundle.charIdxU16, 3, false));
    ptGeom.setAttribute("aMeshMeta", new THREE.BufferAttribute(bundle.meshMetaU8, 4, true));
    ptGeom.setAttribute("aAo", new THREE.BufferAttribute(bundle.aoU8, 1, true));
    const flowArr = bundle.flowColU16 && bundle.flowColU16.length === bundle.totalPoints
      ? bundle.flowColU16
      : new Uint16Array(Math.max(1, bundle.totalPoints));
    ptGeom.setAttribute("aFlowCol", new THREE.BufferAttribute(flowArr, 1, false));
    ptGeom.computeBoundingSphere();

    // 4. Compact 64x256 Phrase Lookup Texture for GPU-only Ryoji Ikeda Micro-Text FLOW
    if (!state.phraseData) {
      state.phraseData = new Uint8Array(64 * 256 * 4);
      state.phraseTex = new THREE.DataTexture(state.phraseData, 64, 256, THREE.RGBAFormat, THREE.UnsignedByteType);
      state.phraseTex.minFilter = THREE.NearestFilter;
      state.phraseTex.magFilter = THREE.NearestFilter;
      state.phraseTex.generateMipmaps = false;
      state.phraseTex.wrapS = THREE.ClampToEdgeWrapping;
      state.phraseTex.wrapT = THREE.ClampToEdgeWrapping;
    }

    const atlasTex = bundle.tex || makeAtlasDataTexture(bundle.atlasData, bundle.atlasDim);
    const charMap = bundle.charMap || buildCharMapFromArray(bundle.chars || []);
    const digitBase = bundle.digitBase || charMap.get("0") || 34;

    state.atlasInfo = {
      tex: atlasTex,
      gridSize: bundle.gridSize,
      charMap,
      digitBase,
      chars: bundle.chars || [],
    };
    state.totalPointCount = bundle.totalPoints;
    state.hasMountedPointCloud = true;
    if (bundle.dbSig) state.mountedDbSig = bundle.dbSig;
    updatePhraseTexture();

    const worldSize = mobile ? 0.00182 : 0.00126;
    const h = hostEl.clientHeight || 700;
    const fovRad = (camera.fov * Math.PI) / 180;
    const projScale = h / (2 * Math.tan(fovRad / 2));
    const dpr = getTargetDpr();
    const maxPointSizePx = getMaxPointSizePx(dpr);
    const scriptNum =
      state.scriptMode === "hanja" ? 1.0 :
      state.scriptMode === "eng" ? 2.0 :
      state.scriptMode === "ascii" ? 3.0 :
      state.scriptMode === "num" ? 4.0 : 0.0;

    const ptMat = new THREE.ShaderMaterial({
      uniforms: {
        uAtlas: { value: atlasTex },
        uPhraseTex: { value: state.phraseTex },
        uGridSize: { value: bundle.gridSize },
        uMeshStateTex: { value: stateTex },
        uWorldSize: { value: worldSize },
        uProjectionScale: { value: projScale },
        uDpr: { value: dpr },
        uMaxPointSize: { value: maxPointSizePx },
        uScriptMode: { value: scriptNum },
        uColorEnabled: { value: state.colorEnabled ? 1.0 : 0.0 },
        uInvert: { value: state.invertMode ? 1.0 : 0.0 },
        uFlow: { value: state.flowEnabled ? 1.0 : 0.0 },
        uFlowMix: { value: state.flowMix },
        uFlowTime: { value: state.flowTime },
        uTime: { value: 0.0 },
        uDigitBase: { value: digitBase },
        uTick: { value: 0.0 },
        uAccumScale: { value: ACCUM_SCALE },
        uMountFade: { value: preserveCamera ? 1.0 : 0.0 },
        uAudioBreath: { value: 1.0 },
      },
      vertexShader: `
        attribute vec3 aNormal;
        attribute vec3 aCharIdx;
        attribute vec3 aColor;
        attribute vec4 aMeshMeta;
        attribute float aAo;
        attribute float aFlowCol;

        uniform sampler2D uMeshStateTex;
        uniform sampler2D uPhraseTex;
        uniform float uWorldSize;
        uniform float uProjectionScale;
        uniform float uDpr;
        uniform float uMaxPointSize;
        uniform float uFlow;
        uniform float uFlowMix;
        uniform float uFlowTime;
        uniform float uTime;
        uniform float uDigitBase;
        uniform float uTick;

        varying vec3 vCharIdx;
        varying vec3 vColor;
        varying vec4 vMeshState;
        varying float vIsBone;
        varying float vToneScale;
        varying float vEnergyAtten;
        varying float vCloseBoost;
        varying float vShade;
        varying float vRim;
        varying float vFacing;
        varying float vDigitIdx;
        varying float vBandTone;
        varying float vRawPxCss;
        varying float vPtSizePhys;
        varying float vFlowEnv;
        varying float vFlowMod;

        void main() {
          float meshId = floor(aMeshMeta.x * 255.0 + 0.5);
          vec4 mState = texture2D(uMeshStateTex, vec2((meshId + 0.5) / 256.0, 0.5));
          vMeshState = mState;
          if (mState.r < 0.5) {
            gl_PointSize = 0.0;
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            return;
          }

          vec3 Nobj = length(aNormal) > 1e-4 ? normalize(aNormal) : vec3(0.0, 0.0, 1.0);
          vec3 flowOffset = vec3(0.0);
          if (uFlowMix > 0.001) {
            // Closed-loop continuous surface sliding (100% constant alpha=1.0, zero fade-out gaps, zero teleport)
            vec3 downRef = abs(Nobj.y) > 0.94 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, -1.0, 0.0);
            vec3 tDown = normalize(downRef - Nobj * dot(downRef, Nobj));
            vec3 tCross = normalize(cross(Nobj, tDown));

            float seed = fract(sin(dot(position.xz * 47.3 + position.y * 29.1, vec2(12.9898, 78.233))) * 43758.5453);
            float theta = uFlowTime * mix(1.15, 1.65, seed) - position.y * 6.5 + aFlowCol * 0.14 + seed * 6.2831853;
            float slideDown = sin(theta) * 0.0095 + sin(theta * 2.0 + seed * 3.14159) * 0.0022;
            float slideCross = cos(theta * 0.85 + position.y * 10.0) * 0.0048;

            flowOffset = (tDown * slideDown + tCross * slideCross) * uFlowMix;
          }
          vec3 liftedPos = position + flowOffset + Nobj * 0.0014;
          vec3 Nraw = normalMatrix * Nobj;
          vec3 N = length(Nraw) > 1e-4 ? normalize(Nraw) : vec3(0.0, 0.0, 1.0);
          vec4 mvPosition = modelViewMatrix * vec4(liftedPos, 1.0);
          vec3 V = length(mvPosition.xyz) > 1e-4 ? normalize(-mvPosition.xyz) : vec3(0.0, 0.0, 1.0);
          float ndotv = dot(N, V);

          // Backface guard with comfortable margin so grazing front-face glyphs never vanish
          if (ndotv < -0.14) {
            gl_PointSize = 0.0;
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            return;
          }

          float dist = max(0.014, -mvPosition.z);
          float grazingComp = (1.0 - clamp(abs(ndotv), 0.0, 1.0)) * 0.0012;
          float viewPull = min(0.0016 + dist * 0.00035 + grazingComp, max(0.0, dist - 0.016));
          mvPosition.xyz += V * viewPull;
          gl_Position = projectionMatrix * mvPosition;

          vec3 Nf = ndotv < 0.0 ? -N : N;
          float ndotvF = max(0.0, abs(ndotv));
          vFacing = ndotv;
          vCharIdx = aCharIdx;
          vColor = aColor;
          vIsBone = aMeshMeta.y;
          vToneScale = aMeshMeta.z;
          float aoVal = aAo * 1.5;

          // Dramatic gallery Chiaroscuro + Silver Rim (two-sided lighting prevents dark edge holes)
          vec3 keyDir = normalize(vec3(-0.48, 0.58, 0.66));
          vec3 fillDir = normalize(vec3(0.68, -0.05, 0.42));
          vec3 H = normalize(keyDir + V);

          float keyDot = dot(Nf, keyDir);
          float halfLambert = clamp(keyDot * 0.5 + 0.5, 0.0, 1.0);
          float diff = mix(max(keyDot, 0.0), pow(halfLambert, 1.90), 0.36);
          float fill = max(dot(Nf, fillDir), 0.0) * 0.18;
          float spec = pow(max(dot(Nf, H), 0.0), 28.0) * 0.26;
          float rim = pow(1.0 - clamp(ndotvF, 0.0, 1.0), 3.4) * 0.16 * smoothstep(0.04, 0.45, diff);
          float hemi = mix(0.86, 1.08, smoothstep(0.05, 1.68, position.y));

          float rawShade = clamp((0.05 + diff * 0.84 + fill + spec + rim) * hemi * aoVal, 0.0, 1.0);
          vRim = rim;
          vShade = pow(rawShade, 1.28);

          // Ultra-dense pointillism micro point sizing with safe GPU max clamp
          float angleShrink = mix(0.88, 1.0, smoothstep(-0.08, 0.40, ndotv));
          float halftoneScale = mix(0.80, 1.04, smoothstep(0.04, 0.88, vShade));
          float rawPxCss = (uWorldSize * aMeshMeta.w * halftoneScale * angleShrink * uProjectionScale) / dist;
          float rawPxPhys = rawPxCss * uDpr;
          float ptSizePhys = clamp(rawPxPhys, 1.8 * uDpr, uMaxPointSize);
          gl_PointSize = ptSizePhys;

          vRawPxCss = rawPxCss;
          vPtSizePhys = ptSizePhys;
          float areaRatio = clamp(rawPxPhys / max(ptSizePhys, 1.0), 0.06, 1.0);
          vEnergyAtten = pow(areaRatio, 1.56) * mix(0.80, 1.0, smoothstep(1.2, 4.4, rawPxCss));
          vCloseBoost = mix(1.0, 1.28, smoothstep(3.8, 9.6, rawPxCss));

          // Ryoji Ikeda horizontal telemetry bands & binary/decimal numeric stream
          float band = floor(position.y * 85.0);
          float colCell = floor(position.x * 260.0 + position.z * 260.0);
          float cellHash = fract(sin(dot(vec2(colCell, band), vec2(12.9898, 78.233))) * 43758.5453);
          float bandHash = fract(sin(band * 91.37) * 43758.5453);
          float isLiveBand = step(0.82, bandHash);
          float isBinaryBand = step(0.52, fract(sin(band * 43.17) * 19371.13));
          float flowTick = uFlow > 0.5 ? floor(uTime * mix(2.2, 4.8, bandHash)) : uTick;
          float rawDigit = isBinaryBand > 0.5
            ? mod(floor(cellHash * 17.0 + (isLiveBand + uFlow * 0.65) * flowTick), 2.0)
            : mod(floor(cellHash * 97.0 + (isLiveBand + uFlow * 0.65) * flowTick), 10.0);
          vDigitIdx = uDigitBase + rawDigit;
          vBandTone = mix(0.86, 1.08, step(0.48, fract(band * 0.25)));

          // Constant visibility (zero alpha fade-out or brightness flicker)
          vFlowEnv = 1.0;
          vFlowMod = 1.0;
        }
      `,
      fragmentShader: `
        uniform sampler2D uAtlas;
        uniform float uGridSize;
        uniform float uScriptMode;
        uniform float uColorEnabled;
        uniform float uInvert;
        uniform float uFlow;
        uniform float uAccumScale;
        uniform float uMountFade;
        uniform float uAudioBreath;

        varying vec3 vCharIdx;
        varying vec3 vColor;
        varying vec4 vMeshState;
        varying float vIsBone;
        varying float vToneScale;
        varying float vEnergyAtten;
        varying float vCloseBoost;
        varying float vShade;
        varying float vRim;
        varying float vFacing;
        varying float vDigitIdx;
        varying float vBandTone;
        varying float vRawPxCss;
        varying float vPtSizePhys;
        varying float vFlowEnv;
        varying float vFlowMod;

        vec4 sampleGlyphCell(float idx, vec2 localCoord) {
          float snappedIdx = floor(idx + 0.5);
          float col = mod(snappedIdx, uGridSize);
          float row = floor(snappedIdx / uGridSize);
          vec2 uv = vec2(
            (col + localCoord.x) / uGridSize,
            (row + localCoord.y) / uGridSize
          );
          return texture2D(uAtlas, uv);
        }

        float evalNyquistLodGlyph(vec4 texel, float shadeVal, float rawPxCss, float ptSizePhys, vec2 ptCoord) {
          vec2 centered = ptCoord - 0.5;
          float r = length(centered);
          float sigmaUv = max(0.22, 0.85 / max(ptSizePhys, 1.0));
          float softDot = exp(-0.5 * dot(centered, centered) / (sigmaUv * sigmaUv)) * smoothstep(0.50, 0.34, r);
          float dotWeighted = softDot * mix(0.78, 1.10, clamp(texel.b * 1.25, 0.0, 1.0));

          float weightEdge = mix(0.525, 0.455, smoothstep(0.06, 0.92, shadeVal));
          float sdfAa = clamp(0.95 / max(ptSizePhys, 1.0), 0.012, 0.16);
          float sdfGlyph = smoothstep(weightEdge - sdfAa, weightEdge + sdfAa, texel.r);
          float mipGlyph = texel.g;
          float textGlyph = mix(mipGlyph, sdfGlyph, smoothstep(5.2, 9.4, rawPxCss));

          float textFactor = smoothstep(3.2, 7.0, rawPxCss);
          return mix(dotWeighted, textGlyph, textFactor);
        }

        void main() {
          float closeAmt = smoothstep(5.5, 13.0, vRawPxCss);
          float edgeFade = smoothstep(
            mix(-0.12, -0.02, closeAmt),
            mix(0.16, 0.28, closeAmt),
            vFacing
          );
          if (edgeFade <= 0.0008) discard;
          // Close-up sculptural depth: keep front-facing glyphs crisp while grazing sides recede naturally
          float closeDepthShade = mix(1.0, mix(0.32, 1.08, smoothstep(0.05, 0.72, vFacing)), closeAmt * 0.75);

          float isIkedaNum = step(3.5, uScriptMode);
          float shadeEff = isIkedaNum > 0.5 ? pow(vShade, 1.15) : vShade;
          vec2 localCoord = mix(vec2(0.08), vec2(0.92), clamp(gl_PointCoord, 0.0, 1.0));

          vec4 texel;
          float glyph;
          if (isIkedaNum > 0.5) {
            texel = sampleGlyphCell(vDigitIdx, localCoord);
            glyph = evalNyquistLodGlyph(texel, shadeEff, vRawPxCss, vPtSizePhys, gl_PointCoord);
          } else if (uScriptMode > 2.5) {
            float ramp = clamp((vShade * vFlowMod) * 6.0, 0.0, 6.0);
            float idx0 = 1.0 + floor(ramp);
            float idx1 = 1.0 + min(6.0, floor(ramp) + 1.0);
            float blend = smoothstep(0.22, 0.78, fract(ramp));
            vec4 t0 = sampleGlyphCell(idx0, localCoord);
            vec4 t1 = sampleGlyphCell(idx1, localCoord);
            float g0 = evalNyquistLodGlyph(t0, shadeEff, vRawPxCss, vPtSizePhys, gl_PointCoord);
            float g1 = evalNyquistLodGlyph(t1, shadeEff, vRawPxCss, vPtSizePhys, gl_PointCoord);
            texel = mix(t0, t1, blend);
            glyph = mix(g0, g1, blend);
          } else {
            float rawCharIdx = uScriptMode > 1.5 ? vCharIdx.z : (uScriptMode > 0.5 ? vCharIdx.y : vCharIdx.x);
            float charIdx = floor(rawCharIdx + 0.5);
            if (charIdx < 0.5) discard;
            texel = sampleGlyphCell(charIdx, localCoord);
            glyph = evalNyquistLodGlyph(texel, shadeEff, vRawPxCss, vPtSizePhys, gl_PointCoord);
          }

          float isSelected = step(0.5, vMeshState.g);
          float isHovered = step(0.5, vMeshState.b);
          float isDimmed = step(0.5, vMeshState.a);
          float inkComp = mix(1.0, texel.a * 1.5, 0.55);
          float toneScale = vToneScale;

          vec3 outCol;
          float opacityWeight;

          if (uInvert > 0.5) {
            // LIGHT / INVERT MODE: dark architectural ink on bright paper (#F6F6F6)
            float inkDepth = clamp((1.0 - shadeEff) * 0.78 + (1.0 - clamp(vFacing, 0.0, 1.0)) * 0.30, 0.0, 1.0);
            if (uColorEnabled > 0.5) {
              float gray = dot(vColor, vec3(0.299, 0.587, 0.114));
              vec3 mutedRgb = mix(vec3(gray), vColor, 0.70);
              vec3 plateCol = mutedRgb * mix(0.52, 0.92, shadeEff) + vec3(0.04);
              if (isIkedaNum > 0.5) plateCol *= mix(0.90, 1.04, step(0.5, vBandTone));

              if (isSelected > 0.5) {
                outCol = mix(plateCol * 0.72, vec3(0.04), 0.28) * inkComp;
                opacityWeight = mix(0.84, 1.05, inkDepth) * mix(1.0, inkComp, 0.5);
              } else if (isDimmed > 0.5) {
                outCol = mix(plateCol, vec3(0.64), 0.56) * inkComp;
                opacityWeight = mix(0.44, 0.66, inkDepth) * mix(1.0, inkComp, 0.5);
              } else if (isHovered > 0.5) {
                outCol = plateCol * 0.85 * inkComp;
                opacityWeight = mix(0.68, 0.98, inkDepth) * mix(1.0, inkComp, 0.5);
              } else {
                outCol = plateCol * inkComp;
                opacityWeight = mix(0.48, 0.96, inkDepth) * mix(0.65, 1.0, toneScale) * mix(1.0, inkComp, 0.5);
              }
            } else {
              float boneShift = isIkedaNum > 0.5 ? 1.0 : mix(0.92, 1.08, vIsBone);
              if (isSelected > 0.5) {
                outCol = vec3(mix(0.10, 0.015, inkDepth)) * inkComp;
                opacityWeight = mix(0.84, 1.05, inkDepth) * mix(1.0, inkComp, 0.5);
              } else if (isHovered > 0.5) {
                outCol = vec3(mix(0.24, 0.06, inkDepth)) * boneShift * inkComp;
                opacityWeight = mix(0.68, 0.98, inkDepth) * mix(1.0, inkComp, 0.5);
              } else if (isDimmed > 0.5) {
                // Calm mid-light gray clearly distinct from #F6F6F6 background for easy clicking
                outCol = vec3(mix(0.66, 0.48, inkDepth)) * boneShift * inkComp;
                opacityWeight = mix(0.44, 0.66, inkDepth) * mix(1.0, inkComp, 0.5);
              } else {
                outCol = vec3(mix(0.38, 0.04, inkDepth)) * boneShift * inkComp;
                opacityWeight = mix(0.46, 0.96, inkDepth) * mix(0.65, 1.0, toneScale) * mix(1.0, inkComp, 0.5);
              }
            }
          } else if (uColorEnabled > 0.5) {
            float gray = dot(vColor, vec3(0.299, 0.587, 0.114));
            vec3 mutedRgb = mix(vec3(gray), vColor, 0.66);
            vec3 shadedCol = mutedRgb * mix(0.06, 1.02, shadeEff) * toneScale * vCloseBoost + vec3(vRim * 0.14 * toneScale);
            if (isIkedaNum > 0.5) shadedCol *= vBandTone;

            if (isSelected > 0.5) {
              outCol = mix(shadedCol * 1.18, vec3(0.98), 0.16 + vRim * 0.28) * inkComp;
              opacityWeight = mix(0.74, 1.05, shadeEff) * mix(1.0, inkComp, 0.5);
            } else if (isDimmed > 0.5) {
              outCol = (shadedCol * 0.46 + vec3(vRim * 0.18)) * inkComp;
              opacityWeight = mix(0.42, 0.68, shadeEff) * mix(1.0, inkComp, 0.5);
            } else if (isHovered > 0.5) {
              outCol = (shadedCol * 1.12 + vec3(vRim * 0.16)) * inkComp;
              opacityWeight = mix(0.54, 1.0, shadeEff) * mix(1.0, inkComp, 0.5);
            } else {
              outCol = shadedCol * inkComp;
              opacityWeight = mix(0.18, 1.0, smoothstep(0.0, 0.80, shadeEff)) * mix(0.50, 1.0, toneScale) * mix(1.0, inkComp, 0.5);
            }
          } else {
            vec3 muscleMono = vec3(0.99, 0.985, 0.975);
            vec3 boneMono = vec3(0.88, 0.91, 0.97);
            vec3 monoTone = isIkedaNum > 0.5 ? vec3(1.0) : mix(muscleMono, boneMono, vIsBone);
            float cadence = isIkedaNum > 0.5 ? vBandTone : 1.0;

            if (isSelected > 0.5) {
              float selLum = mix(0.32, 1.00, clamp(shadeEff * 1.18 + vRim * 0.38, 0.0, 1.0)) * vCloseBoost * inkComp;
              outCol = monoTone * selLum;
              opacityWeight = mix(0.74, 1.05, shadeEff) * mix(1.0, inkComp, 0.5);
            } else if (isHovered > 0.5) {
              float hovLum = mix(0.14, 0.98, clamp(shadeEff * 1.10 + vRim * 0.24, 0.0, 1.0)) * toneScale * vCloseBoost * cadence * inkComp;
              outCol = monoTone * hovLum;
              opacityWeight = mix(0.48, 1.0, shadeEff) * mix(1.0, inkComp, 0.5);
            } else if (isDimmed > 0.5) {
              // ~35-42% calm mid-tone + rim light so unselected muscles remain easily clickable
              outCol = monoTone * (mix(0.24, 0.44, shadeEff) * toneScale * inkComp + vRim * 0.22);
              opacityWeight = mix(0.42, 0.68, shadeEff) * mix(1.0, inkComp, 0.5);
            } else {
              outCol = monoTone * (mix(0.04, 1.00, shadeEff) * toneScale * vCloseBoost * cadence * inkComp);
              opacityWeight = mix(0.16, 1.0, smoothstep(0.0, 0.80, shadeEff)) * mix(0.50, 1.0, toneScale) * mix(1.0, inkComp, 0.5);
            }
          }

          float closeInkFactor = uInvert > 0.5 ? mix(1.0, closeDepthShade, 0.35) : 1.0;
          float closeColFactor = uInvert > 0.5 ? 1.0 : closeDepthShade;
          float ink = glyph * edgeFade * vEnergyAtten * opacityWeight * closeInkFactor * uMountFade;
          if (ink < 0.02) discard;
          vec3 rawCol = outCol * closeColFactor;
          // Soft highlight shoulder prevents close-up specular white clipping while preserving crisp legibility
          vec3 softCol = uInvert > 0.5 ? rawCol : (rawCol / (1.0 + max(vec3(0.0), rawCol - 0.86) * 0.65));
          vec3 finalCol = clamp(softCol, 0.0, 1.0);
          gl_FragColor = vec4(finalCol * ink, ink) * uAccumScale;
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
    });

    const mergedPoints = new THREE.Points(ptGeom, ptMat);
    mergedPoints.name = "ANATOMY_MERGED_GLYPHS";
    mergedPoints.renderOrder = 2;
    mergedPoints.frustumCulled = false;
    state.mergedPoints = mergedPoints;
    if (!preserveCamera) {
      state.mountFadeStartTs = performance.now();
    }
    pointsRoot.add(mergedPoints);

    resizeRenderer();
    if (!preserveCamera) {
      fitCameraToModel(false);
    }
    applyVisualState();
    if (!state.hasPlayedIntro) {
      triggerIntroOrbit();
      finishBootLoader();
    }
  }

  function buildFullBundleSync(meshes, totalTris, totalPoints, atlas, mobile) {
    const occPositions = new Float32Array(Math.max(3, totalTris * 9));
    const occNormalsI8 = new Int8Array(Math.max(3, totalTris * 9));
    const occMeshIdsU16 = new Uint16Array(Math.max(3, totalTris * 3));
    let occTriCursor = 0;

    for (let mIdx = 0; mIdx < meshes.length; mIdx++) {
      const mesh = meshes[mIdx];
      const sd = mesh.userData.surfData;
      if (!sd || !sd.worldPos || sd.triCount === 0) continue;
      const { worldPos, worldNorm, indexAttr, triCount } = sd;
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

        if (worldNorm) {
          occNormalsI8[pBase] = Math.round(Math.max(-1, Math.min(1, worldNorm[i0 * 3])) * 127);
          occNormalsI8[pBase + 1] = Math.round(Math.max(-1, Math.min(1, worldNorm[i0 * 3 + 1])) * 127);
          occNormalsI8[pBase + 2] = Math.round(Math.max(-1, Math.min(1, worldNorm[i0 * 3 + 2])) * 127);
          occNormalsI8[pBase + 3] = Math.round(Math.max(-1, Math.min(1, worldNorm[i1 * 3])) * 127);
          occNormalsI8[pBase + 4] = Math.round(Math.max(-1, Math.min(1, worldNorm[i1 * 3 + 1])) * 127);
          occNormalsI8[pBase + 5] = Math.round(Math.max(-1, Math.min(1, worldNorm[i1 * 3 + 2])) * 127);
          occNormalsI8[pBase + 6] = Math.round(Math.max(-1, Math.min(1, worldNorm[i2 * 3])) * 127);
          occNormalsI8[pBase + 7] = Math.round(Math.max(-1, Math.min(1, worldNorm[i2 * 3 + 1])) * 127);
          occNormalsI8[pBase + 8] = Math.round(Math.max(-1, Math.min(1, worldNorm[i2 * 3 + 2])) * 127);
        } else {
          occNormalsI8[pBase + 1] = 127;
          occNormalsI8[pBase + 4] = 127;
          occNormalsI8[pBase + 7] = 127;
        }

        const idBase = occTriCursor * 3;
        occMeshIdsU16[idBase] = mIdx;
        occMeshIdsU16[idBase + 1] = mIdx;
        occMeshIdsU16[idBase + 2] = mIdx;
        occTriCursor++;
      }
      mesh.userData.surfData = null;
      mesh.userData.texSampler = null;
    }

    const safePts = Math.max(1, totalPoints);
    const positions = new Float32Array(safePts * 3);
    const normalsI8 = new Int8Array(safePts * 3);
    const colorsU8 = new Uint8Array(safePts * 3);
    const charIdxU16 = new Uint16Array(safePts * 3);
    const meshMetaU8 = new Uint8Array(safePts * 4);
    const aoU8 = new Uint8Array(safePts);
    const flowColU16 = new Uint16Array(safePts);
    const pointOffsets = new Uint32Array(meshes.length);
    const pointCounts = new Uint32Array(meshes.length);

    const fallbackGlyphIdx = Math.max(1, atlas.charMap.get("M") || atlas.charMap.get("A") || 1);
    const toIdxArr = (phrase) => {
      const cleaned = String(phrase || "").replace(/\s+/g, "");
      const out = [];
      for (const ch of cleaned) {
        const idx = atlas.charMap.get(ch);
        if (idx !== undefined && idx > 0) out.push(idx);
      }
      return out.length > 0 ? out : [fallbackGlyphIdx];
    };

    let ptCursor = 0;
    for (let mIdx = 0; mIdx < meshes.length; mIdx++) {
      const mesh = meshes[mIdx];
      const pts = mesh.userData.sampledPoints || [];
      const isBoneByte = mesh.userData.isBone ? 255 : 0;
      const toneByte = Math.round(Math.max(0, Math.min(1, mesh.userData.toneScale !== undefined ? mesh.userData.toneScale : 1.0)) * 255);
      const sizeByte = Math.round(Math.max(0, Math.min(1, mesh.userData.sizeScale !== undefined ? mesh.userData.sizeScale : 1.0)) * 255);

      const terms = getMeshTermSet(mesh.name, Boolean(mesh.userData.isBone));
      mesh.userData.terms = terms;
      const koArr = toIdxArr(terms.ko);
      const hanjaArr = toIdxArr(terms.hanja);
      const engArr = toIdxArr(terms.eng);

      pointOffsets[mIdx] = ptCursor;
      pointCounts[mIdx] = pts.length;
      mesh.userData.pointOffset = ptCursor;
      mesh.userData.pointCount = pts.length;

      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const gIdx = ptCursor + i;
        const i3 = gIdx * 3;
        positions[i3] = p.x;
        positions[i3 + 1] = p.y;
        positions[i3 + 2] = p.z;
        normalsI8[i3] = Math.round(Math.max(-1, Math.min(1, p.nx)) * 127);
        normalsI8[i3 + 1] = Math.round(Math.max(-1, Math.min(1, p.ny)) * 127);
        normalsI8[i3 + 2] = Math.round(Math.max(-1, Math.min(1, p.nz)) * 127);
        colorsU8[i3] = Math.round(Math.max(0, Math.min(1, p.r)) * 255);
        colorsU8[i3 + 1] = Math.round(Math.max(0, Math.min(1, p.g)) * 255);
        colorsU8[i3 + 2] = Math.round(Math.max(0, Math.min(1, p.b)) * 255);

        const colIdx = p.col || 0;
        charIdxU16[i3] = koArr[colIdx % koArr.length];
        charIdxU16[i3 + 1] = hanjaArr[colIdx % hanjaArr.length];
        charIdxU16[i3 + 2] = engArr[colIdx % engArr.length];

        const i4 = gIdx * 4;
        meshMetaU8[i4] = mIdx & 255;
        meshMetaU8[i4 + 1] = isBoneByte;
        meshMetaU8[i4 + 2] = toneByte;
        meshMetaU8[i4 + 3] = sizeByte;

        aoU8[gIdx] = Math.round(Math.max(0, Math.min(1, (p.ao !== undefined ? p.ao : 1.0) / 1.5)) * 255);
        flowColU16[gIdx] = colIdx & 65535;
      }
      ptCursor += pts.length;
      mesh.userData.sampledPoints = null;
    }

    return {
      schema: CACHE_SCHEMA_VERSION,
      dbSig: computeDbSig(),
      tex: atlas.tex,
      atlasDim: atlas.atlasDim,
      atlasData: atlas.atlasData,
      gridSize: atlas.gridSize,
      digitBase: atlas.digitBase,
      chars: atlas.chars,
      charMap: atlas.charMap,
      totalPoints: ptCursor,
      totalTris: occTriCursor,
      positions: ptCursor === safePts ? positions : positions.subarray(0, ptCursor * 3),
      normalsI8: ptCursor === safePts ? normalsI8 : normalsI8.subarray(0, ptCursor * 3),
      colorsU8: ptCursor === safePts ? colorsU8 : colorsU8.subarray(0, ptCursor * 3),
      charIdxU16: ptCursor === safePts ? charIdxU16 : charIdxU16.subarray(0, ptCursor * 3),
      meshMetaU8: ptCursor === safePts ? meshMetaU8 : meshMetaU8.subarray(0, ptCursor * 4),
      aoU8: ptCursor === safePts ? aoU8 : aoU8.subarray(0, ptCursor),
      flowColU16: ptCursor === safePts ? flowColU16 : flowColU16.subarray(0, ptCursor),
      occPositions: occTriCursor === totalTris ? occPositions : occPositions.subarray(0, occTriCursor * 9),
      occNormalsI8: occTriCursor === totalTris ? occNormalsI8 : occNormalsI8.subarray(0, occTriCursor * 9),
      occMeshIdsU16: occTriCursor === totalTris ? occMeshIdsU16 : occMeshIdsU16.subarray(0, occTriCursor * 3),
      pointOffsets,
      pointCounts,
    };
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
        uInvert: { value: state.invertMode ? 1.0 : 0.0 },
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
        uniform float uInvert;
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
          if (uInvert > 0.5) {
            if (uColorEnabled > 0.5) {
              vec3 texRgb = uHasOrigTex > 0.5 ? texture2D(uOrigTex, vUv).rgb : uOrigColor;
              float g = dot(texRgb, vec3(0.299, 0.587, 0.114));
              vec3 mutedRgb = mix(vec3(g), texRgb, 0.68);
              col = mutedRgb * mix(0.55, 0.96, lightScalar) + vec3(spec * 0.35);
              if (uSelected > 0.5) col = col * 0.78;
              else if (uDimmed > 0.5) col = mix(col, vec3(0.72), 0.52);
              else if (uHovered > 0.5) col = col * 0.88;
            } else {
              float shade = 1.0 - lightScalar;
              float v = mix(0.46, 0.10, shade) * (uIsBone > 0.5 ? 1.06 : 0.94);
              if (uSelected > 0.5) v = mix(0.20, 0.03, shade);
              else if (uHovered > 0.5) v = mix(0.32, 0.07, shade);
              else if (uDimmed > 0.5) v = mix(0.76, 0.56, shade);
              col = vec3(v);
            }
          } else if (uColorEnabled > 0.5) {
            vec3 texRgb = uHasOrigTex > 0.5 ? texture2D(uOrigTex, vUv).rgb : uOrigColor;
            float g = dot(texRgb, vec3(0.299, 0.587, 0.114));
            vec3 mutedRgb = mix(vec3(g), texRgb, 0.68);
            col = mutedRgb * lightScalar + vec3(spec * 0.7);
            if (uSelected > 0.5) col = col * 1.18 + vec3(0.22 * fresnel);
            else if (uDimmed > 0.5) col = col * 0.48 + vec3(0.10 * fresnel);
            else if (uHovered > 0.5) col = col * 1.10 + vec3(0.12 * fresnel);
          } else {
            float baseTone = uIsBone > 0.5 ? 0.66 : 0.78;
            if (uSelected > 0.5) baseTone = 0.92;
            else if (uHovered > 0.5) baseTone = 0.84;
            else if (uDimmed > 0.5) baseTone *= 0.46;
            float v = 0.08 + baseTone * lightScalar + spec * (uSelected > 0.5 ? 0.8 : 0.35) + (uSelected > 0.5 ? 0.22 : (uDimmed > 0.5 ? 0.14 : 0.10)) * fresnel;
            col = vec3(v);
          }
          gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
        }
      `,
    });
  }

  function cancelActiveWorker() {
    if (state.activeWorker) {
      try {
        state.activeWorker.terminate();
      } catch (_err) {
        // Ignore
      }
      state.activeWorker = null;
    }
    state.activeWorkerJobId++;
  }

  function clearSceneAssets() {
    cancelActiveWorker();
    disposePointCloudAssets();
    state.hasMountedPointCloud = false;
    state.mountedFromCache = false;
    state.mountedDbSig = null;

    while (modelRoot.children.length > 0) {
      modelRoot.remove(modelRoot.children[0]);
    }
  }

  function rebuildAllGlyphIndices() {
    if (!state.meshes.length || !state.mergedPoints) return;

    let needAtlasRebuild = !state.atlasInfo || !state.atlasInfo.charMap;
    if (!needAtlasRebuild) {
      const charMap = state.atlasInfo.charMap;
      for (const mesh of state.meshes) {
        const terms = getMeshTermSet(mesh.name, Boolean(mesh.userData.isBone));
        mesh.userData.terms = terms;
        const combined = terms.ko + terms.hanja + terms.eng;
        for (const ch of combined) {
          if (!charMap.has(ch)) {
            needAtlasRebuild = true;
            break;
          }
        }
        if (needAtlasRebuild) break;
      }
    }

    if (needAtlasRebuild) {
      if (state.atlasInfo && state.atlasInfo.tex) {
        state.atlasInfo.tex.dispose();
      }
      const atlas = buildMultiScaleSdfAtlas(state.meshes, isMobileViewport());
      state.atlasInfo = atlas;
      const pu = state.mergedPoints.material.uniforms;
      pu.uAtlas.value = atlas.tex;
      pu.uGridSize.value = atlas.gridSize;
      pu.uDigitBase.value = atlas.digitBase || 34;
    }

    const charIdxAttr = state.mergedPoints.geometry.attributes.aCharIdx;
    fillMergedPointCharIndices(state.meshes, charIdxAttr, state.atlasInfo);
    updatePhraseTexture();
    state.mountedDbSig = computeDbSig();
  }

  function updatePhraseTexture() {
    if (!state.phraseData || !state.phraseTex || !state.atlasInfo || !state.atlasInfo.charMap) return;
    const pData = state.phraseData;
    pData.fill(0);
    const cmap = state.atlasInfo.charMap;
    const key = state.scriptMode === "hanja" ? "hanja" : (state.scriptMode === "eng" ? "eng" : "ko");
    const count = Math.min(256, state.meshes.length);
    for (let mIdx = 0; mIdx < count; mIdx++) {
      const mesh = state.meshes[mIdx];
      const terms = mesh.userData.terms || getMeshTermSet(mesh.name, Boolean(mesh.userData.isBone));
      const str = String(terms[key] || terms.eng || "MUSCLE").replace(/\s+/g, "");
      const idxs = [];
      for (const ch of str) {
        const ci = cmap.get(ch);
        if (ci !== undefined && ci > 0) idxs.push(ci);
        if (idxs.length >= 63) break;
      }
      if (idxs.length === 0) idxs.push(Math.max(1, cmap.get("M") || 1));
      const rowOff = mIdx * 64 * 4;
      pData[rowOff] = idxs.length & 255;
      for (let k = 0; k < idxs.length; k++) {
        const off = rowOff + (k + 1) * 4;
        pData[off] = idxs[k] & 255;
        pData[off + 1] = (idxs[k] >> 8) & 255;
      }
    }
    state.phraseTex.needsUpdate = true;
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
          const nextSig = computeDbSig();
          if (state.meshes.length > 0 && state.mergedPoints && nextSig !== state.mountedDbSig) {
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

  function normalizeSceneRoot(rootObj) {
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
  }

  function normalizeAndIndexRoot(rootObj, mobile) {
    normalizeSceneRoot(rootObj);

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

      let toneScale = isBone ? 0.86 : 1.0;
      if (suppressGlyphs) toneScale = 0.0;
      else if (/(aponeurosis|fascia|tendon)/i.test(child.name)) toneScale = 0.90;
      else if (/^eyes$/i.test(child.name)) toneScale = 0.62;
      else if (/^orbicularis_oris$/i.test(child.name)) toneScale = 0.90;
      else if (/^orbicularis_oculi$/i.test(child.name)) toneScale = 0.92;

      child.userData.isBone = isBone;
      child.userData.isHead = isHead;
      child.userData.isFacialMuscle = isFacialMuscle;
      child.userData.suppressGlyphs = suppressGlyphs;
      child.userData.toneScale = toneScale;
      const isExtremity = /(phalan|carpal|metacarp|tarsal|metatars|pollicis|hallucis|digiti|digitorum|lumbrical|inteross|hand|finger|toe|abductor_digiti|opponens)/i.test(child.name);
      child.userData.sizeScale = isHead ? (mobile ? 0.80 : 0.76) : (isExtremity ? (mobile ? 0.70 : 0.66) : 1.0);
      child.userData.origMat = origMat;
      child.userData.meshViewMat = createSolidMeshViewMaterial(child, origMat);
      child.material = child.userData.meshViewMat;
      child.userData.meshIndex = rawMeshes.length;
      child.userData.cachedBox = new THREE.Box3().setFromObject(child);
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

    return { rawMeshes, headCenter };
  }

  function hydratePickingModelFromGlb(rootObj) {
    while (modelRoot.children.length > 0) {
      modelRoot.remove(modelRoot.children[0]);
    }
    normalizeSceneRoot(rootObj);

    const byName = new Map();
    const realList = [];
    rootObj.traverse((child) => {
      if (!child.isMesh || child.userData.nonInteractive) return;
      if (!child.name) child.name = `Mesh_${realList.length + 1}`;
      byName.set(child.name, child);
      realList.push(child);
    });

    const isTypo = state.renderMode === "typo";
    const prevSelName = state.selectedMesh ? state.selectedMesh.name : null;
    const prevHovName = state.hoveredMesh ? state.hoveredMesh.name : null;

    for (let i = 0; i < state.meshes.length; i++) {
      const slot = state.meshes[i];
      const real = byName.get(slot.name) || realList[i];
      if (!real) continue;

      const origMat = Array.isArray(real.material) ? real.material[0] : real.material;
      real.userData.isBone = slot.userData.isBone;
      real.userData.isHead = slot.userData.isHead;
      real.userData.isFacialMuscle = slot.userData.isFacialMuscle;
      real.userData.suppressGlyphs = slot.userData.suppressGlyphs;
      real.userData.toneScale = slot.userData.toneScale;
      real.userData.sizeScale = slot.userData.sizeScale;
      real.userData.terms = slot.userData.terms;
      real.userData.pointOffset = slot.userData.pointOffset;
      real.userData.pointCount = slot.userData.pointCount;
      real.userData.cachedBox = slot.userData.cachedBox;
      real.userData.meshIndex = i;
      real.userData.origMat = origMat;
      real.userData.meshViewMat = createSolidMeshViewMaterial(real, origMat);
      real.material = real.userData.meshViewMat;
      real.layers.set(isTypo ? 1 : 0);

      state.meshes[i] = real;
      if (prevSelName && real.name === prevSelName) state.selectedMesh = real;
      if (prevHovName && real.name === prevHovName) state.hoveredMesh = real;
    }

    applyVisualState();
  }

  function extractRawMeshesForWorker(rawMeshes) {
    const vTmp = new THREE.Vector3();
    const nTmp = new THREE.Vector3();
    const extracted = [];
    let totalRawVerts = 0;
    let totalTris = 0;

    for (let mIdx = 0; mIdx < rawMeshes.length; mIdx++) {
      const mesh = rawMeshes[mIdx];
      const geom = mesh.geometry;
      if (!geom || !geom.attributes.position) {
        extracted.push({ positions: null, normals: null, indices: null, vertColorsU8: null, fallbackRgb: [194, 72, 63], vertCount: 0, triCount: 0 });
        continue;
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
      const positions = new Float32Array(vertCount * 3);
      const normals = new Float32Array(vertCount * 3);

      const origMat = mesh.userData.origMat;
      const origMap = origMat && origMat.map ? origMat.map : null;
      const origColor = origMat && origMat.color ? origMat.color : new THREE.Color(0xc2483f);
      const sampler = origMap ? getTextureSampler(origMap) : null;
      const fallbackRgb = [
        Math.round(Math.max(0, Math.min(1, origColor.r)) * 255),
        Math.round(Math.max(0, Math.min(1, origColor.g)) * 255),
        Math.round(Math.max(0, Math.min(1, origColor.b)) * 255),
      ];
      const vertColorsU8 = sampler && uvAttr ? new Uint8Array(vertCount * 3) : null;

      for (let i = 0; i < vertCount; i++) {
        vTmp.fromBufferAttribute(posAttr, i).applyMatrix4(matW);
        const i3 = i * 3;
        positions[i3] = vTmp.x;
        positions[i3 + 1] = vTmp.y;
        positions[i3 + 2] = vTmp.z;

        if (normAttr) {
          nTmp.fromBufferAttribute(normAttr, i).applyMatrix3(normMat).normalize();
        } else {
          nTmp.set(0, 1, 0);
        }
        normals[i3] = nTmp.x;
        normals[i3 + 1] = nTmp.y;
        normals[i3 + 2] = nTmp.z;

        if (vertColorsU8) {
          const rgb = sampleTexColor(sampler, uvAttr.getX(i), uvAttr.getY(i), origColor);
          vertColorsU8[i3] = Math.round(Math.max(0, Math.min(1, rgb[0])) * 255);
          vertColorsU8[i3 + 1] = Math.round(Math.max(0, Math.min(1, rgb[1])) * 255);
          vertColorsU8[i3 + 2] = Math.round(Math.max(0, Math.min(1, rgb[2])) * 255);
        }
      }

      let indices = null;
      if (indexAttr) {
        indices = new Uint32Array(indexAttr.count);
        for (let k = 0; k < indexAttr.count; k++) {
          indices[k] = indexAttr.getX(k);
        }
      }
      const triCount = indices ? Math.floor(indices.length / 3) : Math.floor(vertCount / 3);
      totalRawVerts += vertCount;
      totalTris += triCount;

      extracted.push({ positions, normals, indices, vertColorsU8, fallbackRgb, vertCount, triCount });
    }

    return { extracted, totalRawVerts, totalTris };
  }

  function buildInstantPreviewBundle(rawMeshes, extractedInfo, sheet, mobile) {
    const { extracted, totalRawVerts, totalTris } = extractedInfo;
    const targetPts = mobile ? 35000 : 55000;
    const stride = Math.max(1, Math.floor(totalRawVerts / Math.max(1, targetPts)));

    const maxPreviewPts = Math.max(1, Math.ceil(totalRawVerts / stride) + rawMeshes.length);
    const positions = new Float32Array(maxPreviewPts * 3);
    const normalsI8 = new Int8Array(maxPreviewPts * 3);
    const colorsU8 = new Uint8Array(maxPreviewPts * 3);
    const charIdxU16 = new Uint16Array(maxPreviewPts * 3);
    const meshMetaU8 = new Uint8Array(maxPreviewPts * 4);
    const aoU8 = new Uint8Array(maxPreviewPts);
    const flowColU16 = new Uint16Array(maxPreviewPts);

    const occPositions = new Float32Array(Math.max(3, totalTris * 9));
    const occNormalsI8 = new Int8Array(Math.max(3, totalTris * 9));
    const occMeshIdsU16 = new Uint16Array(Math.max(3, totalTris * 3));

    const pointOffsets = new Uint32Array(rawMeshes.length);
    const pointCounts = new Uint32Array(rawMeshes.length);

    const fallbackWorkerGlyph = Math.max(1, sheet.charMap.get("M") || sheet.charMap.get("A") || 1);
    const toIdxArr = (phrase) => {
      const cleaned = String(phrase || "").replace(/\s+/g, "");
      const out = [];
      for (const ch of cleaned) {
        const idx = sheet.charMap.get(ch);
        if (idx !== undefined && idx > 0) out.push(idx);
      }
      return out.length > 0 ? out : [fallbackWorkerGlyph];
    };

    let ptCursor = 0;
    let occTriCursor = 0;

    for (let mIdx = 0; mIdx < rawMeshes.length; mIdx++) {
      const mesh = rawMeshes[mIdx];
      const ex = extracted[mIdx];
      const { positions: wPos, normals: wNorm, indices, vertColorsU8, fallbackRgb, vertCount, triCount } = ex;

      if (wPos && triCount > 0) {
        for (let t = 0; t < triCount; t++) {
          const i0 = indices ? indices[t * 3] : t * 3;
          const i1 = indices ? indices[t * 3 + 1] : t * 3 + 1;
          const i2 = indices ? indices[t * 3 + 2] : t * 3 + 2;
          const pBase = occTriCursor * 9;
          occPositions[pBase] = wPos[i0 * 3];
          occPositions[pBase + 1] = wPos[i0 * 3 + 1];
          occPositions[pBase + 2] = wPos[i0 * 3 + 2];
          occPositions[pBase + 3] = wPos[i1 * 3];
          occPositions[pBase + 4] = wPos[i1 * 3 + 1];
          occPositions[pBase + 5] = wPos[i1 * 3 + 2];
          occPositions[pBase + 6] = wPos[i2 * 3];
          occPositions[pBase + 7] = wPos[i2 * 3 + 1];
          occPositions[pBase + 8] = wPos[i2 * 3 + 2];

          occNormalsI8[pBase] = Math.round(Math.max(-1, Math.min(1, wNorm[i0 * 3])) * 127);
          occNormalsI8[pBase + 1] = Math.round(Math.max(-1, Math.min(1, wNorm[i0 * 3 + 1])) * 127);
          occNormalsI8[pBase + 2] = Math.round(Math.max(-1, Math.min(1, wNorm[i0 * 3 + 2])) * 127);
          occNormalsI8[pBase + 3] = Math.round(Math.max(-1, Math.min(1, wNorm[i1 * 3])) * 127);
          occNormalsI8[pBase + 4] = Math.round(Math.max(-1, Math.min(1, wNorm[i1 * 3 + 1])) * 127);
          occNormalsI8[pBase + 5] = Math.round(Math.max(-1, Math.min(1, wNorm[i1 * 3 + 2])) * 127);
          occNormalsI8[pBase + 6] = Math.round(Math.max(-1, Math.min(1, wNorm[i2 * 3])) * 127);
          occNormalsI8[pBase + 7] = Math.round(Math.max(-1, Math.min(1, wNorm[i2 * 3 + 1])) * 127);
          occNormalsI8[pBase + 8] = Math.round(Math.max(-1, Math.min(1, wNorm[i2 * 3 + 2])) * 127);

          const idBase = occTriCursor * 3;
          occMeshIdsU16[idBase] = mIdx;
          occMeshIdsU16[idBase + 1] = mIdx;
          occMeshIdsU16[idBase + 2] = mIdx;
          occTriCursor++;
        }
      }

      pointOffsets[mIdx] = ptCursor;
      if (!wPos || vertCount === 0 || mesh.userData.suppressGlyphs) {
        pointCounts[mIdx] = 0;
        continue;
      }

      const terms = mesh.userData.terms || getMeshTermSet(mesh.name, Boolean(mesh.userData.isBone));
      const koArr = toIdxArr(terms.ko);
      const hanjaArr = toIdxArr(terms.hanja);
      const engArr = toIdxArr(terms.eng);

      const isBoneByte = mesh.userData.isBone ? 255 : 0;
      const toneByte = Math.round(Math.max(0, Math.min(1, mesh.userData.toneScale !== undefined ? mesh.userData.toneScale : 1.0)) * 255);
      const sizeByte = Math.round(Math.max(0, Math.min(1, (mesh.userData.sizeScale || 1.0))) * 255);

      let meshPts = 0;
      for (let v = 0; v < vertCount && ptCursor < maxPreviewPts; v += stride) {
        const v3 = v * 3;
        const nx = wNorm[v3];
        const ny = wNorm[v3 + 1];
        const nz = wNorm[v3 + 2];
        const g3 = ptCursor * 3;

        positions[g3] = wPos[v3] + nx * 0.0004;
        positions[g3 + 1] = wPos[v3 + 1] + ny * 0.0004;
        positions[g3 + 2] = wPos[v3 + 2] + nz * 0.0004;

        normalsI8[g3] = Math.round(Math.max(-1, Math.min(1, nx)) * 127);
        normalsI8[g3 + 1] = Math.round(Math.max(-1, Math.min(1, ny)) * 127);
        normalsI8[g3 + 2] = Math.round(Math.max(-1, Math.min(1, nz)) * 127);

        colorsU8[g3] = vertColorsU8 ? vertColorsU8[v3] : fallbackRgb[0];
        colorsU8[g3 + 1] = vertColorsU8 ? vertColorsU8[v3 + 1] : fallbackRgb[1];
        colorsU8[g3 + 2] = vertColorsU8 ? vertColorsU8[v3 + 2] : fallbackRgb[2];

        charIdxU16[g3] = koArr[meshPts % koArr.length];
        charIdxU16[g3 + 1] = hanjaArr[meshPts % hanjaArr.length];
        charIdxU16[g3 + 2] = engArr[meshPts % engArr.length];

        const g4 = ptCursor * 4;
        meshMetaU8[g4] = mIdx & 255;
        meshMetaU8[g4 + 1] = isBoneByte;
        meshMetaU8[g4 + 2] = toneByte;
        meshMetaU8[g4 + 3] = sizeByte;
        aoU8[ptCursor] = 170;
        flowColU16[ptCursor] = meshPts & 65535;

        ptCursor++;
        meshPts++;
      }
      pointCounts[mIdx] = meshPts;
    }

    return {
      schema: CACHE_SCHEMA_VERSION,
      dbSig: computeDbSig(),
      atlasDim: sheet.atlasDim,
      atlasData: sheet.previewAtlasData,
      gridSize: sheet.gridSize,
      digitBase: sheet.digitBase,
      chars: sheet.chars,
      charMap: sheet.charMap,
      totalPoints: ptCursor,
      totalTris: occTriCursor,
      positions: positions.subarray(0, ptCursor * 3),
      normalsI8: normalsI8.subarray(0, ptCursor * 3),
      colorsU8: colorsU8.subarray(0, ptCursor * 3),
      charIdxU16: charIdxU16.subarray(0, ptCursor * 3),
      meshMetaU8: meshMetaU8.subarray(0, ptCursor * 4),
      aoU8: aoU8.subarray(0, ptCursor),
      flowColU16: flowColU16.subarray(0, ptCursor),
      occPositions: occPositions.subarray(0, occTriCursor * 9),
      occNormalsI8: occNormalsI8.subarray(0, occTriCursor * 9),
      occMeshIdsU16: occMeshIdsU16.subarray(0, occTriCursor * 3),
      pointOffsets,
      pointCounts,
    };
  }

  function buildFullSceneSync(rawMeshes, headCenter, mobile) {
    const atlas = buildMultiScaleSdfAtlas(rawMeshes, mobile);
    const globalGrid = new Map();
    let totalTris = 0;
    let totalPoints = 0;

    const getPriority = (m) => {
      if (!m.userData.isBone) return 0;
      if (/(cartilage|tendon|aponeurosis|fascia|ligament|eye)/i.test(m.name)) return 1;
      return 2;
    };
    const sampleOrder = [...rawMeshes].sort((a, b) => getPriority(a) - getPriority(b));

    for (const mesh of sampleOrder) {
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
      const origColor = origMat && origMat.color ? origMat.color : new THREE.Color(0xc2483f);
      const sampler = origMap ? getTextureSampler(origMap) : null;

      const pts = sampleMeshContourRows(mesh, surf, mesh.userData.isBone, mobile, sampler, origColor, {
        suppressGlyphs: mesh.userData.suppressGlyphs,
        sizeScale: mesh.userData.sizeScale,
        globalGrid,
      });
      mesh.userData.sampledPoints = pts;
      totalPoints += pts.length;
    }

    return buildFullBundleSync(rawMeshes, totalTris, totalPoints, atlas, mobile);
  }

  function buildCacheableBundleMeta(hdBundle, rawMeshes) {
    const meshMetas = rawMeshes.map((mesh, idx) => {
      const b = mesh.userData.cachedBox || new THREE.Box3();
      return {
        name: mesh.name,
        isBone: Boolean(mesh.userData.isBone),
        isHead: Boolean(mesh.userData.isHead),
        isFacialMuscle: Boolean(mesh.userData.isFacialMuscle),
        suppressGlyphs: Boolean(mesh.userData.suppressGlyphs),
        toneScale: mesh.userData.toneScale !== undefined ? mesh.userData.toneScale : 1.0,
        sizeScale: mesh.userData.sizeScale !== undefined ? mesh.userData.sizeScale : 1.0,
        terms: mesh.userData.terms || getMeshTermSet(mesh.name, Boolean(mesh.userData.isBone)),
        pointOffset: hdBundle.pointOffsets ? hdBundle.pointOffsets[idx] : 0,
        pointCount: hdBundle.pointCounts ? hdBundle.pointCounts[idx] : 0,
        bboxMin: b.isEmpty() ? [0, 0, 0] : [b.min.x, b.min.y, b.min.z],
        bboxMax: b.isEmpty() ? [0, 0, 0] : [b.max.x, b.max.y, b.max.z],
      };
    });
    return {
      schema: CACHE_SCHEMA_VERSION,
      dbSig: hdBundle.dbSig,
      atlasDim: hdBundle.atlasDim,
      atlasData: hdBundle.atlasData,
      gridSize: hdBundle.gridSize,
      digitBase: hdBundle.digitBase,
      chars: hdBundle.chars,
      totalPoints: hdBundle.totalPoints,
      totalTris: hdBundle.totalTris,
      positions: hdBundle.positions,
      normalsI8: hdBundle.normalsI8,
      colorsU8: hdBundle.colorsU8,
      charIdxU16: hdBundle.charIdxU16,
      meshMetaU8: hdBundle.meshMetaU8,
      aoU8: hdBundle.aoU8,
      flowColU16: hdBundle.flowColU16,
      occPositions: hdBundle.occPositions,
      occNormalsI8: hdBundle.occNormalsI8,
      occMeshIdsU16: hdBundle.occMeshIdsU16,
      pointOffsets: hdBundle.pointOffsets,
      pointCounts: hdBundle.pointCounts,
      meshMetas,
      defaultCamPos: state.defaultCamPos.toArray(),
      defaultTarget: state.defaultTarget.toArray(),
    };
  }

  function registerLoadedObject(rootObj, label, isLiveModel = false) {
    clearSceneAssets();
    const mobile = isMobileViewport();
    const { rawMeshes, headCenter } = normalizeAndIndexRoot(rootObj, mobile);
    state.meshes = rawMeshes;

    const fullBundle = buildFullSceneSync(rawMeshes, headCenter, mobile);
    mountPackedPointCloud(fullBundle, mobile, false);

    state.selectedMesh = null;
    state.hoveredMesh = null;
    state.hiddenMeshes.clear();
    state.isIsolated = false;

    if (modelStatusEl) {
      modelStatusEl.textContent = label;
      modelStatusEl.classList.toggle("is-live", isLiveModel);
    }
    if (meshCounterEl) {
      meshCounterEl.textContent = `${state.meshes.length} MESH · ${Math.round(fullBundle.totalPoints / 1000)}K PT`;
    }

    renderMeshChips(searchEl ? searchEl.value : "");
    renderDetailPanel(false);
  }

  function tryMountCachedBundle(cached) {
    if (!cached || !Array.isArray(cached.meshMetas) || cached.meshMetas.length === 0) return false;
    if (state.hasMountedPointCloud || state.mountedFromCache) return false;

    const mobile = isMobileViewport();
    hideLockOverlay();
    state.mountedFromCache = true;
    state.selectedMesh = null;
    state.hoveredMesh = null;
    state.hiddenMeshes.clear();
    state.isIsolated = false;

    state.meshes = cached.meshMetas.map((mm, idx) => {
      const ph = new THREE.Object3D();
      ph.name = mm.name;
      ph.visible = true;
      ph.userData = {
        isPlaceholder: true,
        isBone: Boolean(mm.isBone),
        isHead: Boolean(mm.isHead),
        isFacialMuscle: Boolean(mm.isFacialMuscle),
        suppressGlyphs: Boolean(mm.suppressGlyphs),
        toneScale: mm.toneScale !== undefined ? mm.toneScale : 1.0,
        sizeScale: mm.sizeScale !== undefined ? mm.sizeScale : 1.0,
        terms: mm.terms || getMeshTermSet(mm.name, Boolean(mm.isBone)),
        meshIndex: idx,
        pointOffset: mm.pointOffset || 0,
        pointCount: mm.pointCount || 0,
        cachedBox: new THREE.Box3(
          new THREE.Vector3(...(mm.bboxMin || [0, 0, 0])),
          new THREE.Vector3(...(mm.bboxMax || [0, 0, 0]))
        ),
      };
      return ph;
    });

    mountPackedPointCloud(cached, mobile, false);

    if (modelStatusEl) {
      modelStatusEl.textContent = "MODEL: LIVE";
      modelStatusEl.classList.add("is-live");
    }
    if (meshCounterEl) {
      meshCounterEl.textContent = `${state.meshes.length} MESH · ${Math.round(cached.totalPoints / 1000)}K PT`;
    }

    const readyMs = Math.round(performance.now() - bootStartTs);
    window.__avBootTiming.readyMs = readyMs;
    window.__avBootTiming.cacheHit = 1;
    hostEl.dataset.bootMs = String(readyMs);
    hostEl.dataset.cacheHit = "1";

    if (state.musclesData.length > 0 && computeDbSig() !== state.mountedDbSig) {
      rebuildAllGlyphIndices();
    }

    renderMeshChips(searchEl ? searchEl.value : "");
    renderDetailPanel(false);
    return true;
  }

  function computeModelBounds() {
    const box = new THREE.Box3();
    if (modelRoot.children.length > 0) {
      box.setFromObject(modelRoot);
    }
    if (box.isEmpty() && state.meshes.length > 0) {
      for (let i = 0; i < state.meshes.length; i++) {
        const cb = state.meshes[i].userData && state.meshes[i].userData.cachedBox;
        if (cb && !cb.isEmpty()) box.union(cb);
      }
    }
    if (box.isEmpty()) {
      box.set(new THREE.Vector3(-0.31, 0, -0.18), new THREE.Vector3(0.31, 1.8, 0.18));
    }
    return box;
  }

  function fitCameraToModel(smooth = false) {
    const box = computeModelBounds();
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    box.getCenter(center);
    box.getSize(size);
    const h = Math.max(size.y, 1.5);
    const w = Math.max(size.x, 0.55);

    const aspect = Math.max(camera.aspect || (hostEl.clientWidth / Math.max(1, hostEl.clientHeight)) || 1, 0.45);
    const isPortraitMobile = aspect < 0.85;
    // 모바일 세로형 캔버스에서는 머리~하단 전체가 중앙에 여유 있게 들어오도록 보정
    const targetY = isPortraitMobile ? box.min.y + h * 0.56 : box.min.y + h * 0.67;
    const desiredVisibleH = isPortraitMobile ? h * 0.96 : h * 0.72;
    const tanHalfFov = Math.tan(THREE.MathUtils.degToRad((camera.fov || 42) * 0.5));
    const distV = (desiredVisibleH * 0.5) / tanHalfFov;
    const distH = ((isPortraitMobile ? w * 1.32 : w * 1.25) * 0.5) / (tanHalfFov * aspect);
    const dist = Math.max(distV, distH);

    state.defaultTarget.set(center.x, targetY, center.z);
    state.defaultCamPos.set(center.x, targetY + h * 0.03, center.z + dist);
    state.introAnim = null;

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

  function triggerIntroOrbit() {
    if (state.hasPlayedIntro) return;
    state.hasPlayedIntro = true;
    state.camAnim = null;

    const box = computeModelBounds();
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    box.getCenter(center);
    box.getSize(size);
    const h = Math.max(size.y, 1.5);

    const endTarget = state.defaultTarget.clone();
    const endPos = state.defaultCamPos.clone();
    const endOffset = endPos.clone().sub(endTarget);
    const endRadius = Math.hypot(endOffset.x, endOffset.z) || 1.7;
    const endYOffset = endOffset.y;
    const endAzimuth = Math.atan2(endOffset.x, endOffset.z);

    // 1번 안 강화: 대흉근 정면 초근접 활자 클로즈업(1.35초 체류) -> 느리고 우아하게 회전하며 상반신 기본 뷰로 줌아웃(3.2초)
    const startTarget = new THREE.Vector3(center.x, box.min.y + h * 0.75, center.z + 0.11);
    const startRadius = 0.135;
    const startAzimuth = endAzimuth - Math.PI * 0.16;
    const startYOffset = 0.01;

    controls.target.copy(startTarget);
    camera.position.set(
      startTarget.x + Math.sin(startAzimuth) * startRadius,
      startTarget.y + startYOffset,
      startTarget.z + Math.cos(startAzimuth) * startRadius
    );
    controls.update();

    state.introAnim = {
      startTs: performance.now() + 140,
      holdMs: 1350,
      duration: 3200,
      startRadius,
      endRadius,
      startAzimuth,
      endAzimuth,
      startYOffset,
      endYOffset,
      startTarget,
      endTarget,
    };
  }

  function focusCameraOnMesh(mesh) {
    if (!mesh) return;
    let box = new THREE.Box3().setFromObject(mesh);
    if (box.isEmpty() && mesh.userData && mesh.userData.cachedBox && !mesh.userData.cachedBox.isEmpty()) {
      box = mesh.userData.cachedBox.clone();
    }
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
    hideBootLoaderImmediate();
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

  function preloadViewerFonts() {
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    return Promise.race([
      Promise.allSettled([
        document.fonts.load('500 48px "IBM Plex Sans KR"', "큰가슴근복장뼈머리뼈어깨세모근등세모근배곧은근"),
        document.fonts.load('500 48px "IBM Plex Mono"', "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-=+*#%@"),
      ]),
      new Promise((r) => setTimeout(r, 900)),
    ]);
  }

  async function finalizeLoadedScene(sceneRoot, statusLabel, isLiveModel) {
    window.__avBootTiming.glbLoadedMs = Math.round(performance.now() - bootStartTs);
    if (state.mountedFromCache && state.hasMountedPointCloud && state.meshes.length > 0) {
      hydratePickingModelFromGlb(sceneRoot);
      window.__avBootTiming.hydratedMs = Math.round(performance.now() - bootStartTs);
      return;
    }

    await Promise.all([
      fontsReadyPromise,
      Promise.race([dbReadyPromise, new Promise((r) => setTimeout(r, 700))]),
    ]);

    const mobile = isMobileViewport();
    if (!isLiveModel || typeof Worker === "undefined") {
      registerLoadedObject(sceneRoot, statusLabel, isLiveModel);
      const readyMs = Math.round(performance.now() - bootStartTs);
      window.__avBootTiming.readyMs = readyMs;
      hostEl.dataset.bootMs = String(readyMs);
      return;
    }

    clearSceneAssets();
    const { rawMeshes, headCenter } = normalizeAndIndexRoot(sceneRoot, mobile);
    state.meshes = rawMeshes;
    state.selectedMesh = null;
    state.hoveredMesh = null;
    state.hiddenMeshes.clear();
    state.isIsolated = false;
    fitCameraToModel(false);

    if (rawMeshes.length <= 24) {
      const fullBundle = buildFullSceneSync(rawMeshes, headCenter, mobile);
      mountPackedPointCloud(fullBundle, mobile, true);
      if (modelStatusEl) {
        modelStatusEl.textContent = statusLabel;
        modelStatusEl.classList.toggle("is-live", isLiveModel);
      }
      if (meshCounterEl) {
        meshCounterEl.textContent = `${rawMeshes.length} MESH · ${Math.round(fullBundle.totalPoints / 1000)}K PT`;
      }
      renderMeshChips(searchEl ? searchEl.value : "");
      renderDetailPanel(false);
      const readyMs = Math.round(performance.now() - bootStartTs);
      window.__avBootTiming.readyMs = readyMs;
      hostEl.dataset.bootMs = String(readyMs);
      return;
    }

    // Phase 1: Instant Fast Preview (< 80ms)
    const sheet = rasterizeGlyphSheet(rawMeshes, mobile);
    const extractedInfo = extractRawMeshesForWorker(rawMeshes);
    const previewBundle = buildInstantPreviewBundle(rawMeshes, extractedInfo, sheet, mobile);
    mountPackedPointCloud(previewBundle, mobile, true);

    const previewMs = Math.round(performance.now() - bootStartTs);
    window.__avBootTiming.previewMs = previewMs;
    hostEl.dataset.previewMs = String(previewMs);
    hostEl.dataset.cacheHit = "0";

    if (modelStatusEl) {
      modelStatusEl.textContent = `${statusLabel} · HD...`;
      modelStatusEl.classList.toggle("is-live", isLiveModel);
    }
    if (meshCounterEl) {
      meshCounterEl.textContent = `${rawMeshes.length} MESH · PREVIEW`;
    }
    renderMeshChips(searchEl ? searchEl.value : "");
    renderDetailPanel(false);

    // Phase 2: Background Web Worker Full HD Multi-Scale SDF + Contour-Row Point Cloud
    const jobId = ++state.activeWorkerJobId;
    const workerDbSig = computeDbSig();
    const fallbackWorkerGlyph = Math.max(1, sheet.charMap.get("M") || sheet.charMap.get("A") || 1);
    const toIdxArr = (phrase) => {
      const cleaned = String(phrase || "").replace(/\s+/g, "");
      const out = [];
      for (const ch of cleaned) {
        const idx = sheet.charMap.get(ch);
        if (idx !== undefined && idx > 0) out.push(idx);
      }
      return out.length > 0 ? out : [fallbackWorkerGlyph];
    };
    const getPriority = (m) => {
      if (!m.userData.isBone) return 0;
      if (/(cartilage|tendon|aponeurosis|fascia|ligament|eye)/i.test(m.name)) return 1;
      return 2;
    };

    try {
      const worker = new Worker("js/anatomy_worker.js?v=10");
      state.activeWorker = worker;

      const transferables = [sheet.glyphAlphas.buffer];
      const workerMeshes = rawMeshes.map((mesh, idx) => {
        const ex = extractedInfo.extracted[idx];
        const terms = mesh.userData.terms || getMeshTermSet(mesh.name, Boolean(mesh.userData.isBone));
        if (ex.positions) transferables.push(ex.positions.buffer);
        if (ex.normals) transferables.push(ex.normals.buffer);
        if (ex.indices) transferables.push(ex.indices.buffer);
        if (ex.vertColorsU8) transferables.push(ex.vertColorsU8.buffer);
        return {
          isBone: Boolean(mesh.userData.isBone),
          isHead: Boolean(mesh.userData.isHead),
          isFacialMuscle: Boolean(mesh.userData.isFacialMuscle),
          suppressGlyphs: Boolean(mesh.userData.suppressGlyphs),
          isMouth: /^orbicularis_oris$/i.test(mesh.name),
          toneScale: mesh.userData.toneScale !== undefined ? mesh.userData.toneScale : 1.0,
          sizeScale: mesh.userData.sizeScale !== undefined ? mesh.userData.sizeScale : 1.0,
          priority: getPriority(mesh),
          positions: ex.positions,
          normals: ex.normals,
          indices: ex.indices,
          vertColorsU8: ex.vertColorsU8,
          fallbackRgb: ex.fallbackRgb,
          koIdx: toIdxArr(terms.ko),
          hanjaIdx: toIdxArr(terms.hanja),
          engIdx: toIdxArr(terms.eng),
        };
      });

      const runFallbackSync = () => {
        const fullBundle = buildFullSceneSync(rawMeshes, headCenter, mobile);
        mountPackedPointCloud(fullBundle, mobile, true);
        if (modelStatusEl) {
          modelStatusEl.textContent = statusLabel;
          modelStatusEl.classList.toggle("is-live", isLiveModel);
        }
        if (meshCounterEl) {
          meshCounterEl.textContent = `${rawMeshes.length} MESH · ${Math.round(fullBundle.totalPoints / 1000)}K PT`;
        }
        const readyMs = Math.round(performance.now() - bootStartTs);
        window.__avBootTiming.readyMs = readyMs;
        hostEl.dataset.bootMs = String(readyMs);
      };

      worker.onmessage = (ev) => {
        const msg = ev.data || {};
        if (msg.jobId !== state.activeWorkerJobId) return;
        try {
          worker.terminate();
        } catch (_err) {
          // Ignore
        }
        if (state.activeWorker === worker) state.activeWorker = null;

        if (msg.error) {
          console.warn("[ANATOMY 3D] Worker error, falling back to sync:", msg.error);
          runFallbackSync();
          return;
        }

        if (msg.timings) {
          window.__avBootTiming.worker = msg.timings;
        }
        const hdBundle = {
          schema: CACHE_SCHEMA_VERSION,
          dbSig: workerDbSig,
          atlasDim: msg.atlasDim,
          atlasData: msg.atlasData,
          gridSize: sheet.gridSize,
          digitBase: sheet.digitBase,
          chars: sheet.chars,
          charMap: sheet.charMap,
          totalPoints: msg.totalPoints,
          totalTris: msg.totalTris,
          positions: msg.positions,
          normalsI8: msg.normalsI8,
          colorsU8: msg.colorsU8,
          charIdxU16: msg.charIdxU16,
          meshMetaU8: msg.meshMetaU8,
          aoU8: msg.aoU8,
          flowColU16: msg.flowColU16,
          occPositions: msg.occPositions,
          occNormalsI8: msg.occNormalsI8,
          occMeshIdsU16: msg.occMeshIdsU16,
          pointOffsets: msg.pointOffsets,
          pointCounts: msg.pointCounts,
        };

        mountPackedPointCloud(hdBundle, mobile, true);
        if (computeDbSig() !== workerDbSig) {
          rebuildAllGlyphIndices();
        }

        if (modelStatusEl) {
          modelStatusEl.textContent = statusLabel;
          modelStatusEl.classList.toggle("is-live", isLiveModel);
        }
        if (meshCounterEl) {
          meshCounterEl.textContent = `${rawMeshes.length} MESH · ${Math.round(hdBundle.totalPoints / 1000)}K PT`;
        }

        const readyMs = Math.round(performance.now() - bootStartTs);
        window.__avBootTiming.readyMs = readyMs;
        window.__avBootTiming.cacheHit = 0;
        hostEl.dataset.bootMs = String(readyMs);
        hostEl.dataset.cacheHit = "0";

        if (state.activeCacheKey) {
          const cacheRecord = buildCacheableBundleMeta(hdBundle, rawMeshes);
          idbPutBundle(state.activeCacheKey, cacheRecord);
        }
      };

      worker.onerror = (err) => {
        console.warn("[ANATOMY 3D] Worker failed, falling back to sync:", err);
        try {
          worker.terminate();
        } catch (_e) {
          // Ignore
        }
        if (state.activeWorker === worker) state.activeWorker = null;
        if (jobId === state.activeWorkerJobId) {
          runFallbackSync();
        }
      };

      worker.postMessage(
        {
          jobId,
          mobile,
          headCenter: headCenter ? [headCenter.x, headCenter.y, headCenter.z] : null,
          cellSize: sheet.cellSize,
          gridSize: sheet.gridSize,
          charsCount: sheet.chars.length,
          glyphAlphas: sheet.glyphAlphas,
          meshes: workerMeshes,
        },
        transferables
      );
    } catch (err) {
      console.warn("[ANATOMY 3D] Worker init failed, falling back to sync:", err);
      const fullBundle = buildFullSceneSync(rawMeshes, headCenter, mobile);
      mountPackedPointCloud(fullBundle, mobile, true);
      const readyMs = Math.round(performance.now() - bootStartTs);
      window.__avBootTiming.readyMs = readyMs;
      hostEl.dataset.bootMs = String(readyMs);
    }
  }

  function loadGlbFromUrl(url, statusLabel, allowLocalFallback = true) {
    hideLockOverlay();
    if (modelStatusEl && !state.mountedFromCache) modelStatusEl.textContent = "LOADING 3D...";
    setBootProgress(26, "모델 다운로드 중 · FETCHING GLB");
    gltfLoader.load(
      url,
      (gltf) => {
        setBootProgress(86, "포인트클라우드 생성 중 · BUILDING SCULPTURE");
        finalizeLoadedScene(gltf.scene, statusLabel, true);
      },
      (xhr) => {
        if (!xhr || state.mountedFromCache) return;
        if (xhr.lengthComputable && xhr.total > 0) {
          const ratio = Math.min(1, xhr.loaded / xhr.total);
          const mbDone = (xhr.loaded / (1024 * 1024)).toFixed(1);
          const mbTot = (xhr.total / (1024 * 1024)).toFixed(1);
          setBootProgress(26 + ratio * 54, `모델 다운로드 중 · ${mbDone} / ${mbTot} MB`);
        } else if (xhr.loaded > 0) {
          const mbDone = (xhr.loaded / (1024 * 1024)).toFixed(1);
          const approx = 26 + Math.min(50, (xhr.loaded / (8 * 1024 * 1024)) * 50);
          setBootProgress(approx, `모델 다운로드 중 · ${mbDone} MB`);
        }
      },
      (err) => {
        console.warn("[ANATOMY 3D] GLB load failed:", err);
        if (allowLocalFallback && IS_LOCAL_HOST) {
          gltfLoader.load(
            LOCAL_DEV_MODEL_URL,
            (gltf) => finalizeLoadedScene(gltf.scene, "MODEL: LOCAL DEV (anatomy.glb)", true),
            undefined,
            () => {
              if (!state.mountedFromCache) {
                registerLoadedObject(buildDummyAnatomyRig(), "MODEL: DUMMY RIG (FALLBACK)", false);
              }
            }
          );
        } else if (!state.mountedFromCache) {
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
      state.activeCacheKey = null;
      showLockOverlay("ADMIN AUTHENTICATION REQUIRED", "잠금 미리보기 모드입니다.", !isAdminUser());
      return;
    }

    if (forceDemo) {
      state.activeCacheKey = null;
      hideLockOverlay();
      registerLoadedObject(buildDummyAnatomyRig(), "MODEL: DUMMY RIG (DEMO)", false);
      return;
    }

    const mobile = isMobileViewport();
    state.activeCacheKey = !customModel
      ? `${CACHE_SCHEMA_VERSION}|${mobile ? "m" : "d"}|${sourceKey}`
      : null;

    if (state.activeCacheKey && !forceReload) {
      setBootProgress(12, "캐시 확인 중 · CHECKING CACHE");
      idbGetBundle(state.activeCacheKey).then((cached) => {
        if (cached && state.loadedSourceKey === sourceKey) {
          setBootProgress(88, "캐시 마운트 중 · MOUNTING CACHE");
          tryMountCachedBundle(cached);
        }
      });
    }

    if (customModel || forceLocal) {
      loadGlbFromUrl(customModel || LOCAL_DEV_MODEL_URL, "MODEL: LOCAL DEV (anatomy.glb)", false);
      return;
    }

    if (sb) {
      try {
        if (modelStatusEl && !state.mountedFromCache) {
          modelStatusEl.textContent = "CONNECTING 3D ASSET...";
          setBootProgress(20, "3D 에셋 연결 중 · SIGNING URL");
        }
        const { data, error } = await sb.storage
          .from(STORAGE_BUCKET)
          .createSignedUrl(STORAGE_MODEL_PATH, SIGNED_URL_TTL_SEC);
        window.__avBootTiming.signedUrlMs = Math.round(performance.now() - bootStartTs);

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
    } else if (!state.mountedFromCache) {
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
    const isInvert = state.invertMode;
    const scriptNum =
      state.scriptMode === "hanja" ? 1.0 :
      state.scriptMode === "eng" ? 2.0 :
      state.scriptMode === "ascii" ? 3.0 :
      state.scriptMode === "num" ? 4.0 : 0.0;

    if (layoutEl) {
      layoutEl.classList.toggle("has-selection", hasSel);
      layoutEl.classList.toggle("av-invert", isInvert);
    }
    const mainWrap = hostEl.closest(".av-main") || hostEl.closest(".av-embedded-wrap");
    if (mainWrap) mainWrap.classList.toggle("av-invert", isInvert);
    if (document.body.classList.contains("av-body")) {
      document.body.classList.toggle("av-invert", isInvert);
    }
    if (gridHelper) gridHelper.visible = !isInvert;
    if (lightGridHelper) lightGridHelper.visible = isInvert;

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
          if (mvMat.uniforms.uInvert) mvMat.uniforms.uInvert.value = isInvert ? 1.0 : 0.0;
          mvMat.uniforms.uSelected.value = isSelected ? 1.0 : 0.0;
          mvMat.uniforms.uHovered.value = isHovered ? 1.0 : 0.0;
          mvMat.uniforms.uDimmed.value = hasSel && !isSelected ? 1.0 : 0.0;
        }
      }
    }

    if (stateTex) {
      stateTex.needsUpdate = true;
    }

    if (state.mergedOccMesh) {
      state.mergedOccMesh.visible = isTypo;
      state.mergedOccMesh.material = state.mergedOccMesh.userData.occMatSolid;
    }
    if (state.occWireMesh) {
      state.occWireMesh.visible = Boolean(isTypo && state.wireframe);
    }

    if (state.mergedPoints) {
      state.mergedPoints.visible = isTypo;
      const pu = state.mergedPoints.material.uniforms;
      pu.uScriptMode.value = scriptNum;
      pu.uColorEnabled.value = isColor ? 1.0 : 0.0;
      if (pu.uInvert) pu.uInvert.value = isInvert ? 1.0 : 0.0;
      if (pu.uFlow) pu.uFlow.value = state.flowEnabled ? 1.0 : 0.0;
      updatePhraseTexture();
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
    if (btnInvert) {
      btnInvert.classList.toggle("active", isInvert);
      btnInvert.textContent = isInvert ? "LIGHT" : "INVERT";
    }
    if (btnFlow) {
      btnFlow.classList.toggle("active", state.flowEnabled);
      btnFlow.textContent = state.flowEnabled ? "FLOW : ON" : "FLOW";
    }
    if (btnAudio) {
      btnAudio.classList.toggle("active", state.audioEnabled);
      btnAudio.setAttribute("aria-pressed", state.audioEnabled ? "true" : "false");
      btnAudio.textContent = state.audioEnabled ? "AUDIO : ON" : "AUDIO";
    }
    if (toneBadgeEl) {
      const modeDesc = isTypo ? `TYPO (${SCRIPT_LABEL_MAP[state.scriptMode] || "ENG"})` : "MESH";
      toneBadgeEl.textContent = `${modeDesc} · ${isColor ? "COLOR" : "MONO"}${isInvert ? " · LIGHT" : ""}${state.flowEnabled ? " · FLOW" : ""}`;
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
      if (state.selectedMesh) {
        const terms = state.selectedMesh.userData && state.selectedMesh.userData.terms;
        const koName = terms && typeof terms.ko === "string" ? terms.ko.trim() : "";
        const enName = (terms && typeof terms.eng === "string" && terms.eng.trim()) || state.selectedMesh.name.replace(/_/g, " ");
        const label = koName && koName.toLowerCase() !== enName.toLowerCase() ? `${koName} · ${enName}` : enName;
        telemetryEl.textContent = state.isIsolated ? `${label} · ISOLATED` : label;
        telemetryEl.hidden = false;
      } else {
        telemetryEl.textContent = "";
        telemetryEl.hidden = true;
      }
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
    const prevSelected = state.selectedMesh;
    state.selectedMesh = mesh || null;
    if (mesh && mesh !== prevSelected) {
      const sp = getMeshAudioSpatial(mesh);
      audioEngine.triggerSelect(sp.normY, sp.pan, sp.pointCount);
    } else if (!mesh && prevSelected) {
      audioEngine.triggerDeselect();
    }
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
    if (!q) {
      chipsEl.innerHTML = "";
      chipsEl.hidden = true;
      return;
    }
    chipsEl.hidden = false;
    const items = state.meshes.filter((mesh) => {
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
    const enDisplay = rec ? rec.name_en : meshName.replace(/_/g, " ");

    detailBodyEl.innerHTML = `
      <div class="${animate ? "av-detail-view" : ""}">
        <div class="av-detail-top">
          <div class="av-detail-head-row">
            <span class="av-region-tag">${escHtml(regionLabel)}</span>
            <button type="button" class="btn-sm" data-action="deselect">← OVERVIEW</button>
          </div>
          <div class="av-name-en-hero">${escHtml(enDisplay)}</div>
          <div class="av-name-ko-hero">${escHtml(koDisplay)}</div>
          ${rec && rec.name_latin ? `<div class="av-name-latin">${escHtml(rec.name_latin)}</div>` : ""}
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
        if (mobileAuthBtnEl) {
          mobileAuthBtnEl.classList.add("signed-in");
          mobileAuthBtnEl.innerHTML = `${escHtml(state.user.email)} ${admin ? '<span class="badge-admin">ADMIN</span>' : ""}`;
        }
        authLoggedOutEl.style.display = "none";
        authLoggedInEl.style.display = "block";
        authUserInfoEl.innerHTML = `SIGNED IN AS <strong>${escHtml(state.user.email)}</strong> ${admin ? '<span class="badge-admin">ADMIN</span>' : ""}`;
      } else {
        authBtnEl.classList.remove("signed-in");
        authBtnEl.textContent = "SIGN IN";
        if (mobileAuthBtnEl) {
          mobileAuthBtnEl.classList.remove("signed-in");
          mobileAuthBtnEl.textContent = "SIGN IN";
        }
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
    markGuideInteracted();
  });
  renderer.domElement.addEventListener("wheel", markGuideInteracted, { passive: true });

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
      if (hit) {
        const sp = getMeshAudioSpatial(hit);
        audioEngine.triggerHover(sp.normY, sp.pan);
      }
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
    } else {
      if (state.selectedMesh || state.panelOpen) {
        selectMesh(null, { focus: false, scrollMobile: false });
        setPanelOpen(false);
      }
      if (window.innerWidth <= 768 && !controlsCollapsed) {
        setControlsCollapsed(true);
      }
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
      audioEngine.triggerSwitch("typo");
      applyVisualState();
    });
  }
  if (btnModeMesh) {
    btnModeMesh.addEventListener("click", () => {
      state.renderMode = "mesh";
      audioEngine.triggerSwitch("mesh");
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
      audioEngine.triggerSwitch("color");
      applyVisualState();
    });
  }
  if (btnInvert) {
    btnInvert.addEventListener("click", () => {
      state.invertMode = !state.invertMode;
      audioEngine.triggerSwitch(state.invertMode ? "invert_on" : "invert_off");
      applyVisualState();
    });
  }
  window.addEventListener("bc-theme-change", (ev) => {
    const next = Boolean(ev && ev.detail && ev.detail.theme === "light");
    if (state.invertMode !== next) {
      state.invertMode = next;
      applyVisualState();
    }
  });
  if (btnFlow) {
    btnFlow.addEventListener("click", () => {
      state.flowEnabled = !state.flowEnabled;
      audioEngine.triggerSwitch(state.flowEnabled ? "flow_on" : "flow_off");
      applyVisualState();
    });
  }
  if (btnAudio) {
    btnAudio.addEventListener("click", () => {
      state.audioEnabled = audioEngine.setEnabled(!state.audioEnabled);
      if (state.audioEnabled) audioUnlocked = true;
      syncSoundHint();
      applyVisualState();
    });
  }
  for (const sBtn of scriptButtons) {
    sBtn.addEventListener("click", () => {
      audioEngine.triggerSwitch(sBtn.dataset.script || "eng");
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
    const sheetHandleEl = panelEl.querySelector(".av-sheet-handle");
    if (sheetHandleEl) {
      sheetHandleEl.addEventListener("click", () => {
        panelEl.classList.toggle("av-sheet-expanded");
        setTimeout(resizeRenderer, 60);
        setTimeout(resizeRenderer, 300);
      });
    }
  }
  if (layoutEl && typeof MutationObserver !== "undefined") {
    let lastPanelOpen = layoutEl.classList.contains("panel-open");
    const mo = new MutationObserver(() => {
      const nowOpen = layoutEl.classList.contains("panel-open");
      if (nowOpen !== lastPanelOpen) {
        lastPanelOpen = nowOpen;
        if (!nowOpen && panelEl) panelEl.classList.remove("av-sheet-expanded");
        setTimeout(resizeRenderer, 40);
        setTimeout(resizeRenderer, 320);
      }
    });
    mo.observe(layoutEl, { attributes: true, attributeFilter: ["class"] });
  }
  window.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") {
      if (state.panelOpen) {
        selectMesh(null, { focus: false, scrollMobile: false });
        setPanelOpen(false);
      } else if (window.innerWidth <= 768 && !controlsCollapsed) {
        setControlsCollapsed(true);
      }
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
    if (promoRec && promoRec.active) return;
    const w = hostEl.clientWidth;
    const h = hostEl.clientHeight;
    if (!w || !h) return;
    const dpr = getTargetDpr();
    renderer.setPixelRatio(dpr);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    accumRT.setSize(Math.max(1, Math.round(w * dpr)), Math.max(1, Math.round(h * dpr)));

    if (state.mergedPoints && state.mergedPoints.material && state.mergedPoints.material.uniforms) {
      const fovRad = (camera.fov * Math.PI) / 180;
      const projScale = h / (2 * Math.tan(fovRad / 2));
      state.mergedPoints.material.uniforms.uProjectionScale.value = projScale;
      state.mergedPoints.material.uniforms.uDpr.value = dpr;
      if (state.mergedPoints.material.uniforms.uMaxPointSize) {
        state.mergedPoints.material.uniforms.uMaxPointSize.value = getMaxPointSizePx(dpr);
      }
    }
  }

  window.resizeAnatomy3dViewer = resizeRenderer;
  window.addEventListener("resize", resizeRenderer);
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", resizeRenderer);
  }
  if (typeof ResizeObserver !== "undefined") {
    new ResizeObserver(resizeRenderer).observe(hostEl);
  }
  resizeRenderer();

  let perfFrameCount = 0;
  let perfLastSample = performance.now();
  window.__avPerf = { fps: 0, drawCalls: 0, points: 0, meshes: 0 };

  function renderFrame() {
    let totalDrawCalls = 0;
    if (state.renderMode === "typo" && state.mergedPoints) {
      renderer.setRenderTarget(accumRT);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, true, true);
      renderer.render(pointsScene, camera);
      totalDrawCalls += renderer.info.render.calls;

      renderer.setRenderTarget(null);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, true, false);
      renderer.render(scene, camera);
      totalDrawCalls += renderer.info.render.calls;

      renderer.autoClear = false;
      renderer.render(compositeScene, compositeCam);
      renderer.autoClear = true;
      totalDrawCalls += renderer.info.render.calls;
    } else {
      renderer.setRenderTarget(null);
      renderer.setClearColor(0x000000, 0);
      renderer.render(scene, camera);
      totalDrawCalls = renderer.info.render.calls;
    }
    return totalDrawCalls;
  }

  function animate() {
    requestAnimationFrame(animate);
    if (state.contextLost) return;
    const parentSec = hostEl.closest(".section");
    if (parentSec && !parentSec.classList.contains("active")) {
      try { audioEngine.setSectionVisible(false); } catch (_err) {}
      return;
    }
    try { audioEngine.setSectionVisible(true); } catch (_err) {}

    if (state.reelAnim) {
      const ra = state.reelAnim;
      const rawT = Math.min(1, (performance.now() - ra.startTs) / ra.durationMs);
      const ease = rawT < 0.5
        ? 4 * rawT * rawT * rawT
        : 1 - Math.pow(-2 * rawT + 2, 3) / 2;
      controls.target.lerpVectors(ra.startTarget, ra.endTarget, ease);
      const curAz = ra.startAz + (ra.endAz - ra.startAz) * ease;
      const curR = ra.startR + (ra.endR - ra.startR) * ease;
      const curYOff = ra.startYOff + (ra.endYOff - ra.startYOff) * ease;
      camera.position.set(
        controls.target.x + Math.sin(curAz) * curR,
        controls.target.y + curYOff,
        controls.target.z + Math.cos(curAz) * curR
      );
      if (rawT >= 1) {
        if (typeof ra.onComplete === "function") ra.onComplete();
        state.reelAnim = null;
      }
    } else if (state.introAnim) {
      const ia = state.introAnim;
      const elapsed = performance.now() - ia.startTs;
      if (elapsed >= 0) {
        const holdMs = ia.holdMs || 0;
        if (elapsed < holdMs) {
          // 1.35초간 초근접 활자 위를 천천히 미끄러지며 텍스트 질감 각인
          const hT = elapsed / Math.max(1, holdMs);
          const hEase = hT * hT * (3 - 2 * hT);
          const driftAz = ia.startAzimuth + 0.09 * hEase;
          const driftRadius = ia.startRadius + 0.02 * hEase;
          controls.target.copy(ia.startTarget);
          camera.position.set(
            ia.startTarget.x + Math.sin(driftAz) * driftRadius,
            ia.startTarget.y + ia.startYOffset,
            ia.startTarget.z + Math.cos(driftAz) * driftRadius
          );
        } else {
          const rawT = Math.min(1, (elapsed - holdMs) / ia.duration);
          const ease = rawT < 0.5
            ? 4 * rawT * rawT * rawT
            : 1 - Math.pow(-2 * rawT + 2, 3) / 2;
          const zoomStartAz = ia.startAzimuth + 0.09;
          const zoomStartR = ia.startRadius + 0.02;
          const curRadius = zoomStartR * Math.pow(ia.endRadius / zoomStartR, ease);
          const curAzimuth = zoomStartAz + (ia.endAzimuth - zoomStartAz) * ease;
          const curYOff = ia.startYOffset + (ia.endYOffset - ia.startYOffset) * ease;
          controls.target.lerpVectors(ia.startTarget, ia.endTarget, ease);
          camera.position.set(
            controls.target.x + Math.sin(curAzimuth) * curRadius,
            controls.target.y + curYOff,
            controls.target.z + Math.cos(curAzimuth) * curRadius
          );
          if (rawT >= 1) {
            camera.position.copy(state.defaultCamPos);
            controls.target.copy(state.defaultTarget);
            state.introAnim = null;
          }
        }
      }
    } else if (state.camAnim) {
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

    if (state.mergedPoints && state.mergedPoints.visible) {
      const pu = state.mergedPoints.material.uniforms;
      if (state.scriptMode === "num") {
        pu.uTick.value = Math.floor(performance.now() / 320) % 1000;
      }
      const nowFlowTs = performance.now();
      const dtFlow = state.lastFlowTs ? Math.min(0.05, Math.max(0.001, (nowFlowTs - state.lastFlowTs) * 0.001)) : 0.016;
      state.lastFlowTs = nowFlowTs;
      const targetFlowMix = state.flowEnabled ? 1.0 : 0.0;
      const mixStep = dtFlow / 0.6; // smooth 0.6s transition ON/OFF
      if (state.flowMix < targetFlowMix) {
        state.flowMix = Math.min(targetFlowMix, state.flowMix + mixStep);
      } else if (state.flowMix > targetFlowMix) {
        state.flowMix = Math.max(targetFlowMix, state.flowMix - mixStep);
      }
      if (state.flowMix > 0.001) {
        state.flowTime += dtFlow;
      }
      if (pu.uFlowMix) pu.uFlowMix.value = state.flowMix;
      if (pu.uFlowTime) pu.uFlowTime.value = state.flowTime;
      if (state.flowEnabled && pu.uTime) {
        pu.uTime.value = nowFlowTs * 0.001;
      }
      if (pu.uMountFade && pu.uMountFade.value < 0.999) {
        const ft = Math.min(1, (performance.now() - state.mountFadeStartTs) / 550);
        pu.uMountFade.value = 1 - Math.pow(1 - ft, 3);
      }
      if (pu.uAudioBreath) {
        pu.uAudioBreath.value = 1.0;
      }
    }

    controls.update();

    if (state.audioEnabled) {
      const nowAud = performance.now();
      const dtSec = Math.max(0.008, (nowAud - prevAudioFrameTs) * 0.001);
      prevAudioFrameTs = nowAud;
      const off = camera.position.clone().sub(controls.target);
      const dist = off.length();
      const az = Math.atan2(off.x, off.z);
      const pol = Math.acos(Math.max(-1, Math.min(1, off.y / Math.max(0.001, dist))));
      let angVel = 0;
      if (prevCamAzimuth !== null && prevCamPolar !== null) {
        let dAz = az - prevCamAzimuth;
        if (dAz > Math.PI) dAz -= Math.PI * 2;
        if (dAz < -Math.PI) dAz += Math.PI * 2;
        const dPol = pol - prevCamPolar;
        angVel = Math.hypot(dAz, dPol) / dtSec;
      }
      prevCamAzimuth = az;
      prevCamPolar = pol;
      const numTick = Math.floor(nowAud / 320) % 1000;
      try {
        audioEngine.updateFrame({
          dist,
          angularVel: angVel,
          flow: state.flowEnabled,
          invert: state.invertMode,
          scriptMode: state.scriptMode,
          numTick,
          isolated: state.isIsolated,
          introActive: Boolean(state.introAnim),
        });
      } catch (err) {
        console.warn("[ANATOMY AUDIO] Frame update failed:", err);
      }
    }

    const totalDrawCalls = renderFrame();
    if (promoRec && promoRec.active) {
      promoRec.drawFrame();
    }

    perfFrameCount++;
    const now = performance.now();
    const elapsed = now - perfLastSample;
    if (elapsed >= 450) {
      const fps = Math.round((perfFrameCount * 1000) / elapsed);
      const drawCalls = totalDrawCalls;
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
  // =========================================================
  // INSTAGRAM PROMO CAPTURE (Shift+P: 2x PNG / Shift+V: 9s 9:16 FLOW REEL / Shift+C: Copy Cam)
  // =========================================================
  // Diagonal steep low-angle preset: left ~40% pure black, bottom-right PECTORALIS MAJOR -> upper-center jaw/face
  const PROMO_CAMERA_PRESET = {
    position: [0.24, 1.19, 0.29],
    target: [-0.14, 1.53, 0.01],
    fov: 42,
  };

  function copyCurrentCameraPreset() {
    const payload = {
      position: camera.position.toArray().map((n) => Number(n.toFixed(4))),
      target: controls.target.toArray().map((n) => Number(n.toFixed(4))),
      fov: camera.fov,
    };
    const json = JSON.stringify(payload);
    console.log("[PROMO_CAMERA_PRESET]", json);
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      navigator.clipboard.writeText(json).catch(() => {});
    }
    showRecToast("COPIED CAM", false, 2200);
  }
  let recToastEl = null;
  let recToastTimer = null;
  function showRecToast(text, isRec = false, autoHideMs = 2400) {
    if (!recToastEl) {
      recToastEl = document.createElement("div");
      recToastEl.className = "av-rec-toast";
      const stageParent = hostEl.parentElement || hostEl;
      stageParent.appendChild(recToastEl);
    }
    if (recToastTimer) {
      clearTimeout(recToastTimer);
      recToastTimer = null;
    }
    recToastEl.textContent = text;
    recToastEl.classList.toggle("is-rec", Boolean(isRec));
    recToastEl.classList.add("visible");
    if (autoHideMs > 0) {
      recToastTimer = setTimeout(() => {
        if (recToastEl) recToastEl.classList.remove("visible");
      }, autoHideMs);
    }
  }

  function fillStudioBackdrop(ctx2d, w, h) {
    if (state.invertMode) {
      ctx2d.fillStyle = "#f6f6f6";
      ctx2d.fillRect(0, 0, w, h);
    } else {
      const grad = ctx2d.createRadialGradient(w * 0.5, h * 0.44, 0, w * 0.5, h * 0.5, Math.max(w, h) * 0.65);
      grad.addColorStop(0, "#121214");
      grad.addColorStop(0.55, "#050506");
      grad.addColorStop(1, "#000000");
      ctx2d.fillStyle = grad;
      ctx2d.fillRect(0, 0, w, h);
    }
  }

  function downloadBlobUrl(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  function syncShaderProjectionForSize(wCss, hCss, dpr) {
    if (state.mergedPoints && state.mergedPoints.material && state.mergedPoints.material.uniforms) {
      const pu = state.mergedPoints.material.uniforms;
      const projScale = (hCss * dpr) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)));
      pu.uProjectionScale.value = projScale;
      pu.uDpr.value = dpr;
      if (pu.uMaxPointSize) pu.uMaxPointSize.value = getMaxPointSizePx(dpr);
    }
  }

  function capturePromoStill2x() {
    if (promoRec && promoRec.active) return;
    const baseW = Math.max(1, hostEl.clientWidth || 1280);
    const baseH = Math.max(1, hostEl.clientHeight || 720);
    const outW = Math.min(3840, Math.round(baseW * 2));
    const outH = Math.min(2160, Math.round(baseH * 2));

    const prevPr = renderer.getPixelRatio();
    renderer.setPixelRatio(1);
    renderer.setSize(outW, outH, false);
    accumRT.setSize(outW, outH);
    camera.aspect = outW / outH;
    camera.updateProjectionMatrix();
    syncShaderProjectionForSize(outW, outH, 1);

    renderFrame();

    const outCanvas = document.createElement("canvas");
    outCanvas.width = outW;
    outCanvas.height = outH;
    const ctx2d = outCanvas.getContext("2d");
    fillStudioBackdrop(ctx2d, outW, outH);
    ctx2d.drawImage(renderer.domElement, 0, 0, outW, outH);

    // Restore live viewport immediately
    renderer.setPixelRatio(prevPr);
    resizeRenderer();

    const ts = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    outCanvas.toBlob((blob) => {
      if (blob) {
        downloadBlobUrl(blob, `anatomical-boy-still-${ts}.png`);
        showRecToast("SAVED PNG", false, 2400);
      }
    }, "image/png");
  }

  function startPromoReelRecording() {
    if (promoRec && promoRec.active) return;
    if (typeof MediaRecorder === "undefined") {
      showRecToast("REC UNSUPPORTED", false, 2600);
      return;
    }

    // Ensure Ryoji Ikeda sub-bass audio is active for the recording if enabled
    if (state.audioEnabled) {
      audioEngine.unlockFromGesture();
    }

    const REEL_W = 1080;
    const REEL_H = 1920;
    const DURATION_MS = 10000;

    const savedCamPos = camera.position.clone();
    const savedTarget = controls.target.clone();
    const savedDamp = controls.enableDamping;
    const savedAutoRot = controls.autoRotate;
    const savedPr = renderer.getPixelRatio();

    state.introAnim = null;
    state.camAnim = null;
    controls.enableDamping = false;
    controls.autoRotate = false;

    // Resize drawing buffer to crisp 9:16 (1080x1920) without breaking page CSS
    renderer.setPixelRatio(1);
    renderer.setSize(REEL_W, REEL_H, false);
    accumRT.setSize(REEL_W, REEL_H);
    camera.aspect = REEL_W / REEL_H;
    camera.updateProjectionMatrix();
    syncShaderProjectionForSize(REEL_W, REEL_H, 1);

    const recCanvas = document.createElement("canvas");
    recCanvas.width = REEL_W;
    recCanvas.height = REEL_H;
    const recCtx = recCanvas.getContext("2d");

    const drawFrame = () => {
      fillStudioBackdrop(recCtx, REEL_W, REEL_H);
      recCtx.drawImage(renderer.domElement, 0, 0, REEL_W, REEL_H);
    };

    const videoStream = recCanvas.captureStream(60);
    const tracks = [...videoStream.getVideoTracks()];
    const audioStream = audioEngine.getAudioStream();
    if (audioStream) {
      audioStream.getAudioTracks().forEach((t) => tracks.push(t));
    }
    const combinedStream = new MediaStream(tracks);

    const mimeCandidates = [
      "video/webm;codecs=vp9,opus",
      "video/webm;codecs=vp8,opus",
      "video/webm;codecs=vp9",
      "video/webm"
    ];
    const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || "";
    const recorder = new MediaRecorder(
      combinedStream,
      mimeType ? { mimeType, videoBitsPerSecond: 12000000 } : { videoBitsPerSecond: 12000000 }
    );
    const chunks = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    let countdownTimer = null;
    const cleanupAndRestore = () => {
      if (countdownTimer) {
        clearInterval(countdownTimer);
        countdownTimer = null;
      }
      if (promoRec) promoRec.active = false;
      promoRec = null;
      renderer.setPixelRatio(savedPr);
      controls.enableDamping = savedDamp;
      controls.autoRotate = savedAutoRot;
      camera.position.copy(savedCamPos);
      controls.target.copy(savedTarget);
      resizeRenderer();
      controls.update();
    };

    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: mimeType || "video/webm" });
      const ts = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
      downloadBlobUrl(blob, `anatomical-boy-reel-9x16-${ts}.webm`);
      cleanupAndRestore();
      showRecToast("SAVED REEL", false, 2800);
    };

    promoRec = { active: true, drawFrame };

    // 9s subtle 5-8 deg breathing drift starting from exact PROMO_CAMERA_PRESET with FLOW ON
    const prevFlow = state.flowEnabled;
    state.flowEnabled = true;
    state.flowMix = 1.0;
    applyVisualState();

    const startTs = performance.now();
    const p0 = new THREE.Vector3(...PROMO_CAMERA_PRESET.position);
    const t0 = new THREE.Vector3(...PROMO_CAMERA_PRESET.target);
    const off0 = p0.clone().sub(t0);
    const startR = Math.hypot(off0.x, off0.z);
    const startAz = Math.atan2(off0.x, off0.z);
    const startYOff = off0.y;
    state.reelAnim = {
      startTs,
      durationMs: DURATION_MS,
      startTarget: t0.clone(),
      endTarget: t0.clone().add(new THREE.Vector3(0.015, 0.035, 0.0)),
      startAz,
      endAz: startAz - 0.11, // ~6.3 deg subtle cinematic drift
      startR,
      endR: startR * 1.06,
      startYOff,
      endYOff: startYOff + 0.03,
      onComplete: () => {
        state.flowEnabled = prevFlow;
        applyVisualState();
        if (recorder.state !== "inactive") recorder.stop();
      },
    };

    try {
      recorder.start(250);
    } catch (err) {
      state.reelAnim = null;
      cleanupAndRestore();
      showRecToast("REC FAILED", false, 2600);
      return;
    }
    showRecToast("REC 10s...", true, 0);
    countdownTimer = setInterval(() => {
      const rem = Math.max(0, Math.ceil((DURATION_MS - (performance.now() - startTs)) / 1000));
      if (promoRec && promoRec.active) {
        showRecToast(`REC ${rem}s...`, true, 0);
      }
    }, 300);
  }

  window.addEventListener("keydown", (ev) => {
    if (!ev.shiftKey || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const tag = (ev.target && ev.target.tagName) ? ev.target.tagName.toUpperCase() : "";
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    const parentSec = hostEl.closest(".section");
    if (parentSec && !parentSec.classList.contains("active")) return;

    const code = ev.code || "";
    if (code === "KeyP") {
      ev.preventDefault();
      capturePromoStill2x();
    } else if (code === "KeyV") {
      ev.preventDefault();
      startPromoReelRecording();
    } else if (code === "KeyC") {
      ev.preventDefault();
      copyCurrentCameraPreset();
    }
  });

  animate();

  if (IS_LOCAL_HOST) {
    const _dbgRay = new THREE.Raycaster();
    _dbgRay.layers.enable(1);
    window.__avDebug = {
      camera,
      controls,
      renderer,
      accumRT,
      syncShaderProjectionForSize,
      PROMO_CAMERA_PRESET,
      state,
      renderFrame,
      timing: window.__avBootTiming,
      perf: window.__avPerf,
      meshNames() {
        return state.meshes.map((m) => ({
          name: m.name,
          isBone: Boolean(m.userData && m.userData.isBone),
          mapped: Boolean(findMuscleRecord(m.name)),
          suppress: Boolean(m.userData && m.userData.suppressGlyphs),
        }));
      },
      surfacePoint(origin, dir) {
        const o = new THREE.Vector3(...origin);
        const d = new THREE.Vector3(...dir).normalize();
        _dbgRay.set(o, d);
        const targets = state.meshes.filter((m) => m.isMesh && m.visible);
        const hits = _dbgRay.intersectObjects(targets, false);
        if (!hits || hits.length === 0) return null;
        return hits[0].point.toArray();
      },
      sweep({ target = [0, 1.32, 0], radius = 0.34, elev = 0, fromDeg = 0, toDeg = 360, stepDeg = 10 } = {}) {
        const prevPos = camera.position.clone();
        const prevTgt = controls.target.clone();
        const prevDamp = controls.enableDamping;
        controls.enableDamping = false;
        const tgt = new THREE.Vector3(...target);
        const gl = renderer.getContext();
        const cw = gl.drawingBufferWidth;
        const ch = gl.drawingBufferHeight;
        const bx = Math.floor(cw * 0.3);
        const by = Math.floor(ch * 0.3);
        const bw = Math.max(1, Math.floor(cw * 0.4));
        const bh = Math.max(1, Math.floor(ch * 0.4));
        const buf = new Uint8Array(bw * bh * 4);
        const elRad = (elev * Math.PI) / 180;
        const angles = [];
        const coverage = [];
        for (let a = fromDeg; a <= toDeg + 1e-6; a += stepDeg) {
          const rad = (a * Math.PI) / 180;
          controls.target.copy(tgt);
          camera.position.set(
            tgt.x + radius * Math.cos(elRad) * Math.sin(rad),
            tgt.y + radius * Math.sin(elRad),
            tgt.z + radius * Math.cos(elRad) * Math.cos(rad)
          );
          controls.update();
          renderFrame();
          gl.readPixels(bx, by, bw, bh, gl.RGBA, gl.UNSIGNED_BYTE, buf);
          let hit = 0;
          let tot = 0;
          for (let y = 0; y < bh; y += 4) {
            const row = y * bw * 4;
            for (let x = 0; x < bw; x += 4) {
              tot++;
              if (buf[row + x * 4 + 3] > 10) hit++;
            }
          }
          angles.push(Math.round(a));
          coverage.push(Number((hit / Math.max(1, tot)).toFixed(4)));
        }
        controls.target.copy(prevTgt);
        camera.position.copy(prevPos);
        controls.update();
        controls.enableDamping = prevDamp;
        renderFrame();
        const sorted = coverage.slice().sort((x, y) => x - y);
        const min = sorted[0];
        const mid = Math.floor(sorted.length / 2);
        const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
        let maxStepDrop = 0;
        for (let i = 1; i < coverage.length; i++) {
          const drop = coverage[i - 1] - coverage[i];
          if (drop > maxStepDrop) maxStepDrop = drop;
        }
        return {
          angles,
          coverage,
          min,
          median: Number(median.toFixed(4)),
          ratio: Number((median > 0 ? min / median : 0).toFixed(4)),
          maxStepDrop: Number(maxStepDrop.toFixed(4)),
        };
      },
      pose(name) {
        const prevDamp = controls.enableDamping;
        controls.enableDamping = false;
        state.camAnim = null;
        if (name === "front-zoom") {
          controls.target.set(0, 1.32, 0);
          camera.position.set(0, 1.32, 0.34);
        } else if (name === "side-zoom") {
          controls.target.set(0, 1.32, 0);
          camera.position.set(0.34, 1.32, 0);
        } else if (name === "macro-front" || name === "macro-side") {
          const sp = this.surfacePoint([0, 1.32, 1], [0, 0, -1]) || [0, 1.32, 0.08];
          const rad = name === "macro-side" ? (60 * Math.PI) / 180 : 0;
          controls.target.set(sp[0], sp[1], sp[2]);
          camera.position.set(sp[0] + 0.07 * Math.sin(rad), sp[1], sp[2] + 0.07 * Math.cos(rad));
        } else if (name === "overview") {
          controls.target.copy(state.defaultTarget);
          camera.position.copy(state.defaultCamPos);
        }
        controls.update();
        controls.enableDamping = prevDamp;
        renderFrame();
        return { pos: camera.position.toArray(), target: controls.target.toArray() };
      },
      measureFps(ms = 3000) {
        return new Promise((resolve) => {
          const samples = [];
          const start = performance.now();
          const iv = setInterval(() => {
            if (window.__avPerf.fps > 0) samples.push(window.__avPerf.fps);
            if (performance.now() - start >= ms) {
              clearInterval(iv);
              const avg = samples.length
                ? Math.round(samples.reduce((a, b) => a + b, 0) / samples.length)
                : window.__avPerf.fps;
              resolve({ avg, samples, last: { ...window.__avPerf } });
            }
          }, 480);
        });
      },
    };

    if (new URLSearchParams(window.location.search).get("debug") === "1") {
      const dbgBar = document.createElement("div");
      dbgBar.id = "av-dbg-panel";
      dbgBar.style.cssText = "position:fixed;left:8px;bottom:8px;z-index:9999;background:rgba(0,0,0,0.88);border:1px solid #3f3f46;color:#e4e4e7;font:11px/1.35 monospace;padding:6px 8px;max-width:520px;";
      dbgBar.innerHTML = `<div style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:4px;">
        <button type="button" id="av-dbg-reset-idb">RESET IDB</button>
        <button type="button" id="av-dbg-sweep">SWEEP 360</button>
        <button type="button" id="av-dbg-front">FRONT-ZOOM</button>
        <button type="button" id="av-dbg-side">SIDE-ZOOM</button>
        <button type="button" id="av-dbg-macro">MACRO</button>
        <button type="button" id="av-dbg-fps">FPS</button>
      </div><pre id="av-dbg-out" style="margin:0;white-space:pre-wrap;color:#a1a1aa;"></pre>`;
      document.body.appendChild(dbgBar);
      const outEl = document.getElementById("av-dbg-out");
      const showDbg = (obj) => { if (outEl) outEl.textContent = typeof obj === "string" ? obj : JSON.stringify(obj); };
      setInterval(() => {
        if (!outEl || outEl.dataset.locked === "1") return;
        const bt = window.__avBootTiming || {};
        showDbg({ readyMs: bt.readyMs, cacheHit: bt.cacheHit, worker: bt.worker, fps: window.__avPerf.fps, pts: window.__avPerf.points });
      }, 800);
      document.getElementById("av-dbg-reset-idb").onclick = () => {
        const req = indexedDB.deleteDatabase(CACHE_DB_NAME);
        req.onsuccess = req.onerror = req.onblocked = () => { outEl.dataset.locked = "1"; showDbg("IDB_DELETED"); };
      };
      document.getElementById("av-dbg-sweep").onclick = () => {
        outEl.dataset.locked = "1";
        const s = window.__avDebug.sweep({ target: [0, 1.32, 0], radius: 0.34, elev: 0, fromDeg: 0, toDeg: 360, stepDeg: 10 });
        showDbg({ min: s.min, median: s.median, ratio: s.ratio, maxStepDrop: s.maxStepDrop });
      };
      document.getElementById("av-dbg-front").onclick = () => { outEl.dataset.locked = "0"; window.__avDebug.pose("front-zoom"); };
      document.getElementById("av-dbg-side").onclick = () => { outEl.dataset.locked = "0"; window.__avDebug.pose("side-zoom"); };
      document.getElementById("av-dbg-macro").onclick = () => { outEl.dataset.locked = "0"; window.__avDebug.pose("macro-front"); };
      document.getElementById("av-dbg-fps").onclick = async () => {
        outEl.dataset.locked = "1";
        showDbg("MEASURING_FPS...");
        showDbg(await window.__avDebug.measureFps(2200));
      };
    }
  }

  (() => {
    fontsReadyPromise = preloadViewerFonts();
    dbReadyPromise = loadMuscleDatabase();

    const authPromise = sb
      ? sb.auth
          .getSession()
          .then(({ data }) => {
            updateAuthUI(data && data.session ? data.session.user : null);
          })
          .catch((err) => {
            console.warn("[ANATOMY 3D] Session check failed:", err);
            updateAuthUI(null);
          })
      : Promise.resolve().then(() => updateAuthUI(null));

    if (sb) {
      sb.auth.onAuthStateChange((_event, session) => {
        updateAuthUI(session ? session.user : null);
      });
    }

    const modelPromise = resolveAndLoadModel(false);
    Promise.allSettled([fontsReadyPromise, dbReadyPromise, authPromise, modelPromise]);
  })();
}
