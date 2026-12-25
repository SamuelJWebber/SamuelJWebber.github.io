// For the browser suites: a page whose clock runs slower than the wall's, and a GPS that sends a fix every second as a
// phone does. The app has rules in seconds (a tap waits 1.8 s, a plate read is good for 3 s, a GPS fix for 15 s). On a
// busy machine a page can stand still for that long, and a test then sees the app stop, rightly, for a reason that is
// not the one it asks about. With the page's clock at an eighth, the machine looks eight times faster to the app: every
// rule keeps its own number, every step checks the same thing, and only the waiting takes longer. rate 1 is real time.

export const LONG = 240000; // how long a step waits on the wall clock before it gives up: a limit for a hang, never a check

// ctx.addInitScript(slowClock, rate): Date, performance.now, setTimeout, setInterval and the time a tap counts for the browser
export function slowClock(rate) {
  if (!(rate > 1) || window.__rate) return; window.__rate = rate;
  const RealDate = Date, now = performance.now.bind(performance), later = window.setTimeout.bind(window), every = window.setInterval.bind(window);
  const p0 = now(), d0 = RealDate.now(), mono = () => p0 + (now() - p0) / rate, wall = () => Math.round(d0 + (now() - p0) / rate);
  performance.now = mono;
  window.Date = new Proxy(RealDate, { construct: (T, a, N) => Reflect.construct(T, a.length ? a : [wall()], N === window.Date ? T : N), apply: () => new RealDate(wall()).toString(), get: (T, k) => (k === 'now' ? wall : Reflect.get(T, k)) });
  window.setTimeout = (f, ms = 0, ...a) => later(f, ms * rate, ...a); window.setInterval = (f, ms = 0, ...a) => every(f, ms * rate, ...a);
  // the browser counts a tap as the rider's for 5 s: on this clock too
  let last = null; for (const t of ['pointerup', 'click', 'keydown']) addEventListener(t, e => { if (e.isTrusted) last = mono(); }, true);
  Object.defineProperty(Navigator.prototype, 'userActivation', { configurable: true, get: () => ({ isActive: last != null && mono() - last < 5000, hasBeenActive: last != null }) });
}

// ctx.addInitScript(phoneGps, { latitude, longitude, accuracy }): window.__gps.set(point) moves the phone, .hold(true) stops the fixes
export function phoneGps(first) {
  let at = first, held = false, n = 0; const watching = new Map();
  const fix = () => ({ coords: { altitude: null, altitudeAccuracy: null, heading: null, speed: null, ...at }, timestamp: Date.now() });
  const give = () => { if (!held) for (const ok of [...watching.values()]) ok(fix()); };
  window.__gps = { set(p) { at = p; give(); }, hold(on) { held = on; if (!on) give(); } };
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: {
    watchPosition(ok) { watching.set(++n, ok); setTimeout(give); return n; }, clearWatch(id) { watching.delete(id); },
    getCurrentPosition(ok, no) { if (held) no?.({ code: 3, message: 'no fix' }); else setTimeout(() => ok(fix())); } } });
  setInterval(give, 1000);
}

// wait on the page's own clock: "nothing more came in 1.5 s" means 1.5 s of the app's time
export const pageTime = (page, ms) => page.evaluate(ms => new Promise(ok => { setTimeout(ok, ms); }), ms);
