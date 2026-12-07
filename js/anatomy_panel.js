// =========================================================
// ANATOMY DETAIL PANEL (PC SLIDE-IN / MOBILE BOTTOM SHEET)
// + SUPABASE anatomy_muscles CRUD & 3D ISOLATE HOOKS
// =========================================================
(function () {
  let musclesCache = [];
  let activeMuscle = null;
  let isPanelOpen = false;
  let isIsolated = false;
  let isEditorOpen = false;

  const REGION_LABELS = {
    HEAD_NECK: "HEAD & NECK · 두경부",
    SHOULDER: "SHOULDER · 견관절",
    UPPER_LIMB: "UPPER LIMB · 상지",
    TRUNK: "TRUNK · 체간",
    LOWER_LIMB: "LOWER LIMB · 하지"
  };

  function escHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function isAdminUser() {
    return (
      typeof currentUser !== "undefined" &&
      currentUser &&
      typeof ADMIN_EMAIL !== "undefined" &&
      currentUser.email === ADMIN_EMAIL
    );
  }

  function dispatchAnatomyEvent(name, detail) {
    window.dispatchEvent(new CustomEvent(name, { detail }));
  }

  async function loadAnatomyMuscles(force = false) {
    if (musclesCache.length > 0 && !force) return musclesCache;
    if (typeof sb === "undefined") return [];

    try {
      const { data, error } = await sb
        .from("anatomy_muscles")
        .select("*")
        .order("region", { ascending: true })
        .order("name_ko", { ascending: true });

      if (error) throw error;
      musclesCache = data || [];
      renderMuscleChips();
      if (!activeMuscle && musclesCache.length > 0) {
        activeMuscle = musclesCache[0];
        renderMuscleDetail();
      }
      return musclesCache;
    } catch (err) {
      console.warn("[ANATOMY] Failed to load anatomy_muscles:", err);
      const body = document.getElementById("ap-body-content");
      if (body) {
        body.innerHTML = `<p style="font-size:0.8rem; color:#9aa4b2;">해부학 데이터를 불러오지 못했습니다: ${escHtml(err.message)}</p>`;
      }
      return [];
    }
  }

  function renderMuscleChips(filterText = "") {
    const wrap = document.getElementById("ap-chips");
    if (!wrap) return;
    const q = (filterText || "").trim().toLowerCase();

    const filtered = musclesCache.filter((m) => {
      if (!q) return true;
      return (
        (m.name_ko || "").toLowerCase().includes(q) ||
        (m.name_en || "").toLowerCase().includes(q) ||
        (m.other_names || "").toLowerCase().includes(q) ||
        (m.mesh_key || "").toLowerCase().includes(q)
      );
    });

    if (filtered.length === 0) {
      wrap.innerHTML = `<span style="font-size:0.74rem; color:#7e8794;">일치하는 근육이 없습니다.</span>`;
      return;
    }

    wrap.innerHTML = filtered
      .map((m) => {
        const activeCls = activeMuscle && activeMuscle.mesh_key === m.mesh_key ? "active" : "";
        return `<button type="button" class="ap-chip ${activeCls}" onclick="selectAnatomyMuscleByKey('${escHtml(m.mesh_key)}')">${escHtml(m.name_ko)}</button>`;
      })
      .join("");
  }

  function renderMuscleDetail() {
    const body = document.getElementById("ap-body-content");
    if (!body) return;

    const adminFlag = isAdminUser();

    if (!activeMuscle) {
      body.innerHTML = `
        <p style="font-size:0.82rem; color:#8d97a5; line-height:1.6;">
          표시할 근육 데이터가 없습니다. 상단에서 근육을 선택하거나 새 데이터를 등록하세요.
        </p>
        ${adminFlag ? `<button type="button" class="btn-outline" style="margin-top:12px;" onclick="openAnatomyEditor(true)">+ NEW MUSCLE</button>` : ""}
      `;
      return;
    }

    const m = activeMuscle;
    const regionLabel = REGION_LABELS[m.region] || m.region || "ANATOMY";
    const subNames = [m.name_latin, m.other_names].filter(Boolean).join(" · ");

    const specs = [
      { label: "ORIGIN · 기시", val: m.origin },
      { label: "INSERTION · 정지", val: m.insertion },
      { label: "NERVE · 지배신경", val: m.nerve },
      { label: "ACTION · 작용", val: m.action },
      { label: "BLOOD SUPPLY · 혈액공급", val: m.blood_supply },
      { label: "CLINICAL NOTES · 임상 특이사항", val: m.clinical_notes, clinical: true }
    ].filter((s) => s.val && String(s.val).trim());

    body.innerHTML = `
      <div class="ap-title-block">
        <span class="ap-region-tag">${escHtml(regionLabel)}</span>
        <div class="ap-name-ko">${escHtml(m.name_ko)}</div>
        <div class="ap-name-en">${escHtml(m.name_en)}</div>
        ${subNames ? `<div class="ap-name-sub">${escHtml(subNames)}</div>` : ""}
      </div>

      <div class="ap-action-bar">
        <button type="button" class="btn-outline ap-isolate-btn ${isIsolated ? "active" : ""}" id="btn-ap-isolate" onclick="toggleIsolateAnatomyMuscle()">
          ${isIsolated ? "ISOLATE : ON (단독 보기 중)" : "ISOLATE MUSCLE (단독 보기)"}
        </button>
        ${
          adminFlag
            ? `
          <button type="button" class="btn-sm" onclick="openAnatomyEditor(false)">EDIT</button>
          <button type="button" class="btn-sm" onclick="openAnatomyEditor(true)">+ NEW</button>
        `
            : ""
        }
      </div>

      <div class="ap-spec-list">
        ${specs
          .map(
            (s) => `
          <div class="ap-spec-item ${s.clinical ? "clinical" : ""}">
            <div class="ap-spec-label">${escHtml(s.label)}</div>
            <div class="ap-spec-val">${escHtml(s.val)}</div>
          </div>
        `
          )
          .join("")}
      </div>

      <div id="ap-admin-editor-slot"></div>
    `;

    if (isEditorOpen && adminFlag) {
      renderAdminEditorForm(false);
    }
  }

  function renderAdminEditorForm(isNew) {
    const slot = document.getElementById("ap-admin-editor-slot");
    if (!slot || !isAdminUser()) return;
    const m = isNew || !activeMuscle ? {} : activeMuscle;
    const aliasesStr = Array.isArray(m.mesh_aliases) ? m.mesh_aliases.join(", ") : "";

    slot.innerHTML = `
      <div class="ap-admin-editor">
        <div style="font-size:0.74rem; font-weight:700; color:#ffffff; margin-bottom:10px; letter-spacing:0.08em;">
          ADMIN : ${isNew ? "ADD NEW MUSCLE" : "EDIT MUSCLE DATA"}
        </div>
        <div class="form-group">
          <label>MESH KEY (영문 소문자 ID · 예: biceps_brachii)</label>
          <input type="text" id="ape-mesh-key" value="${escHtml(m.mesh_key || "")}" ${isNew ? "" : "readonly"} />
        </div>
        <div class="form-group">
          <label>MESH ALIASES (.glb 내부 메쉬명, 쉼표 구분)</label>
          <input type="text" id="ape-aliases" value="${escHtml(aliasesStr)}" placeholder="Biceps_Brachii_L, Biceps_Brachii_R" />
        </div>
        <div class="form-group">
          <label>REGION (부위)</label>
          <select id="ape-region">
            <option value="HEAD_NECK" ${m.region === "HEAD_NECK" ? "selected" : ""}>HEAD &amp; NECK (두경부)</option>
            <option value="SHOULDER" ${m.region === "SHOULDER" ? "selected" : ""}>SHOULDER (견관절)</option>
            <option value="UPPER_LIMB" ${m.region === "UPPER_LIMB" ? "selected" : ""}>UPPER LIMB (상지)</option>
            <option value="TRUNK" ${!m.region || m.region === "TRUNK" ? "selected" : ""}>TRUNK (체간)</option>
            <option value="LOWER_LIMB" ${m.region === "LOWER_LIMB" ? "selected" : ""}>LOWER LIMB (하지)</option>
          </select>
        </div>
        <div class="form-group">
          <label>한글명 (NAME KO)</label>
          <input type="text" id="ape-name-ko" value="${escHtml(m.name_ko || "")}" />
        </div>
        <div class="form-group">
          <label>영문명 (NAME EN)</label>
          <input type="text" id="ape-name-en" value="${escHtml(m.name_en || "")}" />
        </div>
        <div class="form-group">
          <label>라틴어명 (LATIN)</label>
          <input type="text" id="ape-name-latin" value="${escHtml(m.name_latin || "")}" />
        </div>
        <div class="form-group">
          <label>신용어 · 이명 (OTHER NAMES)</label>
          <input type="text" id="ape-other-names" value="${escHtml(m.other_names || "")}" />
        </div>
        <div class="form-group">
          <label>ORIGIN (기시)</label>
          <textarea id="ape-origin" rows="2">${escHtml(m.origin || "")}</textarea>
        </div>
        <div class="form-group">
          <label>INSERTION (정지)</label>
          <textarea id="ape-insertion" rows="2">${escHtml(m.insertion || "")}</textarea>
        </div>
        <div class="form-group">
          <label>NERVE (지배신경)</label>
          <textarea id="ape-nerve" rows="2">${escHtml(m.nerve || "")}</textarea>
        </div>
        <div class="form-group">
          <label>ACTION (작용)</label>
          <textarea id="ape-action" rows="2">${escHtml(m.action || "")}</textarea>
        </div>
        <div class="form-group">
          <label>BLOOD SUPPLY (혈액공급 · 선택)</label>
          <input type="text" id="ape-blood" value="${escHtml(m.blood_supply || "")}" />
        </div>
        <div class="form-group">
          <label>CLINICAL NOTES (임상 특이사항)</label>
          <textarea id="ape-clinical" rows="3">${escHtml(m.clinical_notes || "")}</textarea>
        </div>
        <div style="display:flex; gap:8px; align-items:center;">
          <button type="button" class="btn" onclick="saveAnatomyMuscleForm()">SAVE TO DB</button>
          <button type="button" class="btn-outline" onclick="closeAnatomyEditor()">CANCEL</button>
          <span id="ape-status" style="font-size:0.74rem; color:#9ab4d6;"></span>
        </div>
      </div>
    `;
  }

  function setPanelOpen(open) {
    isPanelOpen = open;
    const panel = document.getElementById("anatomy-panel");
    const stageWrap = document.querySelector("#sec-anatomy .stage-wrap");
    const idxBtn = document.getElementById("btn-anatomy-index");

    if (panel) {
      panel.classList.toggle("open", open);
      if (!open) panel.classList.remove("expanded");
    }
    if (stageWrap) stageWrap.classList.toggle("panel-open", open);
    if (idxBtn) idxBtn.classList.toggle("active", open);

    if (!open && isIsolated) {
      isIsolated = false;
      dispatchAnatomyEvent("anatomy:isolate-toggle", { isolated: false, meshKey: null, aliases: [] });
    }

    dispatchAnatomyEvent("anatomy:panel-toggle", { open, muscle: activeMuscle });
  }

  // ---------------------------------------------------------
  // GLOBAL HOOKS (HUD + FUTURE 3D RAYCASTER)
  // ---------------------------------------------------------
  window.toggleAnatomyPanel = async function () {
    if (!isPanelOpen) {
      await loadAnatomyMuscles();
      setPanelOpen(true);
    } else {
      setPanelOpen(false);
    }
  };

  window.closeAnatomyPanel = function () {
    isEditorOpen = false;
    setPanelOpen(false);
  };

  window.toggleAnatomyMobileExpand = function () {
    const panel = document.getElementById("anatomy-panel");
    const btn = document.getElementById("btn-ap-expand");
    if (!panel) return;
    const expanded = panel.classList.toggle("expanded");
    if (btn) btn.textContent = expanded ? "축소 ▼" : "확장 ▲";
  };

  window.filterAnatomyMuscles = function (val) {
    renderMuscleChips(val);
  };

  window.selectAnatomyMuscleByKey = function (meshKey) {
    const found = musclesCache.find((m) => m.mesh_key === meshKey);
    if (!found) return;
    activeMuscle = found;
    isEditorOpen = false;
    isIsolated = false;
    renderMuscleChips(document.getElementById("ap-search")?.value || "");
    renderMuscleDetail();
    dispatchAnatomyEvent("anatomy:select", {
      meshKey: found.mesh_key,
      aliases: found.mesh_aliases || []
    });
  };

  // 3D 모델(.glb) 메쉬 클릭 시 호출할 공용 진입점
  window.openAnatomyMuscle = async function (meshNameOrKey) {
    await loadAnatomyMuscles();
    const norm = String(meshNameOrKey || "").trim().toLowerCase();
    const found = musclesCache.find((m) => {
      if ((m.mesh_key || "").toLowerCase() === norm) return true;
      return (m.mesh_aliases || []).some((a) => String(a).toLowerCase() === norm);
    });

    if (found) {
      activeMuscle = found;
    }
    isEditorOpen = false;
    renderMuscleChips();
    renderMuscleDetail();
    setPanelOpen(true);
  };

  window.toggleIsolateAnatomyMuscle = function () {
    if (!activeMuscle) return;
    isIsolated = !isIsolated;
    const btn = document.getElementById("btn-ap-isolate");
    if (btn) {
      btn.classList.toggle("active", isIsolated);
      btn.textContent = isIsolated ? "ISOLATE : ON (단독 보기 중)" : "ISOLATE MUSCLE (단독 보기)";
    }
    dispatchAnatomyEvent("anatomy:isolate-toggle", {
      isolated: isIsolated,
      meshKey: activeMuscle.mesh_key,
      aliases: activeMuscle.mesh_aliases || []
    });
  };

  window.openAnatomyEditor = function (isNew) {
    if (!isAdminUser()) return;
    isEditorOpen = true;
    renderAdminEditorForm(Boolean(isNew));
  };

  window.closeAnatomyEditor = function () {
    isEditorOpen = false;
    const slot = document.getElementById("ap-admin-editor-slot");
    if (slot) slot.innerHTML = "";
  };

  window.saveAnatomyMuscleForm = async function () {
    if (!isAdminUser()) return;
    const statusEl = document.getElementById("ape-status");
    const meshKey = (document.getElementById("ape-mesh-key")?.value || "").trim().toLowerCase();
    const nameKo = (document.getElementById("ape-name-ko")?.value || "").trim();
    const nameEn = (document.getElementById("ape-name-en")?.value || "").trim();

    if (!meshKey || !nameKo || !nameEn) {
      if (statusEl) statusEl.textContent = "MESH KEY, 한글명, 영문명은 필수입니다.";
      return;
    }

    const aliasesRaw = document.getElementById("ape-aliases")?.value || "";
    const meshAliases = aliasesRaw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const payload = {
      mesh_key: meshKey,
      mesh_aliases: meshAliases,
      region: document.getElementById("ape-region")?.value || "TRUNK",
      name_ko: nameKo,
      name_en: nameEn,
      name_latin: (document.getElementById("ape-name-latin")?.value || "").trim(),
      other_names: (document.getElementById("ape-other-names")?.value || "").trim(),
      origin: (document.getElementById("ape-origin")?.value || "").trim(),
      insertion: (document.getElementById("ape-insertion")?.value || "").trim(),
      nerve: (document.getElementById("ape-nerve")?.value || "").trim(),
      action: (document.getElementById("ape-action")?.value || "").trim(),
      blood_supply: (document.getElementById("ape-blood")?.value || "").trim(),
      clinical_notes: (document.getElementById("ape-clinical")?.value || "").trim(),
      is_published: true,
      updated_at: new Date().toISOString()
    };

    if (statusEl) statusEl.textContent = "저장 중...";
    const { error } = await sb.from("anatomy_muscles").upsert(payload, { onConflict: "mesh_key" });
    if (error) {
      if (statusEl) statusEl.textContent = "오류: " + error.message;
      return;
    }

    isEditorOpen = false;
    await loadAnatomyMuscles(true);
    window.selectAnatomyMuscleByKey(meshKey);
  };

  // ESC 키로 패널 닫기
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && isPanelOpen) {
      window.closeAnatomyPanel();
    }
  });
})();
