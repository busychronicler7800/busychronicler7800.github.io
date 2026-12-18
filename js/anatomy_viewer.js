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
  renderTone: "mono",
  loadedSourceKey: null,
  defaultCamPos: new THREE.Vector3(0, 1.35, 3.2),
  defaultTarget: new THREE.Vector3(0, 1.05, 0),
};

const monoTextureCache = new Map();

const hostEl = document.getElementById("av-canvas-host");
if (hostEl) {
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

  const btnTone = document.getElementById("btn-av-tone");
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
  renderer.toneMappingExposure = 1.08;
  hostEl.appendChild(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.minDistance = 0.6;
  controls.maxDistance = 10;
  controls.target.copy(state.defaultTarget);
  controls.update();

  scene.add(new THREE.AmbientLight(0xd4d4d8, 0.68));

  const keyLight = new THREE.DirectionalLight(0xffffff, 1.55);
  keyLight.position.set(2.5, 4.2, 3.2);
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0xa1a1aa, 0.95);
  rimLight.position.set(-3.0, 2.5, -2.5);
  scene.add(rimLight);

  const fillLight = new THREE.DirectionalLight(0x71717a, 0.48);
  fillLight.position.set(0, -2.0, 2.0);
  scene.add(fillLight);

  const gridHelper = new THREE.GridHelper(4, 16, 0x262626, 0x121214);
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
          renderMeshChips(searchEl ? searchEl.value : "");
          renderDetailPanel();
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

  function getMonochromeTexture(origTex) {
    if (!origTex || !origTex.image) return null;
    if (monoTextureCache.has(origTex.uuid)) {
      return monoTextureCache.get(origTex.uuid);
    }

    try {
      const img = origTex.image;
      const w = img.width || img.naturalWidth || 0;
      const h = img.height || img.naturalHeight || 0;
      if (!w || !h) return null;

      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, w, h);

      const imgData = ctx.getImageData(0, 0, w, h);
      const d = imgData.data;
      for (let i = 0; i < d.length; i += 4) {
        const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        const boosted = Math.max(0, Math.min(255, (lum - 128) * 1.18 + 136));
        d[i] = Math.round(boosted * 0.96);
        d[i + 1] = Math.round(boosted * 0.98);
        d[i + 2] = Math.round(Math.min(255, boosted * 1.03));
      }
      ctx.putImageData(imgData, 0, 0);

      const monoTex = new THREE.CanvasTexture(canvas);
      monoTex.flipY = origTex.flipY;
      monoTex.wrapS = origTex.wrapS;
      monoTex.wrapT = origTex.wrapT;
      monoTex.colorSpace = THREE.SRGBColorSpace;
      monoTex.needsUpdate = true;

      monoTextureCache.set(origTex.uuid, monoTex);
      return monoTex;
    } catch (err) {
      console.warn("[ANATOMY 3D] Monochrome texture synthesis fallback:", err);
      return null;
    }
  }

  function createMonochromeMaterial(tone = 0x9ca3af) {
    return new THREE.MeshStandardMaterial({
      color: tone,
      roughness: 0.65,
      metalness: 0.08,
      emissive: new THREE.Color(0x000000),
      emissiveIntensity: 0.0,
      wireframe: state.wireframe,
    });
  }

  function buildDummyAnatomyRig() {
    const rig = new THREE.Group();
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

      const baseMat = child.material
        ? (Array.isArray(child.material) ? child.material[0].clone() : child.material.clone())
        : createMonochromeMaterial(0xa1a1aa);

      if (!baseMat.emissive) baseMat.emissive = new THREE.Color(0x000000);
      child.material = baseMat;

      const origMap = baseMat.map || null;
      const monoMap = origMap ? getMonochromeTexture(origMap) : null;

      child.userData.origMap = origMap;
      child.userData.monoMap = monoMap;
      child.userData.origColor = baseMat.color ? baseMat.color.clone() : new THREE.Color(0xffffff);
      child.userData.origEmissive = baseMat.emissive.clone();
      child.userData.origRoughness = typeof baseMat.roughness === "number" ? baseMat.roughness : 0.65;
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

    fitCameraToModel();
    applyVisualState();
    renderMeshChips(searchEl ? searchEl.value : "");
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
    renderDetailPanel();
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
      showLockOverlay(
        "ADMIN AUTHENTICATION REQUIRED",
        "잠금 미리보기 모드입니다.",
        !isAdminUser()
      );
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

  function applyVisualState() {
    const hasSel = Boolean(state.selectedMesh);
    const isMono = state.renderTone === "mono";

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

      const targetMap = isMono
        ? (isSelected && mesh.userData.origMap ? mesh.userData.origMap : (mesh.userData.monoMap || mesh.userData.origMap || null))
        : (mesh.userData.origMap || null);

      if (mat.map !== targetMap) {
        mat.map = targetMap;
        mat.needsUpdate = true;
      }

      if (isSelected) {
        mat.color.setHex(0xffffff);
        mat.emissive.setHex(isMono ? 0x3b1f1f : 0x45454d);
        mat.emissiveIntensity = isMono ? 0.34 : 0.42;
        if (typeof mat.roughness === "number") mat.roughness = 0.45;
      } else if (isHovered) {
        if (isMono) {
          mat.color.setHex(0xe4e4e7);
          mat.emissive.setHex(0x27272a);
          mat.emissiveIntensity = 0.35;
        } else {
          mat.color.copy(mesh.userData.origColor);
          mat.emissive.setHex(0x3f3f46);
          mat.emissiveIntensity = 0.42;
        }
        if (typeof mat.roughness === "number") mat.roughness = 0.55;
      } else if (isMono) {
        mat.color.setHex(hasSel ? 0x5c616a : 0x9fa5b0);
        mat.emissive.setHex(0x000000);
        mat.emissiveIntensity = 0.0;
        if (typeof mat.roughness === "number") mat.roughness = 0.74;
      } else {
        if (hasSel) {
          mat.color.copy(mesh.userData.origColor).multiplyScalar(0.55);
        } else {
          mat.color.copy(mesh.userData.origColor);
        }
        mat.emissive.copy(mesh.userData.origEmissive);
        mat.emissiveIntensity = 0.0;
        if (typeof mat.roughness === "number") mat.roughness = mesh.userData.origRoughness;
      }
    }

    if (btnTone) {
      btnTone.classList.toggle("active", isMono);
      btnTone.textContent = isMono ? "TONE : MONO" : "TONE : REAL";
    }
    if (toneBadgeEl) {
      toneBadgeEl.textContent = isMono ? "TONE : MONOCHROME" : "TONE : REALISTIC";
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

  function selectMesh(mesh) {
    state.selectedMesh = mesh || null;
    if (!mesh) {
      state.isIsolated = false;
    } else if (state.hiddenMeshes.has(mesh.name)) {
      state.hiddenMeshes.delete(mesh.name);
    }
    applyVisualState();
    renderMeshChips(searchEl ? searchEl.value : "");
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
    renderMeshChips(searchEl ? searchEl.value : "");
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
    renderMeshChips(searchEl ? searchEl.value : "");
    renderDetailPanel();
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

  function renderDetailPanel() {
    if (!detailBodyEl) return;
    if (!state.selectedMesh) {
      detailBodyEl.innerHTML = `
        <div class="av-empty-state">
          <div class="av-empty-title">SELECT A MUSCLE MESH</div>
          <p>3D 뷰포트에서 근육 메쉬를 클릭하거나 상단 칩을 선택하면 해당 근육만 선명하게 강조되며 기시·정지·지배신경·작용 정보가 표시됩니다.</p>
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
    if (hit) selectMesh(hit);
  });

  if (chipsEl) {
    chipsEl.addEventListener("click", (ev) => {
      const btn = ev.target.closest(".av-chip");
      if (!btn) return;
      const targetName = btn.getAttribute("data-mesh-name");
      const mesh = state.meshes.find((m) => m.name === targetName);
      if (mesh) selectMesh(mesh);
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
    });
  }

  if (searchEl) searchEl.addEventListener("input", (ev) => renderMeshChips(ev.target.value));
  if (btnTone) {
    btnTone.addEventListener("click", () => {
      state.renderTone = state.renderTone === "mono" ? "realistic" : "mono";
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
    controls.update();
    renderer.render(scene, camera);
  }
  animate();

  (async () => {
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
