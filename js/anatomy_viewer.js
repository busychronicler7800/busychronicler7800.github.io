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

const FALLBACK_MUSCLES = [
  {
    mesh_key: "trapezius",
    mesh_aliases: ["Trapezius", "Trapezius_L", "Trapezius_R"],
    region: "TRUNK",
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
    mesh_aliases: ["Deltoid_Anterior_Middle_Posterior", "Deltoid_L", "Deltoid_R", "Deltoid"],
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
    mesh_aliases: ["Pectoralis_Major_Clavicular_Sternocostal_Abdominal", "Pectoralis_Major"],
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
  renderMode: "typo",    // "typo" (default 3D surface typography) | "mesh"
  colorEnabled: false,   // false (default strict monochrome) | true
  loadedSourceKey: null,
  camAnim: null,
  defaultCamPos: new THREE.Vector3(0, 1.35, 3.2),
  defaultTarget: new THREE.Vector3(0, 1.05, 0),
};

const textTextureCache = new Map();
const fallbackWhiteTex = (() => {
  const data = new Uint8Array([255, 255, 255, 255]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
})();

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
  const btnColor = document.getElementById("btn-av-color");
  const btnIsolate = document.getElementById("btn-av-isolate");
  const btnHide = document.getElementById("btn-av-hide");
  const btnReset = document.getElementById("btn-av-reset");
  const btnWireframe = document.getElementById("btn-av-wireframe");
  const btnAutoRotate = document.getElementById("btn-av-autorotate");

  // =========================================================
  // THREE.JS SCENE SETUP (CRISP MONOCHROME STUDIO LIGHTING)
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
  controls.minDistance = 0.4;
  controls.maxDistance = 10;
  controls.target.copy(state.defaultTarget);
  controls.update();

  controls.addEventListener("start", () => {
    state.camAnim = null;
  });

  const gridHelper = new THREE.GridHelper(4, 16, 0x222228, 0x101014);
  gridHelper.position.y = 0;
  scene.add(gridHelper);

  const modelRoot = new THREE.Group();
  scene.add(modelRoot);

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let pointerDownPos = { x: 0, y: 0 };

  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath(DRACO_DECODER_PATH);
  const gltfLoader = new GLTFLoader();
  gltfLoader.setDRACOLoader(dracoLoader);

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

  function getSurfaceLabelForMesh(meshName) {
    const rec = findMuscleRecord(meshName);
    if (rec) {
      const en = String(rec.name_en || meshName.replace(/_/g, " ")).toUpperCase();
      const ko = String(rec.name_ko || "").trim();
      return ko ? `${en} · ${ko}` : en;
    }
    return String(meshName || "MUSCLE").replace(/_/g, " ").trim().toUpperCase();
  }

  // =========================================================
  // 3D SURFACE TYPOGRAPHY TEXTURE + TRIPLANAR SHADER
  // =========================================================
  function getMuscleTextTexture(labelText) {
    const key = String(labelText || "MUSCLE");
    if (textTextureCache.has(key)) {
      return textTextureCache.get(key);
    }

    const W = 512;
    const H = 256;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");

    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, W, H);

    const rows = 5;
    const rowH = H / rows;
    const fontSize = 27;
    ctx.font = `700 ${fontSize}px "Noto Sans KR", "Helvetica Neue", Consolas, monospace`;
    ctx.fillStyle = "#ffffff";
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";

    const phrase = `${key}   ·   `;
    const phraseW = Math.max(40, ctx.measureText(phrase).width);

    for (let r = 0; r < rows; r++) {
      const y = (r + 0.5) * rowH;
      const offset = ((r * 0.37) % 1) * phraseW;
      let x = -offset;
      while (x < W + phraseW) {
        ctx.fillText(phrase, x, y);
        x += phraseW;
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = maxAnisotropy;
    tex.needsUpdate = true;

    textTextureCache.set(key, tex);
    return tex;
  }

  function createSurfaceTypoMaterial(mesh, origMat) {
    const origMap = origMat && origMat.map ? origMat.map : null;
    const origColor = origMat && origMat.color ? origMat.color.clone() : new THREE.Color(0xb8bcc4);
    const isBone = isBoneOrNonMuscle(mesh.name, origMat ? origMat.name : "");
    const label = isBone ? "" : getSurfaceLabelForMesh(mesh.name);
    const textTex = isBone ? fallbackWhiteTex : getMuscleTextTexture(label);

    const uniforms = {
      uTextTex: { value: textTex },
      uOrigTex: { value: origMap || fallbackWhiteTex },
      uHasOrigTex: { value: origMap ? 1.0 : 0.0 },
      uOrigColor: { value: origColor },
      uIsBone: { value: isBone ? 1.0 : 0.0 },
      uShowTypo: { value: state.renderMode === "typo" ? 1.0 : 0.0 },
      uColorEnabled: { value: state.colorEnabled ? 1.0 : 0.0 },
      uSelected: { value: 0.0 },
      uHovered: { value: 0.0 },
      uDimmed: { value: 0.0 },
      uTextScale: { value: 9.2 },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms,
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
        uniform sampler2D uTextTex;
        uniform sampler2D uOrigTex;
        uniform float uHasOrigTex;
        uniform vec3 uOrigColor;
        uniform float uIsBone;
        uniform float uShowTypo;
        uniform float uColorEnabled;
        uniform float uSelected;
        uniform float uHovered;
        uniform float uDimmed;
        uniform float uTextScale;

        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying vec2 vUv;

        float sampleTriplanarText(vec3 p, vec3 n) {
          vec3 an = abs(n);
          vec3 w = pow(an, vec3(6.0));
          w /= max(w.x + w.y + w.z, 0.0001);

          // Flip horizontal axis on back/left faces so text reads left-to-right from every angle
          float sx = n.z < 0.0 ? -p.x : p.x;
          float sz = n.x < 0.0 ? p.z : -p.z;

          vec2 aspect = vec2(0.5, 1.0);
          vec2 uvZ = vec2(sx, p.y) * uTextScale * aspect;
          vec2 uvX = vec2(sz, p.y) * uTextScale * aspect;
          vec2 uvY = vec2(p.x, p.z) * uTextScale * aspect;

          float tz = texture2D(uTextTex, uvZ).r;
          float tx = texture2D(uTextTex, uvX).r;
          float ty = texture2D(uTextTex, uvY).r;

          return tz * w.z + tx * w.x + ty * w.y;
        }

        void main() {
          vec3 N = normalize(vWorldNormal);
          vec3 V = normalize(cameraPosition - vWorldPos);

          // Crisp 3-point monochrome studio lighting
          vec3 keyDir = normalize(vec3(0.48, 0.72, 0.86));
          vec3 fillDir = normalize(vec3(-0.72, 0.12, 0.56));
          vec3 backDir = normalize(vec3(-0.25, 0.55, -0.82));

          float keyDiff = dot(N, keyDir) * 0.5 + 0.5;
          keyDiff = pow(keyDiff, 1.35);
          float fillDiff = max(dot(N, fillDir), 0.0) * 0.34;
          float backDiff = max(dot(N, backDir), 0.0) * 0.28;

          vec3 H = normalize(keyDir + V);
          float spec = pow(max(dot(N, H), 0.0), 28.0) * 0.26;
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.4);

          float lightScalar = 0.28 + keyDiff * 0.76 + fillDiff + backDiff;

          float textMask = 0.0;
          if (uShowTypo > 0.5 && uIsBone < 0.5) {
            textMask = smoothstep(0.18, 0.72, sampleTriplanarText(vWorldPos, N));
          }

          vec3 finalCol;

          if (uColorEnabled > 0.5) {
            vec3 texRgb = uHasOrigTex > 0.5 ? texture2D(uOrigTex, vUv).rgb : uOrigColor;
            vec3 baseColor = texRgb * lightScalar + vec3(spec);

            if (uSelected > 0.5) {
              baseColor = texRgb * (lightScalar * 1.18) + vec3(spec * 1.2) + vec3(0.28 * fresnel);
              if (uShowTypo > 0.5 && uIsBone < 0.5) {
                baseColor = mix(baseColor, vec3(1.0), textMask * 0.82);
              }
            } else {
              if (uDimmed > 0.5) {
                baseColor *= 0.45;
              }
              if (uHovered > 0.5) {
                baseColor = baseColor * 1.16 + vec3(0.16 * fresnel);
              }
              if (uShowTypo > 0.5 && uIsBone < 0.5) {
                float textMix = uHovered > 0.5 ? 0.65 : (uDimmed > 0.5 ? 0.32 : 0.48);
                baseColor = mix(baseColor, vec3(0.95), textMask * textMix);
              }
            }
            finalCol = clamp(baseColor, 0.0, 1.0);
          } else {
            // Strict monochrome (COLOR : OFF) — ZERO color tint
            if (uIsBone > 0.5) {
              float boneBase = uSelected > 0.5 ? 0.42 : (uDimmed > 0.5 ? 0.08 : 0.14);
              float boneRim = uSelected > 0.5 ? 0.42 : 0.16;
              float v = boneBase * lightScalar + spec * 0.45 + boneRim * fresnel;
              finalCol = vec3(clamp(v, 0.0, 1.0));
            } else if (uSelected > 0.5) {
              float surf = clamp(0.38 * lightScalar + spec * 0.9, 0.18, 0.62);
              float rim = 0.52 * fresnel;
              vec3 surfCol = vec3(surf + rim);
              vec3 textCol = vec3(1.0);
              finalCol = mix(surfCol, textCol, textMask * 0.96);
            } else if (uHovered > 0.5) {
              float surf = clamp(0.28 * lightScalar + spec * 0.6 + 0.28 * fresnel, 0.10, 0.52);
              finalCol = mix(vec3(surf), vec3(0.96), textMask * 0.85);
            } else {
              float surfTone = uDimmed > 0.5 ? 0.11 : 0.20;
              float textBrightness = uDimmed > 0.5 ? (0.34 * lightScalar) : clamp(0.76 * lightScalar + 0.14, 0.32, 0.88);
              float surf = clamp(surfTone * lightScalar + spec * 0.35 + 0.15 * fresnel, 0.04, 0.42);
              finalCol = mix(vec3(surf), vec3(textBrightness), textMask * (uDimmed > 0.5 ? 0.55 : 0.80));
            }
          }

          gl_FragColor = vec4(clamp(finalCol, 0.0, 1.0), 1.0);
        }
      `,
    });

    return { mat, isBone };
  }

  function refreshMuscleSurfaceLabels() {
    for (const mesh of state.meshes) {
      if (mesh.userData.isBone) continue;
      const label = getSurfaceLabelForMesh(mesh.name);
      if (mesh.userData.surfaceLabel !== label) {
        mesh.userData.surfaceLabel = label;
        mesh.material.uniforms.uTextTex.value = getMuscleTextTexture(label);
      }
    }
  }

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
          refreshMuscleSurfaceLabels();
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
    refreshMuscleSurfaceLabels();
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
    head.userData.nonInteractive = true;
    rig.add(head);

    const parts = [
      { name: "Trapezius", geom: new THREE.ConeGeometry(0.22, 0.24, 20), pos: [0, 1.50, -0.07], rot: [0.18, 0, Math.PI], scale: [1.1, 1.0, 0.45], tone: 0xa1a1aa },
      { name: "Deltoid_L", geom: new THREE.SphereGeometry(0.095, 20, 16), pos: [0.26, 1.44, 0.0], rot: [0, 0, -0.25], scale: [0.95, 1.25, 0.95], tone: 0xb4b4bc },
      { name: "Deltoid_R", geom: new THREE.SphereGeometry(0.095, 20, 16), pos: [-0.26, 1.44, 0.0], rot: [0, 0, 0.25], scale: [0.95, 1.25, 0.95], tone: 0xb4b4bc },
      { name: "Pectoralis_Major_L", geom: new THREE.SphereGeometry(0.12, 22, 16), pos: [0.105, 1.37, 0.095], rot: [0, 0.18, 0], scale: [1.05, 0.78, 0.52], tone: 0xd4d4d8 },
      { name: "Pectoralis_Major_R", geom: new THREE.SphereGeometry(0.12, 22, 16), pos: [-0.105, 1.37, 0.095], rot: [0, -0.18, 0], scale: [1.05, 0.78, 0.52], tone: 0xd4d4d8 },
      { name: "Rectus_Abdominis", geom: new THREE.CapsuleGeometry(0.085, 0.24, 10, 18), pos: [0, 1.08, 0.095], rot: [0, 0, 0], scale: [1.15, 1.0, 0.45], tone: 0xa1a1aa },
      { name: "Rectus_Femoris_L", geom: new THREE.CapsuleGeometry(0.072, 0.34, 10, 18), pos: [0.115, 0.54, 0.04], rot: [0, 0, -0.03], scale: [1, 1, 1], tone: 0xbcbcc4 },
      { name: "Rectus_Femoris_R", geom: new THREE.CapsuleGeometry(0.072, 0.34, 10, 18), pos: [-0.115, 0.54, 0.04], rot: [0, 0, 0.03], scale: [1, 1, 1], tone: 0xbcbcc4 },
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
    while (modelRoot.children.length > 0) {
      modelRoot.remove(modelRoot.children[0]);
    }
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

    state.meshes = [];
    rootObj.traverse((child) => {
      if (!child.isMesh || child.userData.nonInteractive) return;
      if (!child.name) child.name = `Mesh_${state.meshes.length + 1}`;

      const origMat = Array.isArray(child.material) ? child.material[0] : child.material;
      const { mat, isBone } = createSurfaceTypoMaterial(child, origMat);
      child.material = mat;
      child.userData.isBone = isBone;
      child.userData.surfaceLabel = isBone ? "" : getSurfaceLabelForMesh(child.name);
      state.meshes.push(child);
    });

    state.selectedMesh = null;
    state.hoveredMesh = null;
    state.hiddenMeshes.clear();
    state.isIsolated = false;

    if (modelStatusEl) {
      modelStatusEl.textContent = label;
      modelStatusEl.classList.toggle("is-live", isLiveModel);
    }
    if (meshCounterEl) {
      meshCounterEl.textContent = `MESHES : ${state.meshes.length}`;
    }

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
    state.defaultTarget.copy(center);
    state.defaultCamPos.set(center.x, center.y + maxDim * 0.12, center.z + maxDim * 1.9);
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
    box.getCenter(center);
    const offset = camera.position.clone().sub(controls.target);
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
    while (modelRoot.children.length > 0) {
      modelRoot.remove(modelRoot.children[0]);
    }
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
          loadGlbFromUrl(data.signedUrl, "MODEL: ANATOMY 3D (LIVE)", true);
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
  // VISUAL STATE SYNC (TYPO / MESH / STRICT MONO / COLOR)
  // =========================================================
  function applyVisualState() {
    const hasSel = Boolean(state.selectedMesh);
    const isTypo = state.renderMode === "typo";
    const isColor = state.colorEnabled;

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

      const mat = mesh.material;
      mat.wireframe = state.wireframe;
      if (mat.uniforms) {
        mat.uniforms.uShowTypo.value = isTypo ? 1.0 : 0.0;
        mat.uniforms.uColorEnabled.value = isColor ? 1.0 : 0.0;
        mat.uniforms.uSelected.value = isSelected ? 1.0 : 0.0;
        mat.uniforms.uHovered.value = isHovered ? 1.0 : 0.0;
        mat.uniforms.uDimmed.value = hasSel && !isSelected ? 1.0 : 0.0;
      }
    }

    if (btnModeTypo) btnModeTypo.classList.toggle("active", isTypo);
    if (btnModeMesh) btnModeMesh.classList.toggle("active", !isTypo);
    if (btnColor) {
      btnColor.classList.toggle("active", isColor);
      btnColor.textContent = isColor ? "COLOR : ON" : "COLOR : OFF";
    }
    if (toneBadgeEl) {
      toneBadgeEl.textContent = `MODE : ${isTypo ? "TYPO" : "MESH"} · COLOR : ${isColor ? "ON" : "OFF"}`;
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
          <p>3D 인체 표면에 각인된 근육을 클릭하거나 상단 칩을 선택하면 해당 근육만 순백 고대비로 강조되며 기시·정지·지배신경·작용 정보가 표시됩니다.</p>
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
      <div class="${animate ? "av-detail-view" : ""}">
        <div class="av-detail-top">
          <div class="av-detail-head-row">
            <span class="av-region-tag">${escHtml(regionLabel)}</span>
            <button type="button" class="btn-sm" data-action="deselect">← OVERVIEW</button>
          </div>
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
