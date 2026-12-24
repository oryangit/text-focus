{
  const UI = window.__textFocusUI, $ = (id) => document.getElementById(id);
  $("blocked").hidden = location.hash !== "#blocked";
  const show = () => {
    for (const k of ["button", "followMouse"]) $(k).checked = UI.settings[k];
    $("dim").value = UI.settings.dim;
    $("theme").value = UI.settings.theme;
    document.documentElement.dataset.theme = UI.settings.theme;
  };
  const save = (k, v) => { UI.update({ [k]: v }); chrome.storage.sync.set({ [k]: v }); };
  for (const k of ["button", "followMouse"]) $(k).onchange = (e) => save(k, e.target.checked);
  $("dim").onchange = (e) => save("dim", Number(e.target.value));
  $("theme").onchange = (e) => save("theme", e.target.value);
  UI.watch(show);
  show();
  const keys = () => chrome.commands.getAll().then(([c]) => { $("keys").textContent = c?.shortcut || "Not set"; });
  keys();
  addEventListener("focus", keys);
  $("change").onclick = () => chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
}
