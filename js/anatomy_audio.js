// =========================================================
// RYOJI IKEDA SUB-BASS & STEPPED FREQUENCY AUDIO ENGINE
// Zero external assets · Zero rotation wind/filter sweep
// Pure sine beating · Stepped harmonic FM · Soft-limited sub
// =========================================================

export function createAnatomyAudioEngine(initialEnabled = true) {
  let ctx = null;
  let masterGain = null;
  let compressor = null;
  let softLimiter = null;
  let streamDest = null;

  // 1) Sub-Bass Architecture (Pure Sine Drone + Phase Beating + Audible 2nd Harmonic)
  let subMainOsc = null;   // 55.0Hz (A1) -> lowers smoothly to ~45Hz on zoom-in
  let subDeepOsc = null;   // 41.20Hz (E1) -> lowers smoothly to ~36.7Hz on zoom-in
  let subBeatOsc = null;   // rootEff + 0.25Hz + angularVel * 0.45Hz (pure beating on rotation)
  let subHarm2Osc = null;  // 2x fundamental (~90~110Hz) keeps bass weight audible on phone/laptop speakers
  let subHarm2Mix = null;
  let subGain = null;

  // 2) Stepped Frequency Carrier + Subtle FM (Zoom / FLOW / NUM / Mode)
  let carrierOsc = null;
  let fmModOsc = null;
  let fmDepthGain = null;
  let carrierFilter = null;
  let carrierGain = null;

  let enabled = Boolean(initialEnabled);
  let sectionVisible = true;
  let initialized = false;
  let unlocked = false;

  let lastHoverTs = 0;
  let lastFlowStep = -1;
  let lastNumTick = -1;
  let lastMacroPulseTs = 0;
  let lastZoomStep = -1;
  let breathPhase = 0;
  let lastBreathTs = performance.now();
  let currentBeatHz = 0.25;

  const MASTER_MAX = 0.22;

  // Pure harmonic steps rooted at A1 (55Hz) — deeper ceiling on close-up, zero harsh highs
  const HARMONIC_STEPS_HZ = [55.0, 73.42, 82.41, 110.0, 146.83];
  const HOVER_STEPS_HZ = [110.0, 130.81, 146.83, 164.81, 196.0, 220.0];

  function quantizeHoverFreq(normY) {
    const y = Math.max(0, Math.min(1, normY));
    const idx = Math.min(HOVER_STEPS_HZ.length - 1, Math.floor(y * HOVER_STEPS_HZ.length));
    return HOVER_STEPS_HZ[idx];
  }

  function makeSoftClipCurve(samples = 1024) {
    const curve = new Float32Array(samples);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / (samples - 1) - 1;
      curve[i] = Math.tanh(x * 1.45);
    }
    return curve;
  }

  function ensureContext() {
    if (initialized && ctx) return true;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;

    ctx = new AudioCtx();

    // Output stage: DynamicsCompressor -> Soft Limiter -> Destination (+ MediaStream for Reel capture)
    compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -12;
    compressor.knee.value = 10;
    compressor.ratio.value = 6;
    compressor.attack.value = 0.002;
    compressor.release.value = 0.08;

    softLimiter = ctx.createWaveShaper();
    softLimiter.curve = makeSoftClipCurve(1024);
    softLimiter.oversample = "2x";

    masterGain = ctx.createGain();
    masterGain.gain.value = 0.0001;

    masterGain.connect(compressor);
    compressor.connect(softLimiter);
    softLimiter.connect(ctx.destination);

    if (typeof ctx.createMediaStreamDestination === "function") {
      streamDest = ctx.createMediaStreamDestination();
      softLimiter.connect(streamDest);
    }

    // 1) Sub-Bass Architecture (Pure Sine: 55Hz + 41.2Hz + 55.25Hz Beating)
    subGain = ctx.createGain();
    subGain.gain.value = 0.0001;
    subGain.connect(masterGain);

    const subMainMix = ctx.createGain();
    subMainMix.gain.value = 0.52;
    subMainMix.connect(subGain);

    const subDeepMix = ctx.createGain();
    subDeepMix.gain.value = 0.28;
    subDeepMix.connect(subGain);

    const subBeatMix = ctx.createGain();
    subBeatMix.gain.value = 0.36;
    subBeatMix.connect(subGain);

    subHarm2Mix = ctx.createGain();
    subHarm2Mix.gain.value = 0.12;
    subHarm2Mix.connect(subGain);

    subMainOsc = ctx.createOscillator();
    subMainOsc.type = "sine";
    subMainOsc.frequency.value = 55.0;
    subMainOsc.connect(subMainMix);

    subDeepOsc = ctx.createOscillator();
    subDeepOsc.type = "sine";
    subDeepOsc.frequency.value = 41.2;
    subDeepOsc.connect(subDeepMix);

    subBeatOsc = ctx.createOscillator();
    subBeatOsc.type = "sine";
    subBeatOsc.frequency.value = 55.25;
    subBeatOsc.connect(subBeatMix);

    subHarm2Osc = ctx.createOscillator();
    subHarm2Osc.type = "sine";
    subHarm2Osc.frequency.value = 110.0;
    subHarm2Osc.connect(subHarm2Mix);

    subMainOsc.start();
    subDeepOsc.start();
    subBeatOsc.start();
    subHarm2Osc.start();

    // 2) Stepped Frequency Carrier + Subtle FM (Pure Sine -> Lowpass safety cap)
    carrierFilter = ctx.createBiquadFilter();
    carrierFilter.type = "lowpass";
    carrierFilter.frequency.value = 680;
    carrierFilter.Q.value = 0.8;

    carrierGain = ctx.createGain();
    carrierGain.gain.value = 0.0001;

    carrierOsc = ctx.createOscillator();
    carrierOsc.type = "sine";
    carrierOsc.frequency.value = 110.0;

    fmModOsc = ctx.createOscillator();
    fmModOsc.type = "sine";
    fmModOsc.frequency.value = 55.0;

    fmDepthGain = ctx.createGain();
    fmDepthGain.gain.value = 0.0;

    fmModOsc.connect(fmDepthGain);
    fmDepthGain.connect(carrierOsc.frequency);

    carrierOsc.connect(carrierFilter);
    carrierFilter.connect(carrierGain);
    carrierGain.connect(masterGain);

    carrierOsc.start();
    fmModOsc.start();

    initialized = true;
    return true;
  }

  function isAudible() {
    return Boolean(
      enabled && sectionVisible && !document.hidden && ctx && ctx.state === "running"
    );
  }

  function syncMasterState(fadeTimeConstant = 0.06) {
    if (!ctx || !masterGain) return;
    const now = ctx.currentTime;
    const shouldPlay = enabled && sectionVisible && !document.hidden;
    if (shouldPlay) {
      if (ctx.state === "suspended") {
        ctx.resume().catch(() => {});
      }
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setTargetAtTime(MASTER_MAX, now, fadeTimeConstant);
    } else {
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setTargetAtTime(0.0001, now, 0.035);
    }
  }

  function createPanner(panVal) {
    if (ctx && typeof ctx.createStereoPanner === "function") {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-0.65, Math.min(0.65, panVal || 0));
      p.connect(masterGain);
      return p;
    }
    return masterGain;
  }

  // Ultra-clean pure sine sub/low-mid impulse (strictly <= 880Hz, zero harsh highs)
  function emitSineImpulse({
    freq = 110,
    freqEnd = null,
    durSec = 0.045,
    amp = 0.2,
    pan = 0,
    attackSec = 0.0025,
  }) {
    if (!isAudible()) return;
    if (!subMainOsc || !subDeepOsc || !subBeatOsc || !subGain || !carrierOsc || !fmModOsc || !fmDepthGain || !carrierGain) {
      return;
    }
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();

    const startHz = Math.max(27.5, Math.min(880, freq));
    osc.type = "sine";
    osc.frequency.setValueAtTime(startHz, now);
    if (freqEnd !== null) {
      const endHz = Math.max(27.5, Math.min(880, freqEnd));
      osc.frequency.exponentialRampToValueAtTime(endHz, now + durSec);
    }

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(amp, now + Math.min(attackSec, durSec * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, now + durSec);

    const dest = createPanner(pan);
    osc.connect(g);
    g.connect(dest);

    osc.start(now);
    osc.stop(now + durSec + 0.01);
  }

  // Called on first user gesture (pointerdown/touchstart/wheel/keydown) for default-ON autoplay unlock
  function unlockFromGesture(onUnlocked) {
    if (!enabled) return false;
    if (unlocked && ctx && ctx.state === "running") {
      if (typeof onUnlocked === "function") onUnlocked();
      return true;
    }
    if (!ensureContext()) return false;
    const fadeIn = () => {
      if (!ctx || ctx.state !== "running") return;
      unlocked = true;
      if (typeof onUnlocked === "function") onUnlocked();
      if (!enabled) return;
      // Smooth 0.6s fade-in (~3 * 0.20s time constant)
      syncMasterState(0.20);
    };
    if (ctx.state === "suspended") {
      ctx.resume().then(fadeIn).catch(() => {});
    } else {
      fadeIn();
    }
    return unlocked;
  }

  function setEnabled(nextEnabled) {
    enabled = Boolean(nextEnabled);
    if (enabled) {
      if (!ensureContext()) {
        enabled = false;
        return false;
      }
      unlocked = true;
      if (ctx.state === "suspended") {
        ctx.resume().then(() => {
          if (!enabled) return;
          syncMasterState(0.14);
          triggerSwitch("audio_on");
        }).catch(() => {});
      } else {
        syncMasterState(0.14);
        triggerSwitch("audio_on");
      }
    } else {
      syncMasterState(0.03);
    }
    return enabled;
  }

  function setSectionVisible(visible) {
    const next = Boolean(visible);
    if (next === sectionVisible) return;
    sectionVisible = next;
    syncMasterState(0.06);
  }

  // Hover: ultra-short, solid low-mid sine impulse (110Hz~220Hz)
  function triggerHover(normY = 0.5, pan = 0) {
    if (!isAudible()) return;
    const nowMs = performance.now();
    if (nowMs - lastHoverTs < 65) return;
    lastHoverTs = nowMs;

    const f = quantizeHoverFreq(normY);
    emitSineImpulse({
      freq: f,
      durSec: 0.028,
      amp: 0.14,
      pan: pan * 0.55,
      attackSec: 0.002,
    });
  }

  // Click Select: deep sub-punch (95Hz -> 48Hz) + short pure sine harmonic lock-on
  function triggerSelect(normY = 0.5, pan = 0, pointCount = 8000) {
    if (!isAudible()) return;
    const f = quantizeHoverFreq(normY);
    const weight = Math.max(0.24, Math.min(0.42, 0.24 + (pointCount / 65000) * 0.18));

    // 1) Heavy sub-bass punch (95Hz -> 48Hz)
    emitSineImpulse({
      freq: 95,
      freqEnd: 48,
      durSec: 0.115,
      amp: weight,
      pan: pan * 0.25,
      attackSec: 0.002,
    });

    // 2) Short pure sine harmonic lock-on
    emitSineImpulse({
      freq: f,
      durSec: 0.075,
      amp: 0.15,
      pan: pan * 0.6,
      attackSec: 0.003,
    });
  }

  function triggerDeselect() {
    if (!isAudible()) return;
    emitSineImpulse({
      freq: 82.41,
      freqEnd: 48,
      durSec: 0.085,
      amp: 0.18,
      pan: 0,
      attackSec: 0.002,
    });
  }

  function triggerSwitch(kind = "default") {
    if (!isAudible()) return;
    const freqMap = {
      audio_on: 110.0,
      typo: 164.81,
      mesh: 82.41,
      eng: 110.0,
      ko: 130.81,
      hanja: 146.83,
      ascii: 164.81,
      num: 220.0,
      color: 164.81,
      invert_on: 164.81,
      invert_off: 110.0,
      flow_on: 164.81,
      flow_off: 82.41,
      reset: 82.41,
      isolate: 196.0,
    };
    const f = freqMap[kind] || 110.0;
    emitSineImpulse({
      freq: f,
      durSec: 0.045,
      amp: 0.16,
      pan: 0,
      attackSec: 0.002,
    });
    if (kind === "audio_on") {
      setTimeout(() => {
        emitSineImpulse({
          freq: 164.81,
          durSec: 0.09,
          amp: 0.14,
          pan: 0,
          attackSec: 0.003,
        });
      }, 60);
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
    if (!subMainOsc || !subDeepOsc || !subBeatOsc || !subGain || !carrierOsc || !fmModOsc || !fmDepthGain || !carrierGain) {
      return;
    }
    const now = ctx.currentTime;
    const nowMs = performance.now();

    const closeFactor = Math.max(0, Math.min(1, (1.15 - dist) / 0.95));
    const baseRoot = invert ? 65.41 : 55.0; // A1 (55Hz) dark / C2 (65.41Hz) light
    const baseDeep = invert ? 43.65 : 41.20;

    // Smooth downward bass shift on zoom-in while staying within speaker-audible 36~46Hz floor
    const rootFreq = Math.max(43.65, baseRoot * (1.0 - closeFactor * 0.175));
    const deepSubFreq = Math.max(36.71, baseDeep * (1.0 - closeFactor * 0.11));

    // 1) Pure Sine Sub-Bass & Rotation Phase-Shift Beating (ZERO filter sweep / wind!)
    // At rest: gentle 0.25Hz hypnotic beating; on rotate: shifts smoothly up to +2.2Hz
    const rotBeatDelta = Math.min(2.2, Math.max(0, angularVel) * 0.45);
    currentBeatHz = 0.25 + rotBeatDelta;
    subMainOsc.frequency.setTargetAtTime(rootFreq, now, 0.08);
    subDeepOsc.frequency.setTargetAtTime(deepSubFreq, now, 0.10);
    subBeatOsc.frequency.setTargetAtTime(rootFreq + 0.25 + rotBeatDelta, now, 0.06);
    subHarm2Osc.frequency.setTargetAtTime(rootFreq * 2.0, now, 0.08);
    subHarm2Mix.gain.setTargetAtTime(0.11 + closeFactor * 0.08, now, 0.08);

    const targetSubGain = (0.44 + closeFactor * 0.06) * (isolated ? 0.82 : 1.0);
    subGain.gain.setTargetAtTime(Math.max(0.0001, targetSubGain), now, 0.09);

    // 2) Stepped Frequency Carrier + Subtle FM Modulation (Discrete Harmonic Steps)
    const zoomStep = Math.min(
      HARMONIC_STEPS_HZ.length - 1,
      Math.max(0, Math.floor(closeFactor * HARMONIC_STEPS_HZ.length))
    );
    const stepFreq = HARMONIC_STEPS_HZ[zoomStep] * (invert ? 1.1892 : 1.0);
    carrierOsc.frequency.setTargetAtTime(stepFreq, now, 0.03);
    fmModOsc.frequency.setTargetAtTime(rootFreq * (flow ? 2.0 : 1.0), now, 0.05);
    fmDepthGain.gain.setTargetAtTime(
      closeFactor * 6.5 + (flow ? 4.0 : 0.0) + Math.min(3.5, angularVel * 1.1),
      now,
      0.05
    );
    const targetCarrierGain =
      closeFactor > 0.08 || flow ? 0.045 + closeFactor * 0.095 : 0.0001;
    carrierGain.gain.setTargetAtTime(targetCarrierGain, now, 0.07);

    // Subtle discrete low-mid step impulse when crossing zoom harmonic boundary
    if (lastZoomStep !== -1 && zoomStep !== lastZoomStep) {
      emitSineImpulse({
        freq: stepFreq,
        durSec: 0.032,
        amp: 0.10,
        pan: 0,
        attackSec: 0.002,
      });
    }
    lastZoomStep = zoomStep;

    // 3) Close-up Precision Sub-Impulse (Ryoji Ikeda micro-pulse, low-mid only)
    if (closeFactor > 0.48) {
      const intervalMs = introActive ? 160 : Math.max(135, 290 - closeFactor * 140);
      if (nowMs - lastMacroPulseTs >= intervalMs) {
        lastMacroPulseTs = nowMs;
        emitSineImpulse({
          freq: stepFreq,
          durSec: 0.022,
          amp: 0.065 * closeFactor,
          pan: (Math.random() - 0.5) * 0.3,
          attackSec: 0.0018,
        });
      }
    }

    // 4) FLOW 128 BPM minimal sub-bass pulse (117.1875ms per 16th)
    if (flow) {
      const step = Math.floor(nowMs / 117.1875);
      if (step !== lastFlowStep) {
        lastFlowStep = step;
        const downbeat = step % 4 === 0;
        const offbeat = step % 4 === 2;
        if (downbeat) {
          emitSineImpulse({
            freq: rootFreq * 2.0,
            freqEnd: rootFreq,
            durSec: 0.072,
            amp: 0.22,
            pan: 0,
            attackSec: 0.002,
          });
        } else if (offbeat) {
          emitSineImpulse({
            freq: rootFreq * 3.0,
            durSec: 0.024,
            amp: 0.08,
            pan: step % 8 === 2 ? -0.25 : 0.25,
            attackSec: 0.0018,
          });
        }
      }
    } else {
      lastFlowStep = -1;
    }

    // 5) NUM mode stepped frequency tick
    if (scriptMode === "num" && numTick !== lastNumTick) {
      lastNumTick = numTick;
      const hi = numTick % 4 === 0;
      emitSineImpulse({
        freq: hi ? rootFreq * 4.0 : rootFreq * 2.0,
        durSec: 0.028,
        amp: hi ? 0.11 : 0.075,
        pan: hi ? 0.2 : -0.2,
        attackSec: 0.0018,
      });
    }
  }

  // Subtle 3.2% luminance breathing synced to sub-bass beating phase (zero flashing)
  function getBreathFactor() {
    if (!isAudible()) return 1.0;
    const nowMs = performance.now();
    const dt = Math.min(0.1, Math.max(0, (nowMs - lastBreathTs) * 0.001));
    lastBreathTs = nowMs;
    breathPhase = (breathPhase + Math.PI * 2 * currentBeatHz * dt) % (Math.PI * 2);
    return 1.0 + 0.032 * Math.sin(breathPhase);
  }

  function getAudioStream() {
    if (!ctx && enabled) ensureContext();
    return streamDest ? streamDest.stream : null;
  }

  document.addEventListener("visibilitychange", () => syncMasterState(0.05));

  return {
    setEnabled,
    unlockFromGesture,
    setSectionVisible,
    triggerHover,
    triggerSelect,
    triggerDeselect,
    triggerSwitch,
    updateFrame,
    getBreathFactor,
    getAudioStream,
    isEnabled: () => enabled,
    isUnlocked: () => unlocked,
  };
}
