(() => {
  "use strict";

  const SEND_INTERVAL_MS = 1500;
  let lastSnapshotKey = "";
  let lastSentAt = 0;

  function parseTimeToSeconds(text) {
    if (!text || typeof text !== "string") return null;
    const clean = text.trim();
    if (!/^\d+(?::\d{1,2}){1,2}$/.test(clean)) return null;
    const parts = clean.split(":").map(Number);
    if (parts.some(Number.isNaN)) return null;
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    return null;
  }

  function formatDuration(seconds) {
    if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) return "";
    const total = Math.floor(seconds);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const pad = (n) => String(n).padStart(2, "0");
    return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
  }

  function upgradeArtworkUrl(url) {
    if (!url || typeof url !== "string") return "";
    let clean = url.trim().replace(/^url\(["']?/, "").replace(/["']?\)$/, "");
    if (!clean.startsWith("http")) return "";
    // Upgrade SoundCloud thumbnail sizes to 500x500
    clean = clean.replace(
      /-(t50x50|t120x120|t200x200|t300x300|large|small|tiny|badge|crop)\.(jpg|jpeg|png|webp)(\?.*)?$/i,
      "-t500x500.$2$3"
    );
    return clean;
  }

  function getMediaSessionData() {
    const ms = navigator.mediaSession;
    if (!ms || !ms.metadata) return null;
    const artworks = Array.isArray(ms.metadata.artwork) ? ms.metadata.artwork : [];
    let bestArt = "";
    let bestSize = 0;
    for (const item of artworks) {
      if (!item || !item.src) continue;
      const match = /(\d+)x(\d+)/.exec(item.sizes || "");
      const size = match ? Number(match[1]) * Number(match[2]) : 0;
      if (size >= bestSize) {
        bestSize = size;
        bestArt = item.src;
      }
    }
    return {
      title: ms.metadata.title || "",
      artist: ms.metadata.artist || "",
      album: ms.metadata.album || "",
      artwork: upgradeArtworkUrl(bestArt),
      playbackState: ms.playbackState || "none",
    };
  }

  function extractPlaylistName(trackHref) {
    if (!trackHref) return "";
    try {
      const url = new URL(trackHref, "https://soundcloud.com");
      const inParam = url.searchParams.get("in");
      if (inParam) {
        const segments = inParam.split("/").filter(Boolean);
        const slug = segments[segments.length - 1] || "";
        if (slug) {
          return slug.replace(/[-_]+/g, " ");
        }
      }
    } catch (_) {
      // ignore invalid URL
    }
    return "";
  }

  function cleanTrackUrl(href) {
    if (!href) return "";
    try {
      const url = new URL(href, "https://soundcloud.com");
      if (url.protocol !== "https:" || !/(^|\.)soundcloud\.com$/.test(url.hostname)) return "";
      // Private share links can include a secret in the third path segment.
      if (url.pathname.split("/").filter(Boolean).length > 2) return "";
      return `${url.origin}${url.pathname}`;
    } catch (_) {
      return "";
    }
  }

  function getPageExtraInfo(trackUrl) {
    const extra = {
      genre: "",
      plays: "",
      likes: "",
    };
    if (!trackUrl) return extra;

    try {
      const trackPath = new URL(trackUrl).pathname;
      if (window.location.pathname !== trackPath) {
        return extra;
      }
    } catch (_) {
      return extra;
    }

    const tagEl = document.querySelector(".soundTitle__tag .sc-tagContent, .fullHero__title .sc-tagContent");
    if (tagEl) {
      extra.genre = tagEl.textContent.trim().replace(/^#/, "");
    }

    const playsEl = document.querySelector(".listenEngagement__stats .sc-ministats-plays, .soundStats .sc-ministats-plays");
    if (playsEl) {
      const title = playsEl.getAttribute("title") || playsEl.textContent || "";
      const numMatch = title.replace(/\s+/g, " ").trim().match(/^[\d.,KkMm]+/);
      if (numMatch) extra.plays = numMatch[0];
    }

    const likesEl = document.querySelector(".listenEngagement__stats .sc-ministats-likes, .soundStats .sc-ministats-likes");
    if (likesEl) {
      const title = likesEl.getAttribute("title") || likesEl.textContent || "";
      const numMatch = title.replace(/\s+/g, " ").trim().match(/^[\d.,KkMm]+/);
      if (numMatch) extra.likes = numMatch[0];
    }

    return extra;
  }

  function scrapeSoundCloudState() {
    const controls = document.querySelector(".playControls");
    if (!controls) {
      return { active: false };
    }

    const titleEl = controls.querySelector(".playbackSoundBadge__titleLink");
    const artistEl = controls.querySelector(".playbackSoundBadge__lightLink");
    const playBtn = controls.querySelector(".playControls__play");

    const msData = getMediaSessionData();

    let title = "";
    if (titleEl) {
      const inner = titleEl.querySelector("span[aria-hidden='true']");
      title = (inner ? inner.textContent : titleEl.getAttribute("title") || titleEl.textContent || "").trim();
    }
    if (!title && msData?.title) {
      title = msData.title.trim();
    }

    if (!title) {
      return { active: false };
    }

    let artist = "";
    if (artistEl) {
      artist = (artistEl.getAttribute("title") || artistEl.textContent || "").trim();
    }
    if (!artist && msData?.artist) {
      artist = msData.artist.trim();
    }

    const rawTrackHref = titleEl ? titleEl.getAttribute("href") : "";
    const trackUrl = cleanTrackUrl(rawTrackHref);
    const rawArtistHref = artistEl ? artistEl.getAttribute("href") : "";
    const artistUrl = cleanTrackUrl(rawArtistHref);

    let isPlaying = false;
    if (playBtn) {
      const aria = (playBtn.getAttribute("aria-label") || "").trim().toLowerCase();
      isPlaying =
        playBtn.classList.contains("playing") ||
        playBtn.classList.contains("sc-button-pause") ||
        aria === "pause current" ||
        aria === "pause" ||
        aria === "пауза";
    } else if (msData) {
      isPlaying = msData.playbackState === "playing";
    }

    // Artwork extraction
    let artworkUrl = "";
    const avatarSpan = controls.querySelector(".playbackSoundBadge__avatar .sc-artwork, .playbackSoundBadge__avatar span[style]");
    if (avatarSpan) {
      const bg = avatarSpan.style.backgroundImage || getComputedStyle(avatarSpan).backgroundImage || "";
      artworkUrl = upgradeArtworkUrl(bg);
    }
    if (!artworkUrl) {
      const avatarImg = controls.querySelector(".playbackSoundBadge__avatar img");
      if (avatarImg?.src) artworkUrl = upgradeArtworkUrl(avatarImg.src);
    }
    if (!artworkUrl && msData?.artwork) {
      artworkUrl = msData.artwork;
    }

    // Progress & duration
    const progressWrapper = controls.querySelector(".playbackTimeline__progressWrapper");
    let currentTime = progressWrapper ? Number(progressWrapper.getAttribute("aria-valuenow")) : NaN;
    let duration = progressWrapper ? Number(progressWrapper.getAttribute("aria-valuemax")) : NaN;

    if (!Number.isFinite(currentTime)) {
      const passedEl = controls.querySelector(".playbackTimeline__timePassed span:last-child");
      currentTime = parseTimeToSeconds(passedEl?.textContent);
    }
    if (!Number.isFinite(duration)) {
      const durEl = controls.querySelector(".playbackTimeline__duration span:last-child");
      duration = parseTimeToSeconds(durEl?.textContent);
    }

    // Liked status in player bar
    const likeBtn = controls.querySelector(".playbackSoundBadge__like");
    const isLiked = Boolean(
      likeBtn &&
      (likeBtn.classList.contains("sc-button-selected") ||
        likeBtn.getAttribute("aria-checked") === "true" ||
        (likeBtn.getAttribute("title") || "").toLowerCase().includes("unlike"))
    );

    const playlist = extractPlaylistName(rawTrackHref) || (msData?.album || "");
    const extra = getPageExtraInfo(trackUrl);

    return {
      active: true,
      title,
      artist: artist || "SoundCloud Artist",
      trackUrl,
      artistUrl,
      artworkUrl,
      isPlaying,
      currentTime: Number.isFinite(currentTime) ? currentTime : null,
      currentTimeText: formatDuration(currentTime),
      duration: Number.isFinite(duration) ? duration : null,
      durationText: formatDuration(duration),
      isLiked,
      playlist,
      genre: extra.genre,
      plays: extra.plays,
      likes: extra.likes,
      capturedAt: Date.now(),
    };
  }

  function sendState(force = false) {
    const state = scrapeSoundCloudState();
    const now = Date.now();

    // Quantize currentTime to 3s buckets when playing so we don't spam on every tick,
    // while still catching seeks immediately.
    const expectedBucket = state.currentTime !== null ? Math.floor(state.currentTime / 3) : -1;
    const key = JSON.stringify({
      active: state.active,
      title: state.title,
      artist: state.artist,
      isPlaying: state.isPlaying,
      artworkUrl: state.artworkUrl,
      isLiked: state.isLiked,
      playlist: state.playlist,
      genre: state.genre,
      duration: state.duration,
      bucket: state.isPlaying ? expectedBucket : state.currentTime,
    });

    if (!force && key === lastSnapshotKey && now - lastSentAt < 10000) {
      return;
    }

    lastSnapshotKey = key;
    lastSentAt = now;

    browser.runtime.sendMessage({
      type: "SC_STATE_UPDATE",
      payload: state,
    }).catch(() => {
      // Ignore if background is reloading
    });
  }

  // Observe player DOM mutations
  let debounceTimer = null;
  const observer = new MutationObserver(() => {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => sendState(false), 250);
  });

  function attachObserver() {
    const target = document.querySelector(".playControls") || document.body;
    if (target) {
      observer.observe(target, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["class", "style", "aria-label", "aria-checked", "href", "title"],
      });
    }
  }

  // Listen for explicit refresh requests from background/popup
  browser.runtime.onMessage.addListener((msg) => {
    if (msg?.type === "SC_REQUEST_STATE") {
      const state = scrapeSoundCloudState();
      return Promise.resolve(state);
    }
    return undefined;
  });

  attachObserver();
  sendState(true);
  setInterval(() => sendState(false), SEND_INTERVAL_MS);
})();
