// =========================================================
// 01. SCULPTURE / ANATOMY — RYOJI IKEDA X-RAY TEXT SHADER
// =========================================================
(function () {
  // ★ 12/10 인체 모델 구매 후 저장소에 올린 .glb 경로만 입력하세요.
  // 예: const ANATOMY_MODEL_URL = "models/human_anatomy.glb";
  const ANATOMY_MODEL_URL = "";

  const ANATOMY_CORPUS = [
    "CERVICAL · 경추 · TRAPEZIUS · 승모근 · SCAPULA · 견갑골 · ",
    "HUMERUS · 상완골 · DELTOID · 삼각근 · FASCIA · 근막 · ",
    "THORACIC · 흉추 · PECTORALIS · 대흉근 · STERNUM · 흉골 · ",
    "LUMBAR · 요추 · LATISSIMUS · 광배근 · PELVIS · 골반 · ",
    "FEMUR · 대퇴골 · QUADRICEPS · 대퇴사두근 · PATELLA · 슬개골 · ",
    "TIBIA · 경골 · GASTROCNEMIUS · 비복근 · ACHILLES · 아킬레스건 · ",
    "CORTEX · 대뇌피질 · MOTOR · 운동신경 · PROPRIOCEPTION · 고유수용감각 · ",
    "BIOMECHANICS · 생체역학 · KINESIOLOGY · 운동학 · PT · 7800 · "
  ];

  let renderer, scene, camera, rtScene, rtCamera, renderTarget;
  let modelRoot, postQuad, postMaterial;
  let container, telemetryEl;

  let isAutoRotate = true;
  let isFlow = false;
  let isInvert = false;

  const state = {
    rotX: 0.08,
    rotY: 0.0,
    targetRotX: 0.08,
    targetRotY: 0.0,
    zoom: 5.8,
    targetZoom: 5.8,
    panX: 0.0,
    panY: 0.0,
    targetPanX: 0.0,
    targetPanY: 0.0
  };

  let isDragging = false;
  let isPanning = false;
  let prevX = 0;
  let prevY = 0;
  let pinchStartDist = 0;
  let pinchStartZoom = 5.8;
  let clock = null;

  // ---------------------------------------------------------
  // 1) RGB 3-WEIGHT KOREAN/ENGLISH TYPOGRAPHIC ATLAS
  //    R = Thin(300), G = Regular(500), B = Bold(700)
  // ---------------------------------------------------------
  function buildPackedTextTexture() {
    const size = 1024;
    const rows = 42;
    const lineHeight = size / rows;
    const fontSize = Math.floor(lineHeight * 0.72);
    const weights = [300, 500, 700];
    const channels = [];

    weights.forEach((weight) => {
      const c = document.createElement("canvas");
      c.width = size;
      c.height = size;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, size, size);
      ctx.fillStyle = "#ffffff";
      ctx.textBaseline = "middle";
      ctx.font = `${weight} ${fontSize}px "Noto Sans KR", "Courier New", monospace`;

      for (let r = 0; r < rows; r++) {
        const baseStr = ANATOMY_CORPUS[r % ANATOMY_CORPUS.length];
        const lineStr = (baseStr + baseStr + baseStr).slice(r % 11);
        const y = (r + 0.5) * lineHeight;
        ctx.fillText(lineStr, 4, y);
      }
      channels.push(ctx.getImageData(0, 0, size, size).data);
    });

    const outCanvas = document.createElement("canvas");
    outCanvas.width = size;
    outCanvas.height = size;
    const outCtx = outCanvas.getContext("2d");
    const outImg = outCtx.createImageData(size, size);
    const dst = outImg.data;
    const rSrc = channels[0];
    const gSrc = channels[1];
    const bSrc = channels[2];

    for (let i = 0; i < dst.length; i += 4) {
      dst[i] = rSrc[i];         // Thin
      dst[i + 1] = gSrc[i];     // Regular
      dst[i + 2] = bSrc[i];     // Bold
      dst[i + 3] = 255;
    }
    outCtx.putImageData(outImg, 0, 0);

    const tex = new THREE.CanvasTexture(outCanvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    return tex;
  }

  // ---------------------------------------------------------
  // 2) PASS 1 SHADER: ENCODE LIGHTING + FRESNEL + SPECULAR
  //    R = Smooth Half-Lambert Diffuse
  //    G = Fresnel Rim (Angle-based Silhouette)
  //    B = Specular Highlight
  //    A = Object Mask
  // ---------------------------------------------------------
  function createAnatomyDataMaterial() {
    return new THREE.ShaderMaterial({
      vertexShader: `
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          vec3 N = normalize(vNormalView);
          vec3 V = normalize(vViewDir);

          // 3-point clinical studio lighting
          vec3 L1 = normalize(vec3(0.55, 0.72, 0.85));
          vec3 L2 = normalize(vec3(-0.75, -0.20, 0.35));

          float ndl1 = dot(N, L1);
          float halfLambert = clamp(ndl1 * 0.5 + 0.5, 0.0, 1.0);
          float fill = clamp(dot(N, L2) * 0.5 + 0.5, 0.0, 1.0) * 0.28;
          float diffuse = clamp(pow(halfLambert, 1.35) * 0.88 + fill, 0.0, 1.0);

          float fresnel = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.4);

          vec3 H = normalize(L1 + V);
          float spec = pow(max(dot(N, H), 0.0), 28.0);

          gl_FragColor = vec4(diffuse, fresnel, spec, 1.0);
        }
      `
    });
  }

  // ---------------------------------------------------------
  // 3) PASS 2 SHADER: IKEDA CLINICAL SILVER X-RAY TEXT PASS
  // ---------------------------------------------------------
  function createPostMaterial(sceneTex, textTex) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uSceneTex: { value: sceneTex },
        uTextTex: { value: textTex },
        uResolution: { value: new THREE.Vector2(1, 1) },
        uTime: { value: 0 },
        uFlow: { value: 0 },
        uInvert: { value: 0 }
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: `
        precision highp float;
        uniform sampler2D uSceneTex;
        uniform sampler2D uTextTex;
        uniform vec2 uResolution;
        uniform float uTime;
        uniform float uFlow;
        uniform float uInvert;
        varying vec2 vUv;

        void main() {
          vec4 data = texture2D(uSceneTex, vUv);
          float diffuse = data.r;
          float fresnel = data.g;
          float spec = data.b;
          float mask = data.a;

          // Screen-space crisp typographic tiling
          float aspect = uResolution.x / max(uResolution.y, 1.0);
          float tileScale = uResolution.y / 640.0;
          vec2 textUv = vec2(vUv.x * aspect, vUv.y) * max(tileScale, 0.85);

          // Subtle Ryoji Ikeda data drift when FLOW is ON
          float rowIndex = floor(textUv.y * 42.0);
          float rowDir = mod(rowIndex, 2.0) < 0.5 ? 1.0 : -1.0;
          textUv.x += uFlow * uTime * 0.018 * rowDir;

          vec3 weights = texture2D(uTextTex, textUv).rgb;

          // Subtle background telemetry grid (very faint Ikeda vibe)
          vec3 bgDark = vec3(0.0, 0.0, 0.0);
          vec3 bgLight = vec3(0.955, 0.960, 0.968);
          vec3 bgColor = mix(bgDark, bgLight, uInvert);

          if (mask < 0.05) {
            float faintText = weights.r * 0.035;
            vec3 faintTint = mix(vec3(0.28, 0.34, 0.42), vec3(0.75, 0.78, 0.82), uInvert);
            gl_FragColor = vec4(mix(bgColor, faintTint, faintText), 1.0);
            return;
          }

          // Combined luminance + optional scanline pulse
          float scanPulse = 0.0;
          if (uFlow > 0.5) {
            float wave = fract(vUv.y * 1.4 - uTime * 0.22);
            scanPulse = smoothstep(0.94, 1.0, wave) * 0.22;
          }
          float lum = clamp(diffuse * 0.86 + fresnel * 0.34 + spec * 0.40 + scanPulse, 0.0, 1.0);

          // Smooth Thin -> Regular -> Bold glyph transition
          float glyphThinToReg = mix(weights.r, weights.g, smoothstep(0.18, 0.58, lum));
          float glyphAlpha = mix(glyphThinToReg, weights.b, smoothstep(0.55, 0.90, lum));

          // Clinical Silver / X-Ray near-monochrome ramp (Saturation ~8-14%)
          vec3 colShadow = vec3(0.078, 0.102, 0.141);   // #141A24 Deep Slate
          vec3 colMid    = vec3(0.431, 0.478, 0.541);   // #6E7A8A Clinical Silver
          vec3 colRim    = vec3(0.604, 0.706, 0.839);   // #9AB4D6 X-Ray Edge
          vec3 colHigh   = vec3(1.000, 1.000, 1.000);   // #FFFFFF Pure White

          vec3 inkColor = mix(colShadow, colMid, smoothstep(0.05, 0.52, lum));
          inkColor = mix(inkColor, colHigh, smoothstep(0.52, 0.94, lum));
          inkColor = mix(inkColor, colRim, clamp(fresnel * 0.48 * (1.0 - spec), 0.0, 0.55));

          // Subtle volumetric under-glow so curves stay readable between letters
          vec3 surfaceUnder = mix(vec3(0.020, 0.026, 0.036), vec3(0.10, 0.12, 0.15), lum);
          vec3 finalDark = mix(surfaceUnder, inkColor, clamp(glyphAlpha * (0.28 + lum * 0.85), 0.0, 1.0));

          // INVERT mode: Architectural paper + dark slate ink
          vec3 invInk = mix(vec3(0.68, 0.71, 0.75), vec3(0.05, 0.07, 0.10), lum);
          vec3 finalLight = mix(bgLight, invInk, clamp(glyphAlpha * (0.25 + lum * 0.85), 0.0, 1.0));

          vec3 finalColor = mix(finalDark, finalLight, uInvert);
          gl_FragColor = vec4(finalColor, 1.0);
        }
      `
    });
  }

  // ---------------------------------------------------------
  // 4) MODEL LOADER (.GLB AUTO-FIT + PROCEDURAL FALLBACK)
  // ---------------------------------------------------------
  function fitAndAttachModel(obj) {
    while (modelRoot.children.length > 0) {
      modelRoot.remove(modelRoot.children[0]);
    }

    const dataMat = createAnatomyDataMaterial();
    obj.traverse((child) => {
      if (child.isMesh) {
        child.material = dataMat;
        child.geometry.computeVertexNormals();
      }
    });

    const box = new THREE.Box3().setFromObject(obj);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const maxDim = Math.max(size.x, size.y, size.z) || 1;
    const scale = 3.6 / maxDim;
    obj.scale.setScalar(scale);
    obj.position.set(-center.x * scale, -center.y * scale, -center.z * scale);

    modelRoot.add(obj);
  }

  function loadModelOrFallback() {
    if (ANATOMY_MODEL_URL && typeof THREE.GLTFLoader === "function") {
      const loader = new THREE.GLTFLoader();
      loader.load(
        ANATOMY_MODEL_URL,
        (gltf) => {
          fitAndAttachModel(gltf.scene);
        },
        undefined,
        (err) => {
          console.warn("[ANATOMY] GLB load failed, using fallback mesh:", err);
          buildFallbackSculpture();
        }
      );
      return;
    }
    buildFallbackSculpture();
  }

  function buildFallbackSculpture() {
    const geom = new THREE.TorusKnotGeometry(1.15, 0.36, 220, 48, 2, 3);
    const mesh = new THREE.Mesh(geom, createAnatomyDataMaterial());
    fitAndAttachModel(mesh);
  }

  // ---------------------------------------------------------
  // 5) INIT, RESIZE, INTERACTION & RENDER LOOP
  // ---------------------------------------------------------
  function updateTelemetry() {
    if (!telemetryEl) return;
    const degX = ((state.rotX * 180) / Math.PI).toFixed(1).padStart(5, " ");
    const degY = (((state.rotY * 180) / Math.PI) % 360 + 360) % 360;
    const degYStr = degY.toFixed(1).padStart(5, "0");
    const zStr = state.zoom.toFixed(2);
    const px = (state.panX >= 0 ? "+" : "") + state.panX.toFixed(2);
    const py = (state.panY >= 0 ? "+" : "") + state.panY.toFixed(2);
    telemetryEl.textContent = `ROT X:${degX}° Y:${degYStr}° · Z:${zStr} · PAN:${px},${py}`;
  }

  function onResize() {
    if (!container || !renderer) return;
    const w = Math.max(container.clientWidth, 1);
    const h = Math.max(container.clientHeight, 1);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h);
    rtCamera.aspect = w / h;
    rtCamera.updateProjectionMatrix();

    renderTarget.setSize(Math.floor(w * dpr), Math.floor(h * dpr));
    if (postMaterial) {
      postMaterial.uniforms.uResolution.value.set(w * dpr, h * dpr);
    }
  }

  function bindEvents() {
    const dom = renderer.domElement;

    dom.addEventListener("mousedown", (e) => {
      isDragging = true;
      isPanning = e.shiftKey || e.button === 2;
      prevX = e.clientX;
      prevY = e.clientY;
    });

    window.addEventListener("mousemove", (e) => {
      if (!isDragging) return;
      const dx = e.clientX - prevX;
      const dy = e.clientY - prevY;
      prevX = e.clientX;
      prevY = e.clientY;

      if (isPanning) {
        state.targetPanX = Math.max(-2.0, Math.min(2.0, state.targetPanX + dx * 0.005));
        state.targetPanY = Math.max(-2.0, Math.min(2.0, state.targetPanY - dy * 0.005));
      } else {
        state.targetRotY += dx * 0.007;
        state.targetRotX = Math.max(-1.35, Math.min(1.35, state.targetRotX + dy * 0.007));
      }
    });

    window.addEventListener("mouseup", () => {
      isDragging = false;
      isPanning = false;
    });

    dom.addEventListener("wheel", (e) => {
      e.preventDefault();
      state.targetZoom = Math.max(2.2, Math.min(11.0, state.targetZoom + e.deltaY * 0.003));
    }, { passive: false });

    dom.addEventListener("touchstart", (e) => {
      if (e.touches.length === 1) {
        isDragging = true;
        prevX = e.touches[0].clientX;
        prevY = e.touches[0].clientY;
      } else if (e.touches.length === 2) {
        isDragging = false;
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        pinchStartDist = Math.hypot(dx, dy);
        pinchStartZoom = state.targetZoom;
      }
    }, { passive: true });

    dom.addEventListener("touchmove", (e) => {
      if (e.touches.length === 1 && isDragging) {
        const dx = e.touches[0].clientX - prevX;
        const dy = e.touches[0].clientY - prevY;
        prevX = e.touches[0].clientX;
        prevY = e.touches[0].clientY;
        state.targetRotY += dx * 0.008;
        state.targetRotX = Math.max(-1.35, Math.min(1.35, state.targetRotX + dy * 0.008));
      } else if (e.touches.length === 2 && pinchStartDist > 0) {
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const dist = Math.hypot(dx, dy);
        state.targetZoom = Math.max(2.2, Math.min(11.0, pinchStartZoom * (pinchStartDist / Math.max(dist, 1))));
      }
    }, { passive: true });

    dom.addEventListener("touchend", () => {
      isDragging = false;
      pinchStartDist = 0;
    });

    window.addEventListener("resize", onResize);
  }

  function animate() {
    requestAnimationFrame(animate);
    const dt = clock.getDelta();
    const elapsed = clock.getElapsedTime();

    if (isAutoRotate && !isDragging) {
      state.targetRotY += dt * 0.28;
    }

    state.rotX += (state.targetRotX - state.rotX) * 0.1;
    state.rotY += (state.targetRotY - state.rotY) * 0.1;
    state.zoom += (state.targetZoom - state.zoom) * 0.1;
    state.panX += (state.targetPanX - state.panX) * 0.1;
    state.panY += (state.targetPanY - state.panY) * 0.1;

    modelRoot.rotation.set(state.rotX, state.rotY, 0);
    modelRoot.position.set(state.panX, state.panY, 0);
    rtCamera.position.set(0, 0, state.zoom);

    postMaterial.uniforms.uTime.value = elapsed;
    postMaterial.uniforms.uFlow.value = isFlow ? 1.0 : 0.0;
    postMaterial.uniforms.uInvert.value = isInvert ? 1.0 : 0.0;

    // Pass 1: Render 3D anatomy lighting/fresnel data
    renderer.setRenderTarget(renderTarget);
    renderer.clear();
    renderer.render(rtScene, rtCamera);

    // Pass 2: Composite Ikeda X-Ray typographic shader
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);

    updateTelemetry();
  }

  async function init() {
    container = document.getElementById("anatomy-stage");
    telemetryEl = document.getElementById("sculpture-telemetry");
    if (!container || typeof THREE === "undefined") return;

    if (document.fonts && document.fonts.ready) {
      try { await document.fonts.ready; } catch (_) {}
    }

    clock = new THREE.Clock();
    renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: "high-performance" });
    renderer.setClearColor(0x000000, 0);
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    rtScene = new THREE.Scene();
    rtCamera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
    rtCamera.position.z = state.zoom;

    modelRoot = new THREE.Group();
    rtScene.add(modelRoot);

    renderTarget = new THREE.WebGLRenderTarget(1, 1, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat
    });

    scene = new THREE.Scene();
    camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    const textTex = buildPackedTextTexture();
    postMaterial = createPostMaterial(renderTarget.texture, textTex);
    postQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), postMaterial);
    scene.add(postQuad);

    loadModelOrFallback();
    onResize();
    bindEvents();
    animate();
  }

  // Global HUD controls matching index.html
  window.toggleAutoRotate = function () {
    isAutoRotate = !isAutoRotate;
    const btn = document.getElementById("btn-autorotate");
    if (btn) {
      btn.classList.toggle("active", isAutoRotate);
      btn.textContent = `ROTATE : ${isAutoRotate ? "ON" : "OFF"}`;
    }
  };

  window.toggleFlow = function () {
    isFlow = !isFlow;
    const btn = document.getElementById("btn-flow");
    if (btn) {
      btn.classList.toggle("active", isFlow);
      btn.textContent = `FLOW : ${isFlow ? "ON" : "OFF"}`;
    }
  };

  window.toggleInvertMode = function () {
    isInvert = !isInvert;
    const btn = document.getElementById("btn-invert");
    if (btn) {
      btn.classList.toggle("active", isInvert);
      btn.textContent = `INVERT : ${isInvert ? "ON" : "OFF"}`;
    }
    const stageWrap = container ? container.closest(".stage-wrap") : null;
    if (stageWrap) stageWrap.classList.toggle("inverted", isInvert);
  };

  window.resetAnatomyView = function () {
    state.targetRotX = 0.08;
    state.targetRotY = 0.0;
    state.targetZoom = 5.8;
    state.targetPanX = 0.0;
    state.targetPanY = 0.0;
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
