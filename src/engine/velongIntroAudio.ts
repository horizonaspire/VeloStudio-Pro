/**
 * Procedural Web Audio synthesizer for the 7-Second Velong Community Hit Intro:
 * - Act 1 (0s -> dropSec): Authentic 72T high-engagement carbon freewheel hub ("angry bees")
 *   spinning up + sub-bass tension drone + aero wind riser + rapid stadium snare build + derailleur clack
 * - Drop Impact (dropSec): Massive layered 808 sub boom + crash splash + D-minor anthem brass/saw slam
 * - Act 2 (dropSec -> rosterSec): 128 BPM stadium kick/snare/hats + gritty D-minor bass riff +
 *   energetic octave lead motif + sidechain-pumped 72T coasting hub buzz
 * - Act 3 (rosterSec -> durationSec): Peloton Roster Roll-Call anthem lift + final hit into live ride
 *
 * Routes cleanly into any AudioContext + DestinationNode so it works identically
 * during live studio preview AND muxes frame-accurately into exported HD/4K video.
 */

export type VelongIntroSoundMode = 'freewheel-drop' | 'freewheel-pure' | 'off';

export interface VelongIntroAudioHandle {
  stop: () => void;
}

/**
 * Shared timing milestones used by both hudRenderer.ts (visuals) and velongIntroAudio.ts (audio)
 * so every flash, shockwave, snare hit, and roster reveal lands on the exact same millisecond.
 */
export function getVelongIntroMilestones(durationSec: number): {
  dropP: number;
  rosterP: number;
  dropSec: number;
  rosterSec: number;
} {
  const safeDur = Math.max(2, durationSec || 7);
  const dropP = safeDur >= 6 ? 0.32 : 0.36; // 2.24s on a 7s hit intro
  const rosterP = safeDur >= 5.5 ? 0.58 : 0.56; // 4.06s on a 7s hit intro
  return {
    dropP,
    rosterP,
    dropSec: safeDur * dropP,
    rosterSec: safeDur * rosterP,
  };
}

const pawlBufferCache = new WeakMap<AudioContext, AudioBuffer>();
const noiseBufferCache = new WeakMap<AudioContext, AudioBuffer>();

function getPawlClickBuffer(ctx: AudioContext): AudioBuffer {
  const cached = pawlBufferCache.get(ctx);
  if (cached) return cached;

  const sr = ctx.sampleRate;
  const len = Math.max(128, Math.floor(sr * 0.011)); // 11ms crisp metallic pawl impulse
  const buf = ctx.createBuffer(1, len, sr);
  const data = buf.getChannelData(0);

  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const clickEnv = Math.exp(-t * 1450);
    const ringEnv = Math.exp(-t * 420);
    const rimEnv = Math.exp(-t * 280);

    const noise = (Math.random() * 2 - 1) * clickEnv * 0.72;
    const metal1 = Math.sin(2 * Math.PI * 2440 * t) * ringEnv * 0.56;
    const metal2 = Math.sin(2 * Math.PI * 4920 * t) * Math.exp(-t * 680) * 0.35;
    const carbonRim = Math.sin(2 * Math.PI * 740 * t) * rimEnv * 0.25;

    data[i] = Math.max(-1, Math.min(1, (noise + metal1 + metal2 + carbonRim) * 0.88));
  }

  pawlBufferCache.set(ctx, buf);
  return buf;
}

function getWhiteNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const cached = noiseBufferCache.get(ctx);
  if (cached) return cached;

  const sr = ctx.sampleRate;
  const len = Math.floor(sr * 2.0);
  const buf = ctx.createBuffer(1, len, sr);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBufferCache.set(ctx, buf);
  return buf;
}

/**
 * Schedules the full 7s Velong Community Hit Intro audio starting at `offsetSec`.
 */
export function startVelongIntroAudio(
  ctx: AudioContext,
  destination: AudioNode,
  durationSec: number,
  mode: VelongIntroSoundMode = 'freewheel-drop',
  offsetSec = 0,
  volume = 0.85
): VelongIntroAudioHandle {
  if (mode === 'off' || durationSec <= 0.1 || offsetSec >= durationSec - 0.05) {
    return { stop: () => {} };
  }

  const now = ctx.currentTime + 0.015;
  const remaining = Math.max(0.1, durationSec - Math.max(0, offsetSec));
  const { dropSec: dropLocalSec, rosterSec: rosterLocalSec } =
    getVelongIntroMilestones(durationSec);

  const bus = ctx.createGain();
  const safeVol = Math.max(0.05, Math.min(1.2, volume));
  bus.gain.setValueAtTime(0.0001, now);
  bus.gain.linearRampToValueAtTime(safeVol, now + 0.045);

  // Smooth fade-out right at end of intro into ride footage
  const fadeOutStart = Math.max(now + 0.06, now + remaining - 0.42);
  bus.gain.setValueAtTime(safeVol, fadeOutStart);
  bus.gain.exponentialRampToValueAtTime(0.0001, now + remaining + 0.04);
  bus.connect(destination);

  const activeSources: AudioScheduledSourceNode[] = [];
  const pawlBuf = getPawlClickBuffer(ctx);
  const noiseBuf = getWhiteNoiseBuffer(ctx);

  const toCtxTime = (localSec: number) => now + (localSec - offsetSec);

  // =========================================================================
  // 1. HIGH-ENGAGEMENT 72T CARBON FREEWHEEL HUB BUZZ ("ANGRY BEES")
  // =========================================================================
  const hubBus = ctx.createGain();
  const hubFilter = ctx.createBiquadFilter();
  hubFilter.type = 'bandpass';
  hubFilter.frequency.setValueAtTime(2900, now);
  hubFilter.Q.setValueAtTime(0.85, now);
  hubBus.connect(hubFilter);
  hubFilter.connect(bus);

  const hubDry = ctx.createGain();
  hubDry.gain.value = 0.44;
  hubBus.connect(hubDry);
  hubDry.connect(bus);

  let tLocal = 0.02;
  let clickIdx = 0;
  const beatDur = 60 / 128; // 128 BPM (0.46875s)

  while (tLocal < durationSec - 0.08) {
    let clicksPerSec: number;
    let clickGain: number;
    let pitchRate: number;

    if (tLocal < dropLocalSec - 0.14) {
      // Aggressive 72T freewheel spin-up from 30 Hz -> 108 Hz
      const ramp = Math.max(0, Math.min(1, tLocal / Math.max(0.25, dropLocalSec - 0.14)));
      clicksPerSec = 30 + Math.pow(ramp, 1.38) * 78;
      clickGain = 0.26 + ramp * 0.30;
      pitchRate = 0.84 + ramp * 0.40;
    } else if (tLocal < dropLocalSec) {
      // Micro-silence right before impact drop (chain locks onto sprint cog!)
      tLocal += 0.032;
      continue;
    } else if (mode === 'freewheel-drop') {
      // Post-drop blazing coasting buzz sidechain-pumped to the 128 BPM kick
      const sinceDrop = tLocal - dropLocalSec;
      const beatPhase = (sinceDrop % beatDur) / beatDur;
      const sidechain = Math.min(1, 0.22 + Math.pow(beatPhase, 0.62) * 0.88);
      const inRosterAct = tLocal >= rosterLocalSec;
      const decel = Math.max(
        0,
        Math.min(1, sinceDrop / Math.max(0.6, durationSec - dropLocalSec))
      );
      clicksPerSec = (inRosterAct ? 92 : 98) - decel * 22;
      clickGain = (inRosterAct ? 0.17 : 0.21) * sidechain;
      pitchRate = 1.18 - decel * 0.14;
    } else {
      // Pure freewheel mode: screaming 72T spin-up, sustained high-speed coast, then spin-down
      const sinceDrop = tLocal - dropLocalSec;
      const decel = Math.max(
        0,
        Math.min(1, sinceDrop / Math.max(0.6, durationSec - dropLocalSec))
      );
      clicksPerSec = 104 - decel * 48;
      clickGain = 0.48 * (1 - decel * 0.34);
      pitchRate = 1.22 - decel * 0.28;
    }

    if (tLocal >= offsetSec - 0.005) {
      const fireTime = Math.max(now, toCtxTime(tLocal));
      const src = ctx.createBufferSource();
      src.buffer = pawlBuf;
      const microVar = (((clickIdx * 17) % 7) - 3) * 0.012;
      src.playbackRate.setValueAtTime(Math.max(0.65, pitchRate + microVar), fireTime);

      const g = ctx.createGain();
      g.gain.setValueAtTime(clickGain, fireTime);
      src.connect(g);
      g.connect(hubBus);
      src.start(fireTime);
      activeSources.push(src);
    }

    tLocal += 1 / Math.max(20, clicksPerSec);
    clickIdx++;
  }

  // =========================================================================
  // 2. MECHANICAL DERAILLEUR SHIFT CLACK + AERO WIND-TUNNEL RISER
  // =========================================================================
  const shiftLocal = Math.max(0.15, dropLocalSec - 0.115);
  if (shiftLocal >= offsetSec) {
    const st = toCtxTime(shiftLocal);
    [0, 0.038].forEach((dt, idx) => {
      const clack = ctx.createBufferSource();
      clack.buffer = pawlBuf;
      clack.playbackRate.setValueAtTime(idx === 0 ? 0.50 : 0.76, st + dt);
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(idx === 0 ? 0.78 : 0.58, st + dt);
      clack.connect(cg);
      cg.connect(bus);
      clack.start(st + dt);
      activeSources.push(clack);
    });
  }

  if (dropLocalSec > offsetSec + 0.1) {
    const riserStart = Math.max(now, toCtxTime(0));
    const riserEnd = toCtxTime(dropLocalSec);
    const riserSrc = ctx.createBufferSource();
    riserSrc.buffer = noiseBuf;
    riserSrc.loop = true;

    const riserFilter = ctx.createBiquadFilter();
    riserFilter.type = 'bandpass';
    riserFilter.Q.setValueAtTime(2.8, riserStart);
    riserFilter.frequency.setValueAtTime(280, riserStart);
    riserFilter.frequency.exponentialRampToValueAtTime(3400, riserEnd);

    const riserGain = ctx.createGain();
    riserGain.gain.setValueAtTime(0.001, riserStart);
    riserGain.gain.exponentialRampToValueAtTime(
      mode === 'freewheel-drop' ? 0.28 : 0.14,
      Math.max(riserStart + 0.05, riserEnd - 0.03)
    );
    riserGain.gain.exponentialRampToValueAtTime(0.0001, riserEnd + 0.07);

    riserSrc.connect(riserFilter);
    riserFilter.connect(riserGain);
    riserGain.connect(bus);
    riserSrc.start(riserStart);
    riserSrc.stop(riserEnd + 0.09);
    activeSources.push(riserSrc);
  }

  // Helper for stadium crash/impact splash
  const triggerImpactSplash = (localSec: number, gainPeak: number, decaySec: number) => {
    if (localSec < offsetSec - 0.02 || localSec >= durationSec - 0.05) return;
    const t = Math.max(now, toCtxTime(localSec));

    // Sub-808 movie-trailer boom
    const boomOsc = ctx.createOscillator();
    boomOsc.type = 'sine';
    boomOsc.frequency.setValueAtTime(175, t);
    boomOsc.frequency.exponentialRampToValueAtTime(34, t + decaySec * 0.72);
    const boomG = ctx.createGain();
    boomG.gain.setValueAtTime(gainPeak, t);
    boomG.gain.exponentialRampToValueAtTime(0.0001, t + decaySec);
    boomOsc.connect(boomG);
    boomG.connect(bus);
    boomOsc.start(t);
    boomOsc.stop(t + decaySec + 0.02);
    activeSources.push(boomOsc);

    // Bright stadium crash noise splash
    const crSrc = ctx.createBufferSource();
    crSrc.buffer = noiseBuf;
    const crHP = ctx.createBiquadFilter();
    crHP.type = 'highpass';
    crHP.frequency.setValueAtTime(3200, t);
    const crG = ctx.createGain();
    crG.gain.setValueAtTime(gainPeak * 0.42, t);
    crG.gain.exponentialRampToValueAtTime(0.0001, t + decaySec * 1.1);
    crSrc.connect(crHP);
    crHP.connect(crG);
    crG.connect(bus);
    crSrc.start(t);
    crSrc.stop(t + decaySec * 1.15);
    activeSources.push(crSrc);
  };

  // =========================================================================
  // 3. HIT INTRO ANTHEM DROP BEAT (PRE-DROP BUILD + 128 BPM ANTHEM + ROLL-CALL LIFT)
  // =========================================================================
  if (mode === 'freewheel-drop') {
    // Deep pre-drop sub tension drone + escalating pitch sweep
    if (dropLocalSec > offsetSec + 0.05) {
      const subStart = Math.max(now, toCtxTime(0));
      const subEnd = toCtxTime(dropLocalSec);
      const subOsc = ctx.createOscillator();
      subOsc.type = 'sawtooth';
      subOsc.frequency.setValueAtTime(55, subStart);
      subOsc.frequency.exponentialRampToValueAtTime(73.42, subEnd); // A1 -> D2

      const subLP = ctx.createBiquadFilter();
      subLP.type = 'lowpass';
      subLP.frequency.setValueAtTime(120, subStart);
      subLP.frequency.exponentialRampToValueAtTime(560, subEnd);

      const subG = ctx.createGain();
      subG.gain.setValueAtTime(0.001, subStart);
      subG.gain.linearRampToValueAtTime(0.22, Math.max(subStart + 0.05, subEnd - 0.09));
      subG.gain.exponentialRampToValueAtTime(0.0001, subEnd);

      subOsc.connect(subLP);
      subLP.connect(subG);
      subG.connect(bus);
      subOsc.start(subStart);
      subOsc.stop(subEnd + 0.02);
      activeSources.push(subOsc);
    }

    // Accelerating Pre-Drop Snare Roll (final 0.72s leading into the drop!)
    const snareRollOffsets = [-0.72, -0.54, -0.39, -0.27, -0.18, -0.11];
    snareRollOffsets.forEach((rel, idx) => {
      const hitSec = dropLocalSec + rel;
      if (hitSec <= 0.05 || hitSec < offsetSec - 0.01) return;
      const t = Math.max(now, toCtxTime(hitSec));
      const snSrc = ctx.createBufferSource();
      snSrc.buffer = noiseBuf;
      const snBP = ctx.createBiquadFilter();
      snBP.type = 'bandpass';
      snBP.frequency.setValueAtTime(1600 + idx * 240, t);
      snBP.Q.setValueAtTime(1.1, t);
      const snG = ctx.createGain();
      snG.gain.setValueAtTime(0.11 + idx * 0.045, t);
      snG.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
      snSrc.connect(snBP);
      snBP.connect(snG);
      snG.connect(bus);
      snSrc.start(t);
      snSrc.stop(t + 0.1);
      activeSources.push(snSrc);
    });

    // ACT 2 IMPACT DROP (MASSIVE HIT!) + ACT 3 ROSTER REVEAL IMPACT!
    triggerImpactSplash(dropLocalSec, 0.72, 0.85);
    triggerImpactSplash(rosterLocalSec, 0.56, 0.65);

    // D-Minor Anthem Synth Bass Riff + Octave Lead Motif (8th-note steps across full 7s+)
    const bassRiffAct2 = [73.42, 73.42, 87.31, 73.42, 98.0, 87.31, 110.0, 98.0]; // D2 F2 G2 A2
    const bassRiffAct3 = [87.31, 87.31, 98.0, 98.0, 110.0, 110.0, 130.81, 110.0]; // F2 G2 A2 C3 lift!
    const leadMotifHz = [587.33, 0, 698.46, 0, 659.25, 587.33, 523.25, 587.33]; // D5 F5 E5 D5 C5 D5
    const eighthDur = beatDur / 2;

    for (let step = 0; step < 64; step++) {
      const stepLocal = dropLocalSec + step * eighthDur;
      if (stepLocal >= durationSec - 0.12) break;
      if (stepLocal < offsetSec - 0.01) continue;

      const t = Math.max(now, toCtxTime(stepLocal));
      const inRosterAct = stepLocal >= rosterLocalSec - 0.02;

      // Punchy 808 Stadium Kick on every beat (even steps)
      if (step % 2 === 0) {
        const kickOsc = ctx.createOscillator();
        kickOsc.type = 'sine';
        kickOsc.frequency.setValueAtTime(step === 0 ? 195 : 152, t);
        kickOsc.frequency.exponentialRampToValueAtTime(40, t + 0.13);

        const kickG = ctx.createGain();
        kickG.gain.setValueAtTime(step === 0 ? 0.82 : 0.65, t);
        kickG.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);

        kickOsc.connect(kickG);
        kickG.connect(bus);
        kickOsc.start(t);
        kickOsc.stop(t + 0.3);
        activeSources.push(kickOsc);
      }

      // Crisp Stadium Snare Clap on beats 2 & 4 (steps 2, 6, 10, 14...)
      if (step % 4 === 2) {
        const snSrc = ctx.createBufferSource();
        snSrc.buffer = noiseBuf;
        const snFilter = ctx.createBiquadFilter();
        snFilter.type = 'highpass';
        snFilter.frequency.setValueAtTime(1150, t);
        const snG = ctx.createGain();
        snG.gain.setValueAtTime(0.32, t);
        snG.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
        snSrc.connect(snFilter);
        snFilter.connect(snG);
        snG.connect(bus);
        snSrc.start(t);
        snSrc.stop(t + 0.16);
        activeSources.push(snSrc);

        // Snare body thump
        const snBody = ctx.createOscillator();
        snBody.type = 'triangle';
        snBody.frequency.setValueAtTime(210, t);
        snBody.frequency.exponentialRampToValueAtTime(125, t + 0.07);
        const sbG = ctx.createGain();
        sbG.gain.setValueAtTime(0.2, t);
        sbG.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
        snBody.connect(sbG);
        sbG.connect(bus);
        snBody.start(t);
        snBody.stop(t + 0.09);
        activeSources.push(snBody);
      }

      // Crisp Offbeat Hi-Hat Tick (plus 16th-note sparkle in Act 3)
      if (step % 2 === 1) {
        const hhSrc = ctx.createBufferSource();
        hhSrc.buffer = noiseBuf;
        const hhHP = ctx.createBiquadFilter();
        hhHP.type = 'highpass';
        hhHP.frequency.setValueAtTime(7600, t);
        const hhG = ctx.createGain();
        hhG.gain.setValueAtTime(inRosterAct ? 0.14 : 0.11, t);
        hhG.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
        hhSrc.connect(hhHP);
        hhHP.connect(hhG);
        hhG.connect(bus);
        hhSrc.start(t);
        hhSrc.stop(t + 0.06);
        activeSources.push(hhSrc);
      }

      // Driving Gritty Synth Bass Note
      const riff = inRosterAct ? bassRiffAct3 : bassRiffAct2;
      const freq = riff[step % riff.length];
      const bassOsc = ctx.createOscillator();
      bassOsc.type = 'sawtooth';
      bassOsc.frequency.setValueAtTime(freq, t);

      const bassFilter = ctx.createBiquadFilter();
      bassFilter.type = 'lowpass';
      bassFilter.Q.setValueAtTime(3.4, t);
      bassFilter.frequency.setValueAtTime(step === 0 ? 1850 : inRosterAct ? 1280 : 1020, t);
      bassFilter.frequency.exponentialRampToValueAtTime(210, t + eighthDur * 0.9);

      const bassG = ctx.createGain();
      bassG.gain.setValueAtTime(0.001, t);
      bassG.gain.linearRampToValueAtTime(0.26, t + 0.012);
      bassG.gain.exponentialRampToValueAtTime(0.0001, t + eighthDur * 0.95);

      bassOsc.connect(bassFilter);
      bassFilter.connect(bassG);
      bassG.connect(bus);
      bassOsc.start(t);
      bassOsc.stop(t + eighthDur);
      activeSources.push(bassOsc);

      // Energetic Anthem Lead Synth Pluck Motif
      const leadHz = leadMotifHz[step % leadMotifHz.length];
      if (leadHz > 0) {
        const leadOsc = ctx.createOscillator();
        leadOsc.type = 'sawtooth';
        leadOsc.frequency.setValueAtTime(inRosterAct ? leadHz * 1.12246 : leadHz, t); // Step up energy on Roster Act
        const leadLP = ctx.createBiquadFilter();
        leadLP.type = 'lowpass';
        leadLP.frequency.setValueAtTime(3400, t);
        leadLP.frequency.exponentialRampToValueAtTime(680, t + eighthDur * 0.85);
        const leadG = ctx.createGain();
        leadG.gain.setValueAtTime(0.001, t);
        leadG.gain.linearRampToValueAtTime(0.095, t + 0.01);
        leadG.gain.exponentialRampToValueAtTime(0.0001, t + eighthDur * 0.9);
        leadOsc.connect(leadLP);
        leadLP.connect(leadG);
        leadG.connect(bus);
        leadOsc.start(t);
        leadOsc.stop(t + eighthDur);
        activeSources.push(leadOsc);
      }
    }

    // Wide Cinematic Anthem Power-Chord Swell (Act 2 D-minor -> Act 3 F-major/G-sus lift)
    const scheduleChordPad = (startLocal: number, endLocal: number, freqs: number[]) => {
      if (endLocal <= startLocal + 0.15 || offsetSec >= endLocal - 0.08) return;
      const padStart = Math.max(now, toCtxTime(startLocal));
      const padEnd = toCtxTime(endLocal);

      const padFilter = ctx.createBiquadFilter();
      padFilter.type = 'lowpass';
      padFilter.frequency.setValueAtTime(2700, padStart);
      padFilter.frequency.exponentialRampToValueAtTime(640, Math.max(padStart + 0.1, padEnd));

      const padG = ctx.createGain();
      padG.gain.setValueAtTime(0.001, padStart);
      padG.gain.linearRampToValueAtTime(0.11, padStart + 0.05);
      padG.gain.exponentialRampToValueAtTime(0.0001, Math.max(padStart + 0.12, padEnd));

      padFilter.connect(padG);
      padG.connect(bus);

      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        osc.type = idx === 1 ? 'triangle' : 'sawtooth';
        osc.frequency.setValueAtTime(f, padStart);
        osc.detune.setValueAtTime((idx - 1) * 8, padStart);
        osc.connect(padFilter);
        osc.start(padStart);
        osc.stop(Math.max(padStart + 0.15, padEnd + 0.02));
        activeSources.push(osc);
      });
    };

    scheduleChordPad(dropLocalSec, rosterLocalSec, [146.83, 220.0, 293.66, 349.23]); // Dm7
    scheduleChordPad(rosterLocalSec, durationSec, [174.61, 220.0, 261.63, 349.23]); // Fmaj lift!
  }

  let stopped = false;
  return {
    stop: () => {
      if (stopped) return;
      stopped = true;
      try {
        const t = ctx.currentTime;
        bus.gain.cancelScheduledValues(t);
        bus.gain.setValueAtTime(Math.max(0.0001, bus.gain.value), t);
        bus.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
        activeSources.forEach((s) => {
          try {
            s.stop(t + 0.05);
          } catch {
            // already stopped
          }
        });
        setTimeout(() => {
          try {
            bus.disconnect();
          } catch {
            // ignore
          }
        }, 80);
      } catch {
        // ignore
      }
    },
  };
}
