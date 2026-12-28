const tabs = [...document.querySelectorAll('[role="tab"]')];
function show(name, focus) {
  const chosen = tabs.find((t) => t.getAttribute("aria-controls") === name) ?? tabs[0];
  for (const t of tabs) {
    const on = t === chosen;
    t.setAttribute("aria-selected", on);
    t.tabIndex = on ? 0 : -1;
    document.getElementById(t.getAttribute("aria-controls")).hidden = !on;
  }
  if (focus) chosen.focus();
  // From far down, the next proposal starts at its beginning.
  const start = document.querySelector("main").offsetTop - document.querySelector(".tabs").offsetHeight;
  if (window.scrollY > start) window.scrollTo(0, start);
}
tabs.forEach((t, i) => {
  t.addEventListener("click", () => show(t.getAttribute("aria-controls")));
  t.addEventListener("keydown", (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (step) show(tabs[(i + step + tabs.length) % tabs.length].getAttribute("aria-controls"), true);
  });
});
// «#ver-compas» opens that proposal; the prefix keeps the browser from jumping to it.
if (location.hash.startsWith("#ver-")) show(location.hash.slice(5));
