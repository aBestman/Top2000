// Your friends in Wrapped, at the pages about your best match and the one you share the least with: their names on a wheel, like the one on the
// first page. It stands still, picks up speed, rolls out, goes just too far and springs back to who it's about. That name then grows into the
// title of the page (.landed, glass.css), and only then the rest comes.
window.T2kCrew = (() => {
  const HOLD = 450, UP = 700, FULL = 200, SPEED = 12, FAR = 19, OVER = .42, ROLL = 2.3, SPRING = 800;      // ms it stands still, speeds up, and turns at full speed (names per second); how many names it goes on; how far past it; how it rolls out (higher: longer and softer); ms to spring back
  const REST = 200, FLY = 500, SHOWN = 800;                     // ms: at the name, the name on its way to the top, until the words are there
  const go = (n) => (FAR % n ? FAR : FAR - 1), ups = (SPEED * UP) / 2000, on = (SPEED * FULL) / 1000;      // (never a whole number of times round: then it would start at who it is)
  const slow = (n) => ((go(n) + OVER - ups - on) * ROLL * 1000) / SPEED, stops = (n) => HOLD + UP + FULL + slow(n) + SPRING;
  const lands = (n) => stops(n) + REST + FLY, lasts = (n) => lands(n) + SHOWN;
  const soft = (x) => x * x * (3 - 2 * x), part = (x, from, to) => Math.max(0, Math.min(1, (x - from) / (to - from)));
  // Where the wheel is after ms, counted in names from where it started.
  function turned(ms, n) {
    let t = ms - HOLD; if (t <= 0) return 0;
    if (t < UP) return (SPEED * t * t) / (2000 * UP);
    t -= UP; if (t < FULL) return ups + (SPEED * t) / 1000;
    t -= FULL; const T = slow(n), end = go(n);
    if (t < T) return end + OVER - (end + OVER - ups - on) * (1 - t / T) ** ROLL;
    t = (t - T) / SPRING; return t >= 1 ? end : end + OVER * Math.exp(-4.5 * t) * (Math.cos(9.4 * t) + (4.5 / 9.4) * Math.sin(9.4 * t)) * (1 - t ** 4);
  }
  // names: in the order of the list, ready for HTML; to: which of them it's about. Three more on both sides, so that it's round everywhere.
  const html = (names, to) => { const n = names.length, end = go(n); return `<div class="crew" data-n="${n}" aria-hidden="true"><ul>${[...Array(end + 7).keys()].map((i) => `<li${i === end + 3 ? ` class="it"` : ""}><span>${names[(((to + i - 3 - end) % n) + n) % n]}</span></li>`).join("")}</ul></div>`; };
  let near = -1;                                                // the name in the middle, for a tick you feel
  // The page as it is after ms; true when it's done.
  function shine(leaf, ms) {
    const crew = leaf.querySelector(".crew"), n = Number(crew.dataset.n), landed = ms >= lands(n);
    leaf.classList.toggle("landed", landed);
    if (!landed) {
      const items = crew.querySelectorAll("li"), h = items[0].offsetHeight, x = turned(ms, n) + 3, at = Math.round(x), fly = soft(part(ms, stops(n) + REST, lands(n))), name = leaf.querySelector(".name");
      crew.style.top = `${name.offsetTop + name.offsetHeight + 8}px`;
      if (at !== near && ms > HOLD && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(6);
      near = at;
      items.forEach((l, k) => {
        const off = k - x, a = Math.max(-85, Math.min(85, off * 25)), r = (a * Math.PI) / 180, far = Math.abs(off) > 3.4;
        l.classList.toggle("at", k === at && !fly); l.style.opacity = far ? 0 : (Math.cos(r) ** 2.2 * (1 - Math.min(1, fly * 2.5))).toFixed(2);
        l.style.transform = far ? "" : `translateY(${(2.35 * h * Math.sin(r)).toFixed(1)}px) perspective(600px) rotateX(${(-a).toFixed(1)}deg)`;
      });
      if (fly) {                                                // off the wheel, to its place as the title
        const it = crew.querySelector(".it"), title = leaf.querySelector("h2 .fit"), box = crew.getBoundingClientRect(), goal = title.getBoundingClientRect(), size = (el) => parseFloat(getComputedStyle(el).fontSize);
        const dx = (goal.left - box.left) * fly, dy = (goal.top + goal.height / 2 - box.top - box.height / 2) * fly;
        it.style.opacity = 1; it.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${(1 + (size(title) / size(it) - 1) * fly).toFixed(4)})`;
      }
    }
    return (leaf.done = ms >= lasts(n));
  }
  return { html, shine, lasts, turned, stops };
})();
