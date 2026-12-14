(() => {
  "use strict";

  const NATIVE_HOST_NAME = "soundcloud_discord_rpc";
  const SOUNDCLOUD_ICON_URL = "https://a-v2.sndcdn.com/assets/images/sc-icons/ios-a62dfc8f.png";

  const DEFAULT_SETTINGS = {
    enabled: true,
    clientId: "1579880361859612772",
    language: "auto",
    showOnPause: true,
    showButtons: true,
    activityType: 2, // 2 = Listening, 0 = Playing
  };

  let settings = { ...DEFAULT_SETTINGS };
  let nativePort = null;
  let lastActivitySent = null;
  let idleTimer;

  function scheduleDisconnect() {
    clearTimeout(idleTimer);
    if (!nativePort || lastActivitySent) return;
    idleTimer = setTimeout(() => {
      if (lastActivitySent || !nativePort) return;
      const port = nativePort;
      nativePort = null;
      port.disconnect();
      lastRpcStatus = { ok: false, status: "checking" };
    }, 30000);
  }
  let lastRpcStatus = {
    ok: false,
    status: "checking",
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

  function normalizeSettings(values) {
    const clientId = String(values.clientId || "").trim();
    return {
      ...DEFAULT_SETTINGS, ...values,
      clientId: /^\d{17,20}$/.test(clientId) ? clientId : DEFAULT_SETTINGS.clientId,
    };
  }

  async function loadSettings() {
    const stored = await browser.storage.local.get(DEFAULT_SETTINGS);
    settings = normalizeSettings(stored);
  }

  function ensureNativePort() {
    if (nativePort) return nativePort;
    try {
      nativePort = browser.runtime.connectNative(NATIVE_HOST_NAME);
      const port = nativePort;
      port.onMessage.addListener((resp) => {
        if (nativePort !== port) return;
        if (resp?.ok && resp.connected !== false && !resp.connect_error) {
          lastRpcStatus = {
            ok: true,
            status: "connected",
            socketPath: resp.socket_path || lastRpcStatus.socketPath,
            updatedAt: Date.now(),
          };
        } else {
          lastRpcStatus = {
            ok: false,
            status: "offline",
            message: resp?.error || resp?.connect_error,
            socketPath: resp?.socket_path || null,
            updatedAt: Date.now(),
          };
        }
      });
      port.onDisconnect.addListener((p) => {
        if (nativePort !== port) return;
        const errMsg = p?.error?.message || browser.runtime.lastError?.message;
        nativePort = null;
        lastRpcStatus = {
          ok: false,
          status: "hostError",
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
        status: "hostError",
        message: err?.message,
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
      scheduleDisconnect();
    } catch (err) {
      nativePort = null;
      lastRpcStatus = {
        ok: false,
        status: "hostError",
        message: err?.message,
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
    const t = key => translate(settings.language, key);
    const details = truncate(ensureMinLen(st.title, t("track")), 128);

    const stateParts = [st.artist || "SoundCloud"];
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
    if (st.isLiked) extraParts.push("♥ " + t("liked"));
    if (st.genre) extraParts.push(`#${st.genre}`);
    if (st.plays) extraParts.push(`▶ ${st.plays}`);
    if (st.likes) extraParts.push(`♥ ${st.likes}`);
    if (extraParts.length === 0) {
      extraParts.push("SoundCloud");
    }
    const largeText = truncate(ensureMinLen(extraParts.join(" • ")), 128);

    const smallText = truncate(
      `${t(st.isPlaying ? "playing" : "paused")} · SoundCloud${st.isLiked ? " • ♥" : ""}`,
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
          label: t("listen"),
          url: st.trackUrl,
        });
      }
      if (st.artistUrl && st.artistUrl.startsWith("https://")) {
        const artistLabel = truncate(st.artist ? `${t("artist")}: ${st.artist}` : t("artist"), 32);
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
      if (!lastActivitySent) return;
      lastActivitySent = null;
      sendNative({ action: "clear_activity", client_id: settings.clientId });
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

  const ready = loadSettings();

  browser.runtime.onMessage.addListener(async (msg, sender) => {
    await ready;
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
      if (settings.enabled && !nativePort && lastRpcStatus.status === "checking") {
        sendNative({ action: "ping", client_id: settings.clientId });
      }
      if (settings.enabled && !lastActivitySent) scheduleDisconnect();
      return Promise.resolve({
        settings,
        defaultClientId: DEFAULT_SETTINGS.clientId,
        activeTrack: pickActiveState(),
        rpcStatus: lastRpcStatus,
      });
    }

    if (msg?.type === "POPUP_UPDATE_SETTINGS") {
      const previous = settings;
      const next = normalizeSettings({ ...settings, ...msg.payload });
      return browser.storage.local.set(next).then(() => {
        settings = next;
        if (settings.enabled && (!previous.enabled || previous.clientId !== settings.clientId)) {
          sendNative({ action: "ping", client_id: settings.clientId });
        }
        syncPresence();
        return { ok: true, settings, rpcStatus: lastRpcStatus };
      });
    }

    if (msg?.type === "POPUP_PING_HOST") {
      lastRpcStatus = { ok: false, status: "checking" };
      sendNative({ action: "ping", client_id: settings.clientId });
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

})();
