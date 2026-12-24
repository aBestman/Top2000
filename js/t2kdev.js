// What's only there while we're building: the switch for dev mode in Wrapped, and everything you can set behind it.
// GOING LIVE FOR REAL: put BUILDING on false. Then there's no switch and no controls, and what was set on a device before doesn't count any more:
// everybody gets what's in the code. So first put what was chosen there; "Kopieer alles" gives it as text, and DEVELOPING.md says what goes where.
// On localhost it always works both ways: ?dev=0 shows Wrapped as it will be then, ?dev=1 has the controls also when BUILDING is off.
window.T2kDev = (() => {
  const BUILDING = false;
  const asked = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? new URLSearchParams(location.search).get("dev") : null;
  const on = asked === null ? BUILDING : asked !== "0", version = new URL(document.currentScript.src).searchParams.get("v");
  // What's kept on the device under this name; nothing at all when we're not building.
  const kept = (key) => { try { return (on && JSON.parse(localStorage.getItem(key))) || {}; } catch { return {}; } };
  // parts: { name: { … } } -> one text with all that isn't as everybody gets it.
  function copy(parts, say) {
    const own = Object.fromEntries(Object.entries(parts).filter(([, v]) => Object.keys(v).length)), n = Object.values(own).reduce((t, v) => t + Object.keys(v).length, 0);
    const text = `Instellingen Wrapped (v${version}): ${n ? JSON.stringify(own) : "alles standaard"}`;
    navigator.clipboard.writeText(text).then(() => say("Alles gekopieerd", n ? `${n} ${n === 1 ? "instelling" : "instellingen"} anders dan standaard` : "Alles staat nog op standaard"), () => say("Kopiëren lukt niet", text));
  }
  return { on, kept, copy };
})();
