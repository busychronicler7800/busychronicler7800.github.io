// =========================================================
// PROCEDURAL WEB AUDIO ENGINE (DEEP BASS & ELECTRONIC FREQ)
// Zero external assets · Unified A1 (55Hz) harmonic tuning
// =========================================================

export function createAnatomyAudioEngine() {
  let ctx = null;
  let masterGain = null;
  let compressor = null;

  // 1) Base Sub-Bass Drone (55Hz A1 + 110Hz A2)
  let droneOsc = null;
  let droneSubOsc = null;
  let droneFilter = null;
  let droneGain = null;

  // 2) Rotation Harmonic Bass Sweep (replaces noisy friction)
  let rotOscA = null;
  let rotOscB = null;
  let rotFilter = null;
  let rotGain = null;

  // 3) Close-up Electronic Frequency Harmonic Bed (220Hz / 330Hz)
  let macroOscA = null;
  let macroOscB = null;
  let macroFilter = null;
  let macroGain = null;

  let enabled = false;
  let sectionVisible = true;
  let initialized = false;

  let lastHoverTs = 0;
  let lastFlowStep = -1;
  let lastNumTick = -1;
  let lastMacroPulseTs = 0;

  const MASTER_MAX = 0.16;

  // Dark minimal electronic scale rooted at A1 (55Hz)
  const BASS_SCALE_HZ = [55.0, 82.41, 110.0, 123.47, 130.81, 164.81, 196.0, 220.0];

  function quantizeBassFreq(normY) {
    const y = Math.max(0, Math.min(1, normY));
    const idx = Math.min(BASS_SCALE_HZ.length - 1, Math.floor(y * BASS_SCALE_HZ.length));
    return BASS_SCALE_HZ[idx];
  }

  function ensureContext() {
    if (initialized && ctx) return true;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;

    ctx = new AudioCtx();

    compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 14;
    compressor.ratio.value = 5;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.10;
    compressor.connect(ctx.destination);

    masterGain = ctx.createGain();
    masterGain.gain.value = 0.0001;
    masterGain.connect(compressor);

    // 1) Base Sub-Bass Drone (55Hz + 110Hz)
    droneFilter = ctx.createBiquadFilter();
    droneFilter.type = "lowpass";
    droneFilter.frequency.value = 190;
    droneFilter.Q.value = 1.1;

    droneGain = ctx.createGain();
    droneGain.gain.value = 0.0001;

    droneOsc = ctx.createOscillator();
    droneOsc.type = "sine";
    droneOsc.frequency.value = 55.0;

    droneSubOsc = ctx.createOscillator();
    droneSubOsc.type = "sine";
    droneSubOsc.frequency.value = 110.0;
    const subHarmGain = ctx.createGain();
    subHarmGain.gain.value = 0.24;

    droneOsc.connect(droneFilter);
    droneSubOsc.connect(subHarmGain);
    subHarmGain.connect(droneFilter);
    droneFilter.connect(droneGain);
    droneGain.connect(masterGain);
    droneOsc.start();
    droneSubOsc.start();

    // 2) Rotation Electronic Bass Resonance (detuned saw + triangle fifth through resonant LPF)
    rotFilter = ctx.createBiquadFilter();
    rotFilter.type = "lowpass";
    rotFilter.frequency.value = 110;
    rotFilter.Q.value = 3.2;

    rotGain = ctx.createGain();
    rotGain.gain.value = 0.0001;

    rotOscA = ctx.createOscillator();
    rotOscA.type = "sawtooth";
    rotOscA.frequency.value = 55.0;

    rotOscB = ctx.createOscillator();
    rotOscB.type = "triangle";
    rotOscB.frequency.value = 82.41; // E2 (perfect fifth)
    const rotMixB = ctx.createGain();
    rotMixB.gain.value = 0.55;

    rotOscA.connect(rotFilter);
    rotOscB.connect(rotMixB);
    rotMixB.connect(rotFilter);
    rotFilter.connect(rotGain);
    rotGain.connect(masterGain);
    rotOscA.start();
    rotOscB.start();

    // 3) Close-up Macro Harmonic Frequency Bed (220Hz A3 + 329.63Hz E4, pure & warm)
    macroFilter = ctx.createBiquadFilter();
    macroFilter.type = "lowpass";
    macroFilter.frequency.value = 520;
    macroFilter.Q.value = 1.4;

    macroGain = ctx.createGain();
    macroGain.gain.value = 0.0001;

    macroOscA = ctx.createOscillator();
    macroOscA.type = "sine";
    macroOscA.frequency.value = 220.0;

    macroOscB = ctx.createOscillator();
    macroOscB.type = "triangle";
    macroOscB.frequency.value = 329.63;
    const macroMixB = ctx.createGain();
    macroMixB.gain.value = 0.30;

    macroOscA.connect(macroFilter);
    macroOscB.connect(macroMixB);
    macroMixB.connect(macroFilter);
    macroFilter.connect(macroGain);
    macroGain.connect(masterGain);
    macroOscA.start();
    macroOscB.start();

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
      masterGain.gain.setTargetAtTime(MASTER_MAX, now, 0.05);
    } else {
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setTargetAtTime(0.0001, now, 0.04);
    }
  }

  function createPanner(panVal) {
    if (typeof ctx.createStereoPanner === "function") {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-0.75, Math.min(0.75, panVal || 0));
      p.connect(masterGain);
      return p;
    }
    return masterGain;
  }

  // Filtered electronic bass/frequency pulse (no harsh high-frequency beeps)
  function emitFreqPulse({
    freq = 110,
    freqEnd = null,
    type = "sine",
    durSec = 0.08,
    amp = 0.22,
    pan = 0,
    cutoffStart = 680,
    cutoffEnd = 140,
    q = 1.6,
  }) {
    if (!isAudible()) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filt = ctx.createBiquadFilter();
    const g = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(36, Math.min(1800, freq)), now);
    if (freqEnd !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(36, Math.min(1800, freqEnd)), now + durSec);
    }

    filt.type = "lowpass";
    filt.Q.value = q;
    filt.frequency.setValueAtTime(cutoffStart, now);
    filt.frequency.exponentialRampToValueAtTime(Math.max(60, cutoffEnd), now + durSec);

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(amp, now + Math.min(0.005, durSec * 0.18));
    g.gain.exponentialRampToValueAtTime(0.0001, now + durSec);

    const dest = createPanner(pan);
    osc.connect(filt);
    filt.connect(g);
    g.connect(dest);

    osc.start(now);
    osc.stop(now + durSec + 0.012);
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

  // Soft muted electronic bass pluck on hover
  function triggerHover(normY = 0.5, pan = 0) {
    if (!isAudible()) return;
    const nowMs = performance.now();
    if (nowMs - lastHoverTs < 55) return;
    lastHoverTs = nowMs;

    const f = quantizeBassFreq(normY);
    emitFreqPulse({
      freq: f,
      type: "triangle",
      durSec: 0.055,
      amp: 0.13,
      pan: pan * 0.6,
      cutoffStart: f * 3.4,
      cutoffEnd: Math.max(90, f * 1.1),
      q: 1.4,
    });
  }

  // Deep 808/modular sub-punch + harmonic bass lock-on on click/touch
  function triggerSelect(normY = 0.5, pan = 0, pointCount = 8000) {
    if (!isAudible()) return;
    const f = quantizeBassFreq(normY);
    const weight = Math.max(0.18, Math.min(0.36, 0.18 + (pointCount / 65000) * 0.18));

    // 1) Crisp sub-bass kick drop (115Hz -> 55Hz)
    emitFreqPulse({
      freq: 115,
      freqEnd: 55,
      type: "sine",
      durSec: 0.11,
      amp: weight,
      pan: pan * 0.35,
      cutoffStart: 280,
      cutoffEnd: 95,
      q: 0.9,
    });

    // 2) Filtered electronic bass harmonic stab
    emitFreqPulse({
      freq: f,
      type: "sawtooth",
      durSec: 0.13,
      amp: 0.14,
      pan: pan * 0.7,
      cutoffStart: Math.min(900, f * 4.2),
      cutoffEnd: Math.max(110, f * 1.15),
      q: 2.2,
    });
  }

  function triggerDeselect() {
    if (!isAudible()) return;
    emitFreqPulse({
      freq: 110,
      freqEnd: 55,
      type: "triangle",
      durSec: 0.09,
      amp: 0.15,
      pan: 0,
      cutoffStart: 320,
      cutoffEnd: 90,
      q: 1.2,
    });
  }

  function triggerSwitch(kind = "default") {
    if (!isAudible()) return;
    const freqMap = {
      audio_on: 110.0,
      typo: 164.81,
      mesh: 110.0,
      eng: 110.0,
      ko: 130.81,
      hanja: 146.83,
      ascii: 164.81,
      num: 220.0,
      color: 196.0,
      invert_on: 220.0,
      invert_off: 110.0,
      flow_on: 164.81,
      flow_off: 82.41,
      reset: 82.41,
      isolate: 196.0,
    };
    const f = freqMap[kind] || 110.0;
    emitFreqPulse({
      freq: f,
      type: "triangle",
      durSec: 0.07,
      amp: 0.16,
      pan: 0,
      cutoffStart: f * 3.8,
      cutoffEnd: f * 1.1,
      q: 1.8,
    });
    if (kind === "audio_on") {
      setTimeout(() => {
        emitFreqPulse({
          freq: 164.81,
          type: "sine",
          durSec: 0.14,
          amp: 0.15,
          pan: 0,
          cutoffStart: 520,
          cutoffEnd: 160,
          q: 1.2,
        });
      }, 65);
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

    // 1) Base Sub-Bass Drone (55Hz dark / 82.41Hz light invert)
    const closeFactor = Math.max(0, Math.min(1, (0.78 - dist) / 0.65));
    const rootFreq = invert ? 82.41 : 55.0;
    const velNorm = Math.max(0, Math.min(1, (angularVel - 0.02) / 2.6));

    droneOsc.frequency.setTargetAtTime(rootFreq, now, 0.08);
    droneSubOsc.frequency.setTargetAtTime(rootFreq * 2.0, now, 0.08);
    droneFilter.frequency.setTargetAtTime(
      (invert ? 260 : 185) + velNorm * 140 + closeFactor * 80,
      now,
      0.08
    );
    const targetDroneGain = (0.32 - closeFactor * 0.06) * (isolated ? 0.78 : 1.0);
    droneGain.gain.setTargetAtTime(Math.max(0.0001, targetDroneGain), now, 0.09);

    // 2) Rotation Harmonic Bass Filter Sweep (smooth modular synth feel, zero noise)
    rotOscA.frequency.setTargetAtTime(rootFreq, now, 0.06);
    rotOscB.frequency.setTargetAtTime(rootFreq * 1.5 + velNorm * 0.6, now, 0.06);
    rotFilter.frequency.setTargetAtTime(110 + velNorm * 530, now, 0.055);
    rotGain.gain.setTargetAtTime(velNorm > 0.01 ? velNorm * 0.15 : 0.0001, now, 0.065);

    // 3) Close-up Macro Electronic Frequency Bed (pure 220Hz/330Hz warm harmonics)
    macroOscA.frequency.setTargetAtTime(rootFreq * 4.0, now, 0.07);
    macroOscB.frequency.setTargetAtTime(rootFreq * 6.0, now, 0.07);
    macroFilter.frequency.setTargetAtTime(320 + closeFactor * 480, now, 0.06);
    const targetMacroGain = closeFactor > 0.04 ? closeFactor * closeFactor * 0.11 : 0.0001;
    macroGain.gain.setTargetAtTime(targetMacroGain, now, 0.07);

    // Subtle deep sub-pulse when inspecting glyphs very closely
    if (closeFactor > 0.45) {
      const intervalMs = introActive ? 150 : Math.max(120, 260 - closeFactor * 120);
      if (nowMs - lastMacroPulseTs >= intervalMs) {
        lastMacroPulseTs = nowMs;
        emitFreqPulse({
          freq: rootFreq * 4.0,
          type: "sine",
          durSec: 0.035,
          amp: 0.055 * closeFactor,
          pan: (Math.random() - 0.5) * 0.35,
          cutoffStart: 620,
          cutoffEnd: 180,
          q: 1.2,
        });
      }
    }

    // 4) FLOW 128 BPM minimal electronic bass pulse (117.1875ms per 16th note)
    if (flow) {
      const step = Math.floor(nowMs / 117.1875);
      if (step !== lastFlowStep) {
        lastFlowStep = step;
        const downbeat = step % 4 === 0;
        const offbeat = step % 4 === 2;
        if (downbeat) {
          emitFreqPulse({
            freq: rootFreq * 2.0,
            freqEnd: rootFreq,
            type: "sine",
            durSec: 0.065,
            amp: 0.14,
            pan: 0,
            cutoffStart: 320,
            cutoffEnd: 95,
            q: 1.1,
          });
        } else if (offbeat) {
          emitFreqPulse({
            freq: rootFreq * 3.0,
            type: "triangle",
            durSec: 0.032,
            amp: 0.065,
            pan: step % 8 === 2 ? -0.25 : 0.25,
            cutoffStart: 480,
            cutoffEnd: 150,
            q: 1.5,
          });
        }
      }
    } else {
      lastFlowStep = -1;
    }

    // 5) NUM mode rhythmic electronic frequency step
    if (scriptMode === "num" && numTick !== lastNumTick) {
      lastNumTick = numTick;
      const hi = numTick % 4 === 0;
      emitFreqPulse({
        freq: hi ? rootFreq * 4.0 : rootFreq * 2.0,
        type: "triangle",
        durSec: 0.04,
        amp: hi ? 0.09 : 0.06,
        pan: hi ? 0.2 : -0.2,
        cutoffStart: 540,
        cutoffEnd: 140,
        q: 1.6,
      });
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
