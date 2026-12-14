(() => {
  "use strict";

  const enabledToggle = document.getElementById("enabledToggle");
  const clientIdInput = document.getElementById("clientIdInput");
  const saveClientBtn = document.getElementById("saveClientBtn");
  const activityTypeSelect = document.getElementById("activityTypeSelect");
  const showOnPauseToggle = document.getElementById("showOnPauseToggle");
  const showButtonsToggle = document.getElementById("showButtonsToggle");
  const pingBtn = document.getElementById("pingBtn");

  const statusDot = document.getElementById("statusDot");
  const statusText = document.getElementById("statusText");
  const trackArt = document.getElementById("trackArt");
  const trackTitle = document.getElementById("trackTitle");
  const trackArtist = document.getElementById("trackArtist");
  const trackMeta = document.getElementById("trackMeta");

  function renderStatus(rpcStatus) {
    if (!rpcStatus) return;
    statusDot.className = `dot ${rpcStatus.ok ? "ok" : "err"}`;
    statusText.textContent = rpcStatus.message || (rpcStatus.ok ? "Подключено" : "Отключено");
    statusText.title = statusText.textContent;
  }

  function renderTrack(track) {
    if (!track || !track.active) {
      trackArt.src = "icons/icon.svg";
      trackTitle.textContent = "Нет активного трека";
      trackArtist.textContent = "Откройте soundcloud.com и включите музыку";
      trackMeta.textContent = "";
      return;
    }

    trackArt.src = track.artworkUrl || "icons/icon.svg";
    trackTitle.textContent = track.title;
    trackArtist.textContent = track.artist;

    const meta = [];
    meta.push(track.isPlaying ? "▶ Играет" : "⏸ Пауза");
    if (track.durationText) meta.push(track.durationText);
    if (track.isLiked) meta.push("♥ Liked");
    if (track.genre) meta.push(`#${track.genre}`);
    if (track.playlist) meta.push(track.playlist);
    trackMeta.textContent = meta.join(" • ");
  }

  async function refresh() {
    const data = await browser.runtime.sendMessage({ type: "POPUP_GET_STATUS" });
    if (!data) return;

    const { settings, activeTrack, rpcStatus } = data;
    enabledToggle.checked = Boolean(settings.enabled);
    if (document.activeElement !== clientIdInput) {
      clientIdInput.value = settings.clientId || "";
    }
    activityTypeSelect.value = String(settings.activityType ?? 2);
    showOnPauseToggle.checked = Boolean(settings.showOnPause);
    showButtonsToggle.checked = Boolean(settings.showButtons);

    renderStatus(rpcStatus);
    renderTrack(activeTrack);
  }

  async function updateSettings(patch) {
    const res = await browser.runtime.sendMessage({
      type: "POPUP_UPDATE_SETTINGS",
      payload: patch,
    });
    if (res?.rpcStatus) {
      renderStatus(res.rpcStatus);
    }
    setTimeout(refresh, 300);
  }

  enabledToggle.addEventListener("change", () => {
    updateSettings({ enabled: enabledToggle.checked });
  });

  activityTypeSelect.addEventListener("change", () => {
    updateSettings({ activityType: Number(activityTypeSelect.value) });
  });

  showOnPauseToggle.addEventListener("change", () => {
    updateSettings({ showOnPause: showOnPauseToggle.checked });
  });

  showButtonsToggle.addEventListener("change", () => {
    updateSettings({ showButtons: showButtonsToggle.checked });
  });

  saveClientBtn.addEventListener("click", () => {
    const val = clientIdInput.value.trim();
    updateSettings({ clientId: val });
    saveClientBtn.textContent = "OK";
    setTimeout(() => {
      saveClientBtn.textContent = "Сохранить";
    }, 1000);
  });

  pingBtn.addEventListener("click", async () => {
    await browser.runtime.sendMessage({ type: "POPUP_PING_HOST" });
    setTimeout(refresh, 350);
  });

  refresh();
  setInterval(refresh, 2000);
})();
