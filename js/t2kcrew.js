// Your friends in Wrapped, at the pages about your best match and the one you share the least with: a simple drawing in lines for each of them, and a
// light that looks around among them until it has found who it's about. Only then the page says the name (.landed, glass.css).
// Who gets which drawing goes by the place in the list, so it's the same one for everybody. Nothing about the drawing says anything about the person.
window.T2kCrew = (() => {
  const HEAD = `<ellipse cx="24" cy="23" rx="10" ry="12"/>`, face = (y) => { const x = 10 * Math.sqrt(1 - ((y - 23) / 12) ** 2); return `<path d="M${24 - x} ${y}A10 12 0 1 0 ${24 + x} ${y}"/>`; };      // face: the head below something that's worn
  const LOOKS = [
    HEAD + `<path d="M11.500 22a12.500 15 0 0 1 25 0"/><rect x="8.500" y="21" width="5" height="10" rx="2.500"/><rect x="34.500" y="21" width="5" height="10" rx="2.500"/>`,      // headphones
    face(18) + `<path d="M14.500 18C14 3 34 3 33.500 18M13 18h29"/>`,                       // a cap
    HEAD + `<circle cx="19.300" cy="22" r="3.900"/><circle cx="28.700" cy="22" r="3.900"/><path d="M23.200 21.500q.8-.8 1.600 0"/>`,      // round glasses
    face(20) + `<rect x="12.500" y="14.500" width="23" height="5.500" rx="2.700"/><path d="M14.500 14.500C15 4 33 4 33.500 14.500"/><circle cx="24" cy="4" r="2.400"/>`,      // a woolly hat
    face(19) + `<path d="M14.600 19a4.800 4.800 0 0 1-1-8.200 5.400 5.400 0 0 1 6.900-5.400 5.400 5.400 0 0 1 7 0 5.400 5.400 0 0 1 6.900 5.400 4.800 4.800 0 0 1-1 8.200"/>`,      // curls
    face(18) + `<path d="M9 18h30M16 18 15 4h18l-1 14M15.600 13.500h16.800"/>`,                // a top hat
    HEAD + `<rect x="13" y="18" width="22" height="7.500" rx="3.700"/><path d="M27.500 20.500 25.500 23"/>`,      // ski goggles
    HEAD + `<path d="M12 41C8 14 15 7 24 3c9 4 16 11 12 38M20.500 42.500v6M27.500 42.500v6"/>`,                                         // a hood
    face(18) + `<path d="M14.900 18c-2.500-9 6-15.500 21-13-.6 3-1.500 4.500-3 5.800 1.300 2.200 1.300 4.700.2 7.200M15 17.500c4-3.800 10-5 17.900-6.700"/>`,      // a quiff
    HEAD + `<path d="M16.500 13.200 24 1l7.500 12.200"/><path d="M20.500 7 28.500 8.500"/>`,              // a party hat
    face(17) + `<path d="M5 14c5 4.500 33 4.500 38 0M16 16.800C15 6 19 3 24 6c5-3 9 0 8 10.800"/>`,      // a cowboy hat
    HEAD + `<path d="M15.300 17h17.400M14.200 21h19.600M33.700 19l5-2.500v5z"/>`,                    // a headband
    HEAD + `<path d="M17.500 13 16 5l4.500 3.500L24 2l3.500 6.500L32 5l-1.500 8"/>`,                  // spikes
  ];
  const BODY = `<path d="M5 55c0-11 8-15.500 19-15.500S43 44 43 55"/>`;
  const HOP = 560, STAY = .3, LAST = 900, SHOWN = 1000, MOST = 5;      // ms per leap of the light (STAY: the part it stands still), for the one to who it's looking for, and until the words are there
  const soft = (x) => x * x * (3 - 2 * x);
  const lasts = (n) => (n > 2 ? MOST : n - 1) * HOP + LAST + SHOWN;
  // all: [{ initials, look: the place in the list }]; to: which of them it's about
  function html(all, to) {
    const cols = all.length > 6 ? Math.ceil(all.length / 2) : all.length;
    const row = all.map((p, i) => `<span${i === to ? ' class="it"' : ""}><svg viewBox="0 0 48 56">${LOOKS[p.look % LOOKS.length]}${BODY}</svg><b>${p.initials}</b></span>`).join("");
    return `<div class="crew" style="--cols:${cols}" data-to="${to}" aria-hidden="true"><div class="faint">${row}</div><div class="bright">${row}</div><i class="torch"></i></div>`;
  }
  // The page as it is after ms; true when it's done.
  function shine(leaf, ms) {
    const crew = leaf.querySelector(".crew"), all = [...crew.firstChild.children], to = Number(crew.dataset.to), n = all.length;
    if (!crew.stops) {                                          // where it looks first: never at who it is, nor twice in a row at the same one
      const rest = all.map((_, i) => i).filter((i) => i !== to), m = rest.length, gcd = (a, b) => (b ? gcd(b, a % b) : a); let leap = Math.max(1, Math.ceil(m * .6)); while (gcd(m, leap) > 1) leap--;      // far apart, and everybody gets a turn
      crew.stops = [...Array(m > 1 ? MOST : m).keys()].map((i) => rest[(to + i * leap) % m]).concat(to);
    }
    const at = (i) => { const el = all[crew.stops[i]]; return i < 0 ? [-60, crew.clientHeight / 2] : [el.offsetLeft + el.offsetWidth / 2, el.offsetTop + el.offsetHeight / 2]; };      // it comes in from the left
    const last = crew.stops.length - 1, i = Math.min(last, Math.floor(ms / HOP)), t = (ms - i * HOP) / (i === last ? LAST : HOP * (1 - STAY)), k = soft(Math.max(0, Math.min(1, t)));
    const [x0, y0] = at(i - 1), [x1, y1] = at(i), bend = Math.sin(k * Math.PI) * (i % 2 ? 9 : -9);
    crew.style.setProperty("--x", `${(x0 + (x1 - x0) * k).toFixed(1)}px`); crew.style.setProperty("--y", `${(y0 + (y1 - y0) * k + bend).toFixed(1)}px`);
    leaf.classList.toggle("landed", i === last && t >= .92);
    return (leaf.done = ms >= lasts(n));
  }
  return { html, shine, lasts };
})();
