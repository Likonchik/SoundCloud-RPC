(() => {
  "use strict";

  const NATIVE_HOST_NAME = "soundcloud_discord_rpc";
  const SOUNDCLOUD_ICON_URL = "https://a-v2.sndcdn.com/assets/images/sc-icons/ios-a62dfc8f.png";

  const DEFAULT_SETTINGS = {
    enabled: true,
    clientId: "",
    showOnPause: true,
    showButtons: true,
    activityType: 2, // 2 = Listening, 0 = Playing
  };

  let settings = { ...DEFAULT_SETTINGS };
  let nativePort = null;
  let lastActivitySent = null;
  let lastRpcStatus = {
    ok: false,
    message: "Ожидание подключения...",
    socketPath: null,
    updatedAt: null,
  };

  // tabId -> scraped SoundCloud state
  const tabStates = new Map();

  function truncate(str, maxLen) {
    if (!str) return "";
    const s = String(str).trim();
    if (s.length <= maxLen) return s;
    return `${s.slice(0, maxLen - 1)}…`;
  }

  function ensureMinLen(str, fallback = "SoundCloud") {
    const s = (str || "").trim();
    if (s.length >= 2) return s;
    if (s.length === 1) return `${s} `;
    return fallback;
  }

  async function loadSettings() {
    const stored = await browser.storage.local.get(DEFAULT_SETTINGS);
    settings = { ...DEFAULT_SETTINGS, ...stored };
  }

  function ensureNativePort() {
    if (nativePort) return nativePort;
    try {
      nativePort = browser.runtime.connectNative(NATIVE_HOST_NAME);
      nativePort.onMessage.addListener((resp) => {
        if (resp?.ok) {
          lastRpcStatus = {
            ok: true,
            message: resp.cleared ? "Статус очищен" : "Подключено к Discord",
            socketPath: resp.socket_path || lastRpcStatus.socketPath,
            updatedAt: Date.now(),
          };
        } else {
          lastRpcStatus = {
            ok: false,
            message: resp?.error || resp?.connect_error || "Ошибка Discord IPC",
            socketPath: resp?.socket_path || null,
            updatedAt: Date.now(),
          };
        }
      });
      nativePort.onDisconnect.addListener((p) => {
        const errMsg = p?.error?.message || browser.runtime.lastError?.message || "Native host отключён";
        nativePort = null;
        lastRpcStatus = {
          ok: false,
          message: errMsg,
          socketPath: null,
          updatedAt: Date.now(),
        };
      });
      return nativePort;
    } catch (err) {
      nativePort = null;
      lastRpcStatus = {
        ok: false,
        message: err?.message || "Не удалось запустить native host",
        socketPath: null,
        updatedAt: Date.now(),
      };
      return null;
    }
  }

  function sendNative(payload) {
    const port = ensureNativePort();
    if (!port) return;
    try {
      port.postMessage(payload);
    } catch (err) {
      nativePort = null;
      lastRpcStatus = {
        ok: false,
        message: err?.message || "Ошибка отправки в native host",
        socketPath: null,
        updatedAt: Date.now(),
      };
    }
  }

  function pickActiveState() {
    let bestPaused = null;
    for (const [, st] of tabStates) {
      if (!st || !st.active) continue;
      if (st.isPlaying) return st;
      if (!bestPaused || (st.capturedAt || 0) > (bestPaused.capturedAt || 0)) {
        bestPaused = st;
      }
    }
    return bestPaused;
  }

  function buildActivity(st) {
    const details = truncate(ensureMinLen(st.title, "Unknown Track"), 128);

    const stateParts = [`by ${st.artist || "SoundCloud Artist"}`];
    if (st.playlist) {
      stateParts.push(st.playlist);
    }
    const stateText = truncate(ensureMinLen(stateParts.join(" • ")), 128);

    // Extra metadata in large_text (3rd line in Discord Listening card);
    // Discord renders its own native progress bar from `timestamps` while playing.
    const extraParts = [];
    if (!st.isPlaying) {
      const pos = st.currentTimeText || "0:00";
      const dur = st.durationText || "0:00";
      extraParts.push(`⏸ ${pos} / ${dur}`);
    }
    if (st.isLiked) extraParts.push("♥ Liked");
    if (st.genre) extraParts.push(`#${st.genre}`);
    if (st.plays) extraParts.push(`▶ ${st.plays}`);
    if (st.likes) extraParts.push(`♥ ${st.likes}`);
    if (extraParts.length === 0) {
      extraParts.push("SoundCloud");
    }
    const largeText = truncate(ensureMinLen(extraParts.join(" • ")), 128);

    const smallText = truncate(
      `${st.isPlaying ? "Playing" : "Paused"} on SoundCloud${st.isLiked ? " • ♥" : ""}`,
      128
    );

    const activity = {
      type: Number(settings.activityType ?? 2),
      status_display_type: 2, // 2 = show track title (details) in member list status
      details,
      state: stateText,
      assets: {
        large_image: st.artworkUrl || SOUNDCLOUD_ICON_URL,
        large_text: largeText,
        small_image: SOUNDCLOUD_ICON_URL,
        small_text: smallText,
      },
    };

    if (
      st.isPlaying &&
      typeof st.currentTime === "number" &&
      typeof st.duration === "number" &&
      st.duration > 0
    ) {
      const startMs = Math.round((st.capturedAt || Date.now()) - st.currentTime * 1000);
      const endMs = Math.round(startMs + st.duration * 1000);
      activity.timestamps = {
        start: startMs,
        end: endMs,
      };
    }

    if (settings.showButtons) {
      const buttons = [];
      if (st.trackUrl && st.trackUrl.startsWith("https://")) {
        buttons.push({
          label: "Listen on SoundCloud",
          url: st.trackUrl,
        });
      }
      if (st.artistUrl && st.artistUrl.startsWith("https://")) {
        const artistLabel = truncate(`Artist: ${st.artist || "Profile"}`, 32);
        buttons.push({
          label: ensureMinLen(artistLabel, "Artist Profile"),
          url: st.artistUrl,
        });
      }
      if (buttons.length > 0) {
        activity.buttons = buttons;
      }
    }

    return activity;
  }

  function syncPresence() {
    if (!settings.enabled) {
      lastActivitySent = null;
      sendNative({ action: "clear_activity", client_id: settings.clientId });
      return;
    }

    if (!settings.clientId || !settings.clientId.trim()) {
      lastRpcStatus = {
        ok: false,
        message: "Укажите Discord Client ID в настройках",
        socketPath: null,
        updatedAt: Date.now(),
      };
      return;
    }

    const active = pickActiveState();
    if (!active || (!active.isPlaying && !settings.showOnPause)) {
      if (lastActivitySent !== null) {
        lastActivitySent = null;
        sendNative({ action: "clear_activity", client_id: settings.clientId.trim() });
      }
      return;
    }

    const activity = buildActivity(active);
    lastActivitySent = activity;
    sendNative({
      action: "set_activity",
      client_id: settings.clientId.trim(),
      activity,
    });
  }

  browser.runtime.onMessage.addListener((msg, sender) => {
    if (msg?.type === "SC_STATE_UPDATE") {
      const tabId = sender?.tab?.id;
      if (typeof tabId === "number") {
        if (msg.payload?.active) {
          tabStates.set(tabId, msg.payload);
        } else {
          tabStates.delete(tabId);
        }
        syncPresence();
      }
      return;
    }

    if (msg?.type === "POPUP_GET_STATUS") {
      return Promise.resolve({
        settings,
        activeTrack: pickActiveState(),
        rpcStatus: lastRpcStatus,
      });
    }

    if (msg?.type === "POPUP_UPDATE_SETTINGS") {
      settings = { ...settings, ...(msg.payload || {}) };
      return browser.storage.local.set(settings).then(() => {
        syncPresence();
        return { ok: true, settings, rpcStatus: lastRpcStatus };
      });
    }

    if (msg?.type === "POPUP_PING_HOST") {
      sendNative({ action: "ping", client_id: settings.clientId?.trim() || "" });
      return Promise.resolve({ ok: true });
    }

    return undefined;
  });

  browser.tabs.onRemoved.addListener((tabId) => {
    if (tabStates.delete(tabId)) {
      syncPresence();
    }
  });

  browser.tabs.onUpdated.addListener((tabId, changeInfo) => {
    if (changeInfo.url && !changeInfo.url.includes("soundcloud.com")) {
      if (tabStates.delete(tabId)) {
        syncPresence();
      }
    }
  });

  loadSettings().then(() => {
    if (settings.clientId) {
      sendNative({ action: "ping", client_id: settings.clientId.trim() });
    }
  });
})();
