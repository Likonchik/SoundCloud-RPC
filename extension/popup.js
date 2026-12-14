(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const send = (type, payload) => browser.runtime.sendMessage({ type, payload });
  const toggles = ["enabled", "showOnPause", "showButtons"];
  const t = key => translate($("language").value, key);
  let defaultId, noticeTimer, editing = false;

  for (const [code, name] of Object.entries(languages)) {
    $("language").add(new Option(name, code));
  }
  $("version").textContent = "v" + browser.runtime.getManifest().version;
  // Decorative waveform. Only its fill represents playback position.
  for (let i = 0; i < 54; i++) {
    const bar = document.createElement("i");
    bar.style.height = (4 + Math.abs(Math.sin(i * 1.71) * Math.cos(i * .21)) * 20) + "px";
    $("wave").append(bar);
  }

  function localize() {
    document.documentElement.lang = languageCode($("language").value);
    document.querySelectorAll("[data-t]").forEach(el => el.textContent = t(el.dataset.t));
    $("enabled").setAttribute("aria-label", t("enabled"));
  }

  function renderTrack(track) {
    const active = Boolean(track?.active);
    $("cover").src = track?.artworkUrl || "icons/icon.svg";
    $("state").textContent = active ? (track.isPlaying ? "▶ " + t("playing") : "Ⅱ " + t("paused")) +
      (track.isLiked ? " ♥" : "") : "";
    $("title").textContent = active ? track.title || t("track") : t("idle");
    $("artist").textContent = active ? track.artist : "";
    $("title").title = $("title").textContent;
    $("artist").title = [track?.artist, track?.genre, track?.playlist].filter(Boolean).join(" · ");
    $("open").hidden = active;
    $("timeline").hidden = !active || !track.duration || track.currentTime == null;
    if ($("timeline").hidden) return;
    $("elapsed").textContent = track.currentTimeText;
    $("duration").textContent = track.durationText;
    const bars = $("wave").children;
    const played = Math.round(track.currentTime / track.duration * bars.length);
    Array.from(bars).forEach((bar, i) => bar.classList.toggle("past", i < played));
  }

  async function refresh() {
    const { settings, activeTrack, rpcStatus, defaultClientId } = await send("POPUP_GET_STATUS");
    defaultId = defaultClientId;
    for (const key of toggles) $(key).checked = settings[key];
    if (!editing) $("clientId").value = settings.clientId;
    $("activityType").value = settings.activityType;
    $("language").value = settings.language;
    localize();
    const status = settings.enabled ? rpcStatus.status : "disabled";
    $("status").dataset.status = status;
    $("status").textContent = t(status);
    $("status").title = rpcStatus.message || "";
    $("check").disabled = !settings.enabled;
    renderTrack(activeTrack);
  }

  function notice(key) {
    clearTimeout(noticeTimer);
    $("result").textContent = t(key);
    noticeTimer = setTimeout(() => $("result").textContent = "", 2000);
  }

  async function update(patch) {
    try {
      await send("POPUP_UPDATE_SETTINGS", patch);
      if (patch.clientId) editing = false;
      await refresh();
      notice("saved");
    } catch {
      notice("error");
    }
  }

  for (const key of toggles) $(key).onchange = () => update({ [key]: $(key).checked });
  $("activityType").onchange = () => update({ activityType: Number($("activityType").value) });
  $("language").onchange = () => update({ language: $("language").value });
  $("clientId").oninput = () => editing = true;
  document.querySelector("form").onsubmit = event => {
    event.preventDefault();
    update({ clientId: $("clientId").value });
  };
  $("reset").onclick = () => update({ clientId: defaultId });
  $("check").onclick = async () => {
    await send("POPUP_PING_HOST");
    await refresh();
    setTimeout(refresh, 400);
  };
  refresh();
  setInterval(refresh, 1500);
})();
