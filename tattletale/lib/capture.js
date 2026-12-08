/* TattleTale NYC: which camera frames are worth reading, and what the camera is asked for.
   Pure functions only (no DOM, no camera). A classic script: sets window.TTCapture in the browser,
   module.exports under Node, so tools/tests and tools/bench use the same rules as the phone.

   What the benchmark showed (tools/bench, 45 photos, 2026-12-08), and why these rules exist:
   - The plate reader shrugs off sensor noise (38 right under heavy noise, 40 with none) but not smear: a smear of 3%
     of the plate's width costs little (37), 5% more than halves the reads (16), 10% leaves almost none (2). So a
     frame is chosen for sharpness first, and a short exposure with more noise beats a long one.
   - In the dark it is noise against a faint plate that fails. Four frames lined up and averaged took the night
     stand-in from 8 to 23 exactly-right reads of 45 on a tap, and from 10 to 25 for the live view. So a dim camera
     sends short bursts, not single frames. */
(function (root) {
  'use strict';

  // ---------- how sharp and how bright a patch of a frame is ----------
  // rgba: w * h * 4 bytes. Sharpness is the spread of a Laplacian: motion smear and a missed focus both pull it down.
  function patchStats(rgba, w, h) {
    const n = w * h, lum = new Float32Array(n); let total = 0;
    for (let i = 0; i < n; i++) total += lum[i] = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
    let sum = 0, sq = 0, m = 0;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x, v = 4 * lum[i] - lum[i - 1] - lum[i + 1] - lum[i - w] - lum[i + w]; sum += v; sq += v * v; m++; }
    return { sharp: m ? sq / m - (sum / m) ** 2 : 0, lum: n ? total / n : 0 };
  }
  const DARK = 45;  // mean brightness (0 to 255) under which the rider is told to use Light
  const DIM = 70;   // under this, frames are noisy enough that a short burst, averaged, reads better than one frame
  const isDark = lum => lum < DARK, isDim = lum => lum < DIM;

  // ---------- the live view: is this frame worth reading? ----------
  // A frame much less sharp than the best seen lately is smeared: wait for a steadier one, but never more than
  // SKIP_MAX in a row, or a scene that has simply changed would never be read.
  const SKIP_BELOW = 0.4, SKIP_MAX = 4;
  const skipFrame = (sharp, recentBest, skippedInARow) => sharp < recentBest * SKIP_BELOW && skippedInARow < SKIP_MAX;
  // skips: the last ten looks, true where the frame was skipped as smeared. Six or more: the phone is not being held
  // still enough for the live view, and the rider is told so.
  const shaky = skips => skips.length >= 10 && skips.slice(-10).filter(Boolean).length >= 6;

  // ---------- a tap: a short burst, the sharpest frame kept ----------
  // min frames always; stop early once a frame is as sharp as the scene has lately been; at max, stop unless each of
  // the last two frames was sharper than the one before (the lens is still finding focus), and never past hunt.
  const BURST = { min: 3, max: 6, hunt: 9, gapMs: 50 };
  function burstDone(sharps, recentBest) {
    const n = sharps.length;
    if (n < BURST.min) return false;
    if (n >= BURST.hunt) return true;
    if (recentBest > 0 && Math.max(...sharps) >= 0.9 * recentBest) return true;
    if (n < BURST.max) return false;
    return !(sharps[n - 1] > sharps[n - 2] * 1.05 && sharps[n - 2] > sharps[n - 3] * 1.05);
  }
  const sharpestIndex = sharps => sharps.reduce((best, s, i) => (s > sharps[best] ? i : best), 0);

  // ---------- the dark: how many frames are averaged ----------
  const STACK = { live: 4, tap: 6 };

  // ---------- Light ----------
  // -> { prompt, auto }. prompt: the chip and the Light button ask for it. auto: switch it on now (only when the rider
  // chose "Light comes on by itself" in About, the frame has been dark for a few looks, and no plate is being read).
  function lightAdvice(s) {
    const need = !!(s.dark && s.canTorch && !s.torch);
    return { prompt: need, auto: need && !!s.autoLight && !s.hasPlate && (s.darkLooks || 0) >= 3 && !s.userTurnedOff };
  }

  // ---------- what the camera says about its exposure ----------
  // MediaTrackSettings.exposureTime is in units of 100 microseconds.
  const exposureSeconds = st => (st && st.exposureTime > 0 ? st.exposureTime / 10000 : null);
  function exposureText(st) {
    const s = exposureSeconds(st); if (!s) return '';
    return (s >= 0.3 ? `${s.toFixed(1)} s` : `1/${Math.round(1 / s)} s`) + (st.iso ? `, ISO ${Math.round(st.iso)}` : '');
  }
  // How fast the phone may turn before a plate smears too far to read: the smear must stay under about 3% of the
  // plate's width (9 mm on a 305 mm US plate). -> degrees per second
  const SMEAR_SHARE = 0.03, PLATE_MM = 305;
  function steadyLimit(distanceM, exposureS) {
    if (!(distanceM > 0) || !(exposureS > 0)) return null;
    return Math.atan(SMEAR_SHARE * PLATE_MM / 1000 / distanceM) * 180 / Math.PI / exposureS;
  }

  // ---------- a short exposure, where the camera lets a page set one ----------
  // caps: MediaTrackCapabilities. -> null when the camera does not offer it; else the exposure times to try,
  // shortest first (1/500, 1/250, 1/120, 1/60 s, kept inside what the camera allows), and its highest ISO.
  function shutterPlan(caps) {
    const t = caps && caps.exposureTime, modes = caps && caps.exposureMode;
    if (!t || !(t.max > t.min) || !Array.isArray(modes) || !modes.includes('manual')) return null;
    // kept inside the camera's range and on its own steps: Chrome refuses a setting the camera did not list
    const fit = v => { const c = Math.max(t.min, Math.min(t.max, v)); return t.step > 0 ? Math.min(t.max, t.min + Math.round((c - t.min) / t.step) * t.step) : c; };
    const steps = [...new Set([20, 40, 83, 167].map(fit))].sort((a, b) => a - b);
    return { steps, iso: caps.iso && caps.iso.max > caps.iso.min ? caps.iso.max : null, auto: modes.includes('continuous') ? 'continuous' : null };
  }
  // The loop that keeps a short exposure usable: at step i with frames of brightness lum, which step next?
  // The same step while the frame is bright enough to read, a longer one when it is nearly black, -1 to give up.
  const SHUTTER_MIN_LUM = 12;
  const shutterNext = (plan, i, lum) => (lum >= SHUTTER_MIN_LUM ? i : i + 1 < plan.steps.length ? i + 1 : -1);

  // ---------- two reads of the same scene (a still photo, and a stack of video frames): which to keep ----------
  // The sure one, else the one both readers agreed on, else the one read more firmly.
  function betterRead(a, b) {
    const has = r => !!(r && r.plate);
    if (!has(a)) return has(b) ? b : a; if (!has(b)) return a;
    const rank = r => (r.sure ? 4 : 0) + (r.agree ? 2 : 0) + (r.pmin || 0);
    return rank(b) > rank(a) ? b : a;
  }

  const api = { patchStats, DARK, DIM, isDark, isDim, SKIP_BELOW, SKIP_MAX, skipFrame, shaky, BURST, burstDone, sharpestIndex, STACK, lightAdvice,
    exposureSeconds, exposureText, SMEAR_SHARE, steadyLimit, shutterPlan, shutterNext, SHUTTER_MIN_LUM, betterRead };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TTCapture = api;
})(typeof self !== 'undefined' ? self : this);
