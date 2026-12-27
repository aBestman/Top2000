// In the browser there's less room than in the app (its bars take a quarter of a small phone), so the first page of Wrapped offers to install it: not to who
// has the app open already, not once you put it away (t2k-install), and only where it can. Android: the browser says when (beforeinstallprompt; it doesn't when
// it's installed already) and asks itself. An iPhone can't be asked: there it tells you how.
window.T2kApp = (() => {
  const KEY = "t2k-install";
  let prompt = null;
  const inApp = () => navigator.standalone === true || ["standalone", "fullscreen", "minimal-ui"].some((m) => matchMedia(`(display-mode: ${m})`).matches);
  const apple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const away = () => { try { return localStorage.getItem(KEY) === "0"; } catch { return true; } };
  const can = () => !inApp() && !away() && matchMedia("(pointer: coarse)").matches && Boolean(prompt || apple());
  const html = () => `<aside class="appje${can() ? " here" : ""}" aria-label="De app"${can() ? "" : " hidden"}><p><b>Mooier als app</b><span>Meer beeld, zonder browserbalken</span></p><button type="button" class="neem">Installeer</button><button type="button" class="weg" aria-label="Niet nu">×</button></aside>`;
  const show = (on = can()) => { for (const el of document.querySelectorAll(".appje")) { el.hidden = !on; el.classList.toggle("here", on); } };      // .here for glass.css: asking there with :has(:not([hidden])) had the browser look through the whole page at every change
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); prompt = e; show(); });
  addEventListener("appinstalled", () => { prompt = null; show(false); });
  document.addEventListener("click", async (e) => {
    const el = e.target.closest(".appje"); if (!el) return;
    if (e.target.closest(".weg")) { try { localStorage.setItem(KEY, "0"); } catch {} return show(); }
    if (!e.target.closest(".neem")) return;
    if (!prompt) {                                              // an iPhone: its app starts with nothing of what's kept in the browser
      el.classList.add("hoe"); el.querySelector("p").innerHTML = "<b>Zo zet je ’m op je beginscherm</b><span>Tik in je browser op Deel, kies ‘Zet op beginscherm’ en vul daar nog één keer het wachtwoord in.</span>"; return;
    }
    const p = prompt; prompt = null; p.prompt(); await p.userChoice.catch(() => {}); show();      // it can be asked once; the browser gives a new one later
  });
  return { html, inApp };
})();
