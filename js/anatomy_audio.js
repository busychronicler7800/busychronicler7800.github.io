// =========================================================
// PROCEDURAL WEB AUDIO ENGINE (RYOJI IKEDA INSPIRED)
// Zero external assets · Pure sine / impulse / filtered noise
// =========================================================

export function createAnatomyAudioEngine() {
  let ctx = null;
  let masterGain = null;
  let compressor = null;

  // Continuous synthesis nodes
  let droneOsc = null;
  let droneSubOsc = null;
  let droneGain = null;
  let droneFilter = null;

  let carrierOsc = null;
  let carrierGain = null;

  let motionNoiseSrc = null;
  let motionFilter = null;
  let motionGain = null;

  let enabled = false;
  let sectionVisible = true;
  let initialized = false;

  let lastHoverTs = 0;
  let lastFlowStep = -1;
  let lastNumTick = -1;
  let lastMacroPulseTs = 0;

  const MASTER_MAX = 0.13;

  function ensureContext() {
    if (initialized && ctx) return true;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;

    ctx = new AudioCtx();

    compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -16;
    compressor.knee.value = 12;
    compressor.ratio.value = 6;
    compressor.attack.value = 0.002;
    compressor.release.value = 0.08;
    compressor.connect(ctx.destination);

    masterGain = ctx.createGain();
    masterGain.gain.value = 0.0001;
    masterGain.connect(compressor);

    // 1) Sub-bass architectural drone (55Hz + 110Hz)
    droneFilter = ctx.createBiquadFilter();
    droneFilter.type = "lowpass";
    droneFilter.frequency.value = 220;
    droneFilter.Q.value = 1.2;

    droneGain = ctx.createGain();
    droneGain.gain.value = 0.0001;

    droneOsc = ctx.createOscillator();
    droneOsc.type = "sine";
    droneOsc.frequency.value = 55;

    droneSubOsc = ctx.createOscillator();
    droneSubOsc.type = "sine";
    droneSubOsc.frequency.value = 110;
    const subHarmGain = ctx.createGain();
    subHarmGain.gain.value = 0.22;

    droneOsc.connect(droneFilter);
    droneSubOsc.connect(subHarmGain);
    subHarmGain.connect(droneFilter);
    droneFilter.connect(droneGain);
    droneGain.connect(masterGain);
    droneOsc.start();
    droneSubOsc.start();

    // 2) Macro close-up high-frequency data carrier
    carrierOsc = ctx.createOscillator();
    carrierOsc.type = "sine";
    carrierOsc.frequency.value = 2400;

    carrierGain = ctx.createGain();
    carrierGain.gain.value = 0.0001;

    carrierOsc.connect(carrierGain);
    carrierGain.connect(masterGain);
    carrierOsc.start();

    // 3) Rotational motion dial texture (bandpass white noise)
    const noiseLen = ctx.sampleRate * 2;
    const noiseBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
    const ch = noiseBuf.getChannelData(0);
    for (let i = 0; i < noiseLen; i++) {
      ch[i] = Math.random() * 2 - 1;
    }
    motionNoiseSrc = ctx.createBufferSource();
    motionNoiseSrc.buffer = noiseBuf;
    motionNoiseSrc.loop = true;

    motionFilter = ctx.createBiquadFilter();
    motionFilter.type = "bandpass";
    motionFilter.frequency.value = 1600;
    motionFilter.Q.value = 7.5;

    motionGain = ctx.createGain();
    motionGain.gain.value = 0.0001;

    motionNoiseSrc.connect(motionFilter);
    motionFilter.connect(motionGain);
    motionGain.connect(masterGain);
    motionNoiseSrc.start();

    initialized = true;
    return true;
  }

  function isAudible() {
    return Boolean(enabled && sectionVisible && !document.hidden && ctx && ctx.state === "running");
  }

  function syncMasterState() {
    if (!ctx || !masterGain) return;
    const now = ctx.currentTime;
    const shouldPlay = enabled && sectionVisible && !document.hidden;
    if (shouldPlay) {
      if (ctx.state === "suspended") {
        ctx.resume().catch(() => {});
      }
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setTargetAtTime(MASTER_MAX, now, 0.045);
    } else {
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setTargetAtTime(0.0001, now, 0.035);
    }
  }

  function createPanner(panVal) {
    if (typeof ctx.createStereoPanner === "function") {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-0.85, Math.min(0.85, panVal || 0));
      p.connect(masterGain);
      return p;
    }
    return masterGain;
  }

  function emitSinePing(freq, durSec, amp, panVal = 0, freqEnd = null) {
    if (!isAudible()) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(Math.max(40, Math.min(12000, freq)), now);
    if (freqEnd !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, Math.min(12000, freqEnd)), now + durSec);
    }

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(amp, now + Math.min(0.002, durSec * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, now + durSec);

    const dest = createPanner(panVal);
    osc.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + durSec + 0.008);
  }

  function setEnabled(nextEnabled) {
    enabled = Boolean(nextEnabled);
    if (enabled) {
      if (!ensureContext()) {
        enabled = false;
        return false;
      }
      if (ctx.state === "suspended") {
        ctx.resume().then(() => {
          syncMasterState();
          triggerSwitch("audio_on");
        }).catch(() => {});
      } else {
        syncMasterState();
        triggerSwitch("audio_on");
      }
    } else {
      syncMasterState();
    }
    return enabled;
  }

  function setSectionVisible(visible) {
    const next = Boolean(visible);
    if (next === sectionVisible) return;
    sectionVisible = next;
    syncMasterState();
  }

  function triggerHover(normY = 0.5, pan = 0) {
    if (!isAudible()) return;
    const nowMs = performance.now();
    if (nowMs - lastHoverTs < 34) return;
    lastHoverTs = nowMs;

    const y = Math.max(0, Math.min(1, normY));
    const freq = 1400 + y * 2800;
    emitSinePing(freq, 0.011, 0.14, pan);
  }

  function triggerSelect(normY = 0.5, pan = 0, pointCount = 8000) {
    if (!isAudible()) return;
    const y = Math.max(0, Math.min(1, normY));
    const baseFreq = 620 + y * 360;
    // Sharp lock-on impulse
    emitSinePing(3600 + y * 800, 0.007, 0.22, pan);
    // Pure harmonic pair
    emitSinePing(baseFreq, 0.055, 0.18, pan);
    emitSinePing(baseFreq * 2.0, 0.042, 0.10, pan);
    // Subtle sub-bass weight proportional to muscle pointCount
    const weight = Math.max(0.06, Math.min(0.24, (pointCount / 60000) * 0.22));
    emitSinePing(82, 0.085, weight, pan * 0.4, 55);
  }

  function triggerDeselect() {
    if (!isAudible()) return;
    emitSinePing(520, 0.036, 0.12, 0, 220);
  }

  function triggerSwitch(kind = "default") {
    if (!isAudible()) return;
    const freqMap = {
      audio_on: 1760,
      typo: 2093,
      mesh: 1046,
      eng: 1568,
      ko: 1760,
      hanja: 1976,
      ascii: 2349,
      num: 3136,
      color: 1318,
      invert_on: 2637,
      invert_off: 1318,
      flow_on: 2217,
      flow_off: 1108,
      reset: 880,
      isolate: 2489,
    };
    const f = freqMap[kind] || 1600;
    emitSinePing(f, 0.016, 0.18, 0);
    if (kind === "audio_on") {
      setTimeout(() => emitSinePing(3520, 0.024, 0.14, 0), 42);
    }
  }

  function updateFrame({
    dist = 1.7,
    angularVel = 0,
    flow = false,
    invert = false,
    scriptMode = "eng",
    numTick = 0,
    isolated = false,
    introActive = false,
  }) {
    if (!isAudible()) return;
    const now = ctx.currentTime;
    const nowMs = performance.now();

    // 1) Distance-driven balance: overview = deep sub-bass, macro = high data carrier
    const closeFactor = Math.max(0, Math.min(1, (0.75 - dist) / 0.62));
    const baseDroneFreq = invert ? 110 : 55;
    const velDetune = Math.min(3.5, angularVel * 1.4);
    droneOsc.frequency.setTargetAtTime(baseDroneFreq + velDetune * 0.25, now, 0.06);
    droneSubOsc.frequency.setTargetAtTime(baseDroneFreq * 2.0, now, 0.06);
    droneFilter.frequency.setTargetAtTime(invert ? 420 : (isolated ? 140 : 210), now, 0.08);
    const targetDroneGain = (0.28 - closeFactor * 0.12) * (isolated ? 0.72 : 1.0);
    droneGain.gain.setTargetAtTime(Math.max(0.0001, targetDroneGain), now, 0.08);

    // 2) Macro data carrier sine (audible when zoomed into glyphs)
    const carrierFreq = (invert ? 3200 : 2200) + closeFactor * 2400 + Math.min(400, angularVel * 120);
    carrierOsc.frequency.setTargetAtTime(carrierFreq, now, 0.04);
    const targetCarrierGain = closeFactor > 0.02 ? closeFactor * closeFactor * 0.085 : 0.0001;
    carrierGain.gain.setTargetAtTime(targetCarrierGain, now, 0.05);

    // Macro micro-scanner ticks when very close to glyphs
    if (closeFactor > 0.42) {
      const intervalMs = introActive ? 110 : Math.max(85, 220 - closeFactor * 120);
      if (nowMs - lastMacroPulseTs >= intervalMs) {
        lastMacroPulseTs = nowMs;
        const pFreq = 3400 + closeFactor * 2200 + (Math.random() - 0.5) * 400;
        const pan = (Math.random() - 0.5) * 0.5;
        emitSinePing(pFreq, 0.0045, 0.045 * closeFactor, pan);
      }
    }

    // 3) Rotation friction dial texture
    const velNorm = Math.max(0, Math.min(1, (angularVel - 0.018) / 2.2));
    motionFilter.frequency.setTargetAtTime((invert ? 2800 : 1450) + velNorm * 1600, now, 0.04);
    motionGain.gain.setTargetAtTime(velNorm > 0.005 ? velNorm * 0.14 : 0.0001, now, 0.045);

    // 4) FLOW 128 BPM micro-clock (117.1875ms per 16th note)
    if (flow) {
      const step = Math.floor(nowMs / 117.1875);
      if (step !== lastFlowStep) {
        lastFlowStep = step;
        const accent = step % 4 === 0;
        const pan = (step % 2 === 0 ? -0.22 : 0.22);
        emitSinePing(accent ? 4200 : 2800, 0.0035, accent ? 0.075 : 0.036, pan);
      }
    } else {
      lastFlowStep = -1;
    }

    // 5) NUM mode binary tick pulse
    if (scriptMode === "num" && numTick !== lastNumTick) {
      lastNumTick = numTick;
      const hi = (numTick % 3 === 0);
      emitSinePing(hi ? 3520 : 1760, 0.006, 0.055, hi ? 0.18 : -0.18);
    }
  }

  document.addEventListener("visibilitychange", syncMasterState);

  return {
    setEnabled,
    setSectionVisible,
    triggerHover,
    triggerSelect,
    triggerDeselect,
    triggerSwitch,
    updateFrame,
    isEnabled: () => enabled,
  };
}
