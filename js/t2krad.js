// How sound, words and movement of the wheel in Wrapped (wheel() in js/t2kyou.js) go together: every moment has a name, and in dev mode a panel
// with a slider for each of them, a bar that shows them in time, and a button to play the page again. What's chosen is kept on the device
// (t2k-wheel, only what differs); "Kopieer" gives it as text, to put in SET in the end.
window.T2kRad = (() => {
  // name: [label, from, to, step, what everybody gets, how it's written, lane in the bar (g sound, t words, b movement)]. In ms, unless it says otherwise.
  const s = (v) => `${(v / 1000).toLocaleString("nl-NL", { minimumFractionDigits: 1, maximumFractionDigits: 2 })} s`, rel = (v) => (v ? `${v < 0 ? "−" : "+"}${s(Math.abs(v))}` : "0 s"), pct = (v) => `${v}%`;
  const SET = {
    begin: ["Begin", "Alleen de eerste keer: van mozaïek naar rad. Tijd vanaf het begin van de slide.", {
      vorm: ["Muur schuift", 0, 3000, 50, 450, s, "b"], vormt: ["Schuiven duurt", 100, 3000, 50, 1000, s],
      val: ["Muur valt", 0, 5000, 50, 1700, s, "b"], spreid: ["Vallen na elkaar", 0, 1500, 20, 420, s],
      rad: ["Rad komt op", 0, 7000, 50, 2700, s, "b"], radt: ["Opkomen duurt", 100, 3000, 50, 850, s],
      draai: ["Rad gaat draaien", 0, 8000, 50, 3100, s, "b"],
      tekst1: ["Tekst, na draaien", -3000, 3000, 50, 0, rel, "t"], muziek1: ["Muziek, na draaien", -3000, 3000, 50, -950, rel, "g"],
    }],
    land: ["Nederland koos", "Het rad draait door. Tijd vanaf het begin van de slide.", {
      tempo: ["Draaisnelheid", 5, 60, 1, 21, (v) => `${v} t/m`], optrek: ["Op snelheid in", 100, 4000, 50, 1000, s, "b"],
      tekst: ["Tekst begint", 0, 4000, 50, 450, s, "t"], regel: ["Regels na elkaar", 0, 2000, 50, 500, s], fade: ["Tekst infaden", 50, 2500, 50, 700, s],
      muziek: ["Muziek begint", 0, 4000, 50, 350, s, "g"],
    }],
    jij: ["Jouw nummer", "Het rad remt af. Min is voor stilstand, plus erna.", {
      rem: ["Uitrollen", 0, 12000, 100, 0, (v) => (v < 1500 ? "vanzelf" : s(v)), "b"], aanzet: ["Eerst versnellen", 100, 2000, 50, 600, s],
      weg: ["Landtekst weg", -6000, 0, 50, -1900, rel, "t"], wegt: ["Uitfaden duurt", 50, 2500, 50, 500, s],
      muziek2: ["Jouw muziek", -6000, 3000, 50, -2650, rel, "g"],
      kop: ["Kop", -5000, 3000, 50, -1400, rel, "t"], getal: ["Plaatsen", -5000, 3000, 50, -1300, rel, "t"], plek: ["Plek", -5000, 3000, 50, -1100, rel, "t"],
      titel: ["Titel", -5000, 3000, 50, -900, rel, "t"], artiest: ["Artiest", -5000, 3000, 50, -750, rel, "t"], fade2: ["Tekst infaden", 50, 2500, 50, 700, s],
      groei: ["Hoes wordt groot", -2000, 3000, 50, 0, rel, "b"], groeit: ["Groeien duurt", 50, 2500, 50, 600, s],
      bubbel: ["Bubbel komt op", 0, 6000, 100, 2600, rel, "t"],
    }],
    geluid: ["Geluid", "Voor elke overgang bij het rad.", {
      op: ["Nieuw infaden", 50, 5000, 50, 900, s], uit: ["Vorig uitfaden", 50, 5000, 50, 450, s], volume: ["Volume", 0, 100, 5, 100, pct],
    }],
  };
  const STORE = "t2k-wheel", all = Object.assign({}, ...Object.values(SET).map((x) => x[2]));
  const read = () => { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; } };
  let kept = read();
  const get = (k) => (Number.isFinite(kept[k]) ? Math.max(all[k][1], Math.min(all[k][2], kept[k])) : all[k][4]);
  function set(k, v) { if (v === all[k][4]) delete kept[k]; else kept[k] = v; if (Object.keys(kept).length) localStorage.setItem(STORE, JSON.stringify(kept)); else localStorage.removeItem(STORE); }
  const full = () => (get("tempo") * 2 * Math.PI) / 60000 / (21 * 2 * Math.PI / 60000 / .0022);      // radians per ms; 21 turns a minute: .0022
  const words = () => ["kop", "getal", "plek", "titel", "artiest"].map(get);
  const last = () => Math.max(get("bubbel"), get("groei") + get("groeit"), get("muziek2"), ...words().map((x) => x + get("fade2")));      // ms after it stopped: when everything is done

  // ---------------------------------------------------------------- the panel. now(): { own, first, stop, t } of the wheel on screen, or null; play(): the page once more
  const row = ([k, [name, from, to, step, , write]]) => `<label data-k="${k}"><span>${name}</span><input type="range" min="${from}" max="${to}" step="${step}" value="${get(k)}" aria-label="${name}"><b>${write(get(k))}</b></label>`;
  const html = () => `<section class="afstel" hidden aria-label="Rad afstellen"><button type="button" class="hendel">Stel het rad af</button><div class="kast">
    <div class="balk"><button type="button" data-do="play" aria-label="Speel af"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12-7.5z"/></svg></button><div class="lanes" aria-hidden="true"></div><button type="button" data-do="fold" aria-label="Schuiven in- of uitklappen"><i></i></button><button type="button" data-do="shut" aria-label="Sluit">×</button></div>
    <div class="laden"><div class="groepen">${Object.entries(SET).map(([k, [name]]) => `<button type="button" class="hit chip" data-group="${k}">${name}</button>`).join("")}</div>
    ${Object.entries(SET).map(([k, [, about, list]]) => `<div class="lade" data-of="${k}"><p>${about}</p>${Object.entries(list).map(row).join("")}</div>`).join("")}
    <div class="groepen"><button type="button" class="hit chip" data-do="copy">Kopieer</button><button type="button" class="hit chip" data-do="reset">Alles standaard</button></div></div></div></section>`;
  let mode = "shut", group = null;                              // shut, open, or folded (only the bar, to see the page); which sliders you see (null: those of the page)
  const busy = () => mode !== "shut";
  function wire(el, { now, play, say }) {
    const lanes = el.querySelector(".lanes"); let run = 0, drawn = "";
    const kind = () => { const m = now(); return !m ? null : m.own ? "jij" : m.first ? "begin" : "land"; };
    const show = () => {
      const g = group || kind() || "jij"; el.dataset.mode = mode;
      for (const b of el.querySelectorAll("[data-group]")) { b.classList.toggle("on", b.dataset.group === g); b.setAttribute("aria-pressed", b.dataset.group === g); }
      for (const l of el.querySelectorAll(".lade")) l.hidden = l.dataset.of !== g;
      for (const l of el.querySelectorAll("[data-k]")) { const v = get(l.dataset.k); l.querySelector("input").value = v; l.querySelector("b").textContent = all[l.dataset.k][5](v); l.classList.toggle("new", l.dataset.k in kept); }
      drawn = ""; if (busy() && !run) run = requestAnimationFrame(tick);
    };
    // What happens when, on this page: [lane, from, to, name]
    const plan = (m) => {
      const f = get("fade"), up = get("op"), T = m.stop || 0;
      if (m.own) return [["b", 0, T, "uitrollen"], ["b", T + get("groei"), T + get("groei") + get("groeit"), "hoes"], ["g", T + get("muziek2"), T + get("muziek2") + up, "muziek"], ["t", T + get("weg"), T + get("weg") + get("wegt"), "weg"], ...["kop", "getal", "plek", "titel", "artiest"].map((k) => ["t", T + get(k), T + get(k) + get("fade2"), k]), ["t", T + get("bubbel"), T + get("bubbel") + 400, "bubbel"]];
      const D = get("draai"), t0 = m.first ? D + get("tekst1") : get("tekst"), g0 = m.first ? D + get("muziek1") : get("muziek");
      return [...(m.first ? [["b", get("vorm"), get("vorm") + get("vormt"), "muur"], ["b", get("val"), get("val") + get("spreid") + 700, "valt"], ["b", get("rad"), get("rad") + get("radt"), "rad op"], ["b", D, D + get("optrek"), "draait"]] : [["b", 0, get("optrek"), "draait"]]), ["g", g0, g0 + up, "muziek"], ["t", t0, t0 + f, "regel 1"], ["t", t0 + get("regel"), t0 + get("regel") + f, "regel 2"]];
    };
    function tick() {
      run = 0; if (!el.isConnected || !busy()) return;
      const m = now();
      if (m) {
        const list = plan(m), end = Math.max(1000, ...list.map((x) => x[2])) + 300, key = `${JSON.stringify(list)}`;
        if (key !== drawn) {
          drawn = key; const x = (t) => `${((100 * Math.max(0, t)) / end).toFixed(2)}%`, rows = { t: [], g: [], b: [] };
          const bars = list.map(([l, a, b, name]) => { const all = rows[l]; let r = all.findIndex((till) => till <= a); if (r < 0) r = all.push(0) - 1; all[r] = b; return [l, a, b, name, r]; });      // side by side in time: one line; at the same time: below each other
          let top = 0; const start = {}; for (const l of ["g", "t", "b"]) { start[l] = top; top += rows[l].length * 7 + 3; }
          lanes.style.height = `${top}px`;
          lanes.innerHTML = `${bars.map(([l, a, b, name, r]) => `<i class="${l}" title="${name}" style="left:${x(a)};width:max(3px, ${x(b - Math.max(0, a))});top:${start[l] + r * 7}px"></i>`).join("")}${m.own ? `<u style="left:${x(m.stop)}"></u>` : ""}<s></s>`;
        }
        lanes.querySelector("s").style.left = `${Math.min(100, (100 * m.t) / end).toFixed(2)}%`;
      }
      run = requestAnimationFrame(tick);
    }
    for (const t of ["pointerdown", "touchstart", "touchmove", "touchend", "wheel", "keydown"]) el.addEventListener(t, (e) => e.stopPropagation(), { passive: true });
    el.addEventListener("input", (e) => { const k = e.target.closest("[data-k]")?.dataset.k; if (k) { set(k, Number(e.target.value)); show(); } });
    el.addEventListener("click", (e) => {
      e.stopPropagation(); const b = e.target.closest("button"), what = b?.dataset.do; if (!b) return;
      if (b.matches(".hendel")) { mode = "open"; group = null; } else if (b.dataset.group) group = b.dataset.group;
      else if (what === "shut") mode = "shut"; else if (what === "fold") mode = mode === "open" ? "folded" : "open";
      else if (what === "play") { mode = "folded"; play(); }
      else if (what === "reset") { kept = {}; localStorage.removeItem(STORE); }
      else if (what === "copy") { const text = Object.keys(kept).length ? JSON.stringify(kept) : "alles standaard"; navigator.clipboard.writeText(`Rad: ${text}`).then(() => say("Gekopieerd", text), () => say("Rad", text)); }
      show();
    });
    el.here = (yes) => { el.hidden = !yes; group = null; show(); };      // you're at a page with the wheel, or not
    show();
  }
  return { get, full, words, last, html, wire, busy, set };
})();
