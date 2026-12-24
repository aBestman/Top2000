// Your friends in Wrapped, at the pages about your best match and the one you share the least with: their names on a wheel, like the one on the
// first page. It's pulled back, let go, turns fast (the names blur, like the days in the calendar), takes its time to roll out, goes just too far
// and springs back to who it's about. That name then grows into the title of the page (.landed, glass.css), and only then the rest comes.
window.T2kCrew = (() => {
  const HOLD = 300, PULL = 650, TURN = 4600, SPRING = 900, BACK = 1.3, FAR = 29, OVER = .45, SOFT = 3.2, PAD = 5;      // ms it stands still, is pulled back, turns, and springs back; in names: how far back, how far on, how far past it; SOFT: how it rolls out (higher: longer); PAD: names before the first and after the last
  const REST = 200, FLY = 500, SHOWN = 800;                     // ms: at the name, the name on its way to the top, until the words are there
  const go = (n) => (FAR % n ? FAR : FAR - 1), stops = () => HOLD + PULL + TURN + SPRING;      // (never a whole number of times round: then it would start at who it is)
  const lands = (n) => stops(n) + REST + FLY, lasts = (n) => lands(n) + SHOWN;
  const soft = (x) => x * x * (3 - 2 * x), part = (x, from, to) => Math.max(0, Math.min(1, (x - from) / (to - from)));
  // Where the wheel is after ms, counted in names from where it started.
  function turned(ms, n) {
    const end = go(n); let t = ms - HOLD; if (t <= 0) return 0;
    if (t < PULL) return -BACK * soft(t / PULL);
    t = (t - PULL) / TURN;
    if (t < 1) return end + OVER - (end + OVER + BACK) * (1 - (t < .08 ? (t * t) / .16 : t - .04) / .96) ** SOFT;      // let go: up to speed in no time
    t = ((t - 1) * TURN) / SPRING; return t >= 1 ? end : end + OVER * Math.exp(-4.5 * t) * (Math.cos(9.4 * t) + (4.5 / 9.4) * Math.sin(9.4 * t)) * (1 - t ** 4);
  }
  // names: in the order of the list, ready for HTML; to: which of them it's about.
  const html = (names, to) => { const n = names.length, end = go(n); return `<div class="crew" data-n="${n}" aria-hidden="true"><ul>${[...Array(end + 2 * PAD).keys()].map((i) => `<li${i === end + PAD ? ` class="it"` : ""}><span>${names[(((to + i - PAD - end) % n) + n) % n]}</span></li>`).join("")}</ul></div>`; };
  let near = -1;                                                // the name in the middle, for a tick you feel
  // The page as it is after ms; true when it's done.
  function shine(leaf, ms) {
    const crew = leaf.querySelector(".crew"), n = Number(crew.dataset.n), landed = ms >= lands(n);
    leaf.classList.toggle("landed", landed);
    if (!landed) {
      const items = crew.querySelectorAll("li"), h = items[0].offsetHeight, x = turned(ms, n) + PAD, at = Math.round(x), fly = soft(part(ms, stops(n) + REST, lands(n))), name = leaf.querySelector(".name");
      crew.style.top = `${name.offsetTop + name.offsetHeight + 8}px`;
      if (at !== near && ms > HOLD && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(6);
      near = at;
      const px = Math.min(16, Math.abs(turned(ms + 4, n) - turned(ms - 4, n)) * h), blur = px < 1 ? "" : [1, 2, 3, 4].flatMap((k) => [-1, 1].map((w) => `0 ${((w * k * px) / 4).toFixed(1)}px rgba(255, 255, 255, ${(.34 - k * .06).toFixed(2)})`)).join(", ");
      items.forEach((l, k) => {
        const off = k - x, a = Math.max(-85, Math.min(85, off * 25)), r = (a * Math.PI) / 180, far = Math.abs(off) > 3.4;
        l.classList.toggle("at", k === at && !fly); l.style.opacity = far ? 0 : (Math.cos(r) ** 2.2 * (1 - px / 30) * (1 - Math.min(1, fly * 2.5))).toFixed(2);
        l.style.textShadow = far ? "" : blur; l.style.transform = far ? "" : `translateY(${(2.35 * h * Math.sin(r)).toFixed(1)}px) perspective(600px) rotateX(${(-a).toFixed(1)}deg)`;
      });
      if (fly) {                                                // off the wheel, to its place as the title
        const it = crew.querySelector(".it"), title = leaf.querySelector("h2 .fit"), box = crew.getBoundingClientRect(), goal = title.getBoundingClientRect(), size = (el) => parseFloat(getComputedStyle(el).fontSize);
        const dx = (goal.left - box.left) * fly, dy = (goal.top + goal.height / 2 - box.top - box.height / 2) * fly;
        it.style.opacity = 1; it.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${(1 + (size(title) / size(it) - 1) * fly).toFixed(4)})`;
      }
    }
    return (leaf.done = ms >= lasts(n));
  }
  return { html, shine, lasts, turned, stops, PAD };
})();
