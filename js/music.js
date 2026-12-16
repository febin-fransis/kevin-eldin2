/**
 * Hybrid In-Page Background Wedding Music Controller
 * Keeps music playing continuously while the page is open (via native autoplay on load
 * plus automatic unlock on first interaction if blocked by browser autoplay rules),
 * with a top-right "Turn Off Music" control if the visitor prefers silence.
 */
(function () {
  "use strict";

  var VIDEO_ID = "U4SfX0ZSxu0";

  var toggleBtn = document.getElementById("musicToggle");
  var labelEl = document.getElementById("musicToggleLabel");
  var hostEl = document.getElementById("ytMusicHost");
  var localAudio = document.getElementById("localMusicAudio");
  var toastEl = document.getElementById("toast");

  if (!toggleBtn) return;

  var isFileProtocol =
    window.location && window.location.protocol === "file:";

  var state = {
    useLocalAudio: Boolean(isFileProtocol || !hostEl),
    player: null,
    apiReady: false,
    isPlaying: false,
    wantPlaying: true,
    userMuted: false
  };

  var toastTimer = null;

  function showMusicToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.hidden = false;
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      toastEl.hidden = true;
    }, 2600);
  }

  function renderToggleUI(playing) {
    state.isPlaying = Boolean(playing);
    toggleBtn.classList.toggle("is-playing", state.isPlaying);
    toggleBtn.setAttribute("aria-pressed", state.isPlaying ? "true" : "false");
    toggleBtn.setAttribute(
      "aria-label",
      state.isPlaying ? "Turn off background music" : "Turn on background music"
    );
    if (labelEl) {
      labelEl.textContent = state.isPlaying ? "Turn Off Music" : "Turn On Music";
    }
  }

  var unlockEvents = ["pointerdown", "touchstart", "click", "keydown", "wheel"];

  function detachUnlockListeners() {
    unlockEvents.forEach(function (ev) {
      window.removeEventListener(ev, onFirstGesture);
    });
  }

  /* --------------------------------------------------------------------------
     HTML5 <audio> Engine (Default on file:// and automatic fallback for http/s)
     -------------------------------------------------------------------------- */
  function startLocalAudio() {
    if (!localAudio || state.userMuted) return;
    localAudio.muted = false;
    localAudio.volume = 0.72;
    localAudio.loop = true;

    try {
      var playPromise = localAudio.play();
      if (playPromise && typeof playPromise.then === "function") {
        playPromise
          .then(function () {
            renderToggleUI(true);
            detachUnlockListeners();
          })
          .catch(function () {
            // Browser blocked unmuted autoplay before user interaction
            renderToggleUI(false);
          });
      } else {
        renderToggleUI(!localAudio.paused);
      }
    } catch (_) {
      renderToggleUI(false);
    }
  }

  function pauseLocalAudio() {
    if (!localAudio) return;
    try {
      localAudio.pause();
    } catch (_) {
      // Ignore pause errors
    }
    renderToggleUI(false);
  }

  if (localAudio) {
    localAudio.addEventListener("play", function () {
      if (state.useLocalAudio) {
        renderToggleUI(true);
        detachUnlockListeners();
      }
    });
    localAudio.addEventListener("pause", function () {
      if (state.useLocalAudio) {
        renderToggleUI(false);
      }
    });
    localAudio.addEventListener("canplay", function () {
      if (state.useLocalAudio && state.wantPlaying && !state.userMuted && !state.isPlaying) {
        startLocalAudio();
      }
    });
  }

  /* --------------------------------------------------------------------------
     YouTube IFrame Engine (Used over http:// & https:// for U4SfX0ZSxu0)
     -------------------------------------------------------------------------- */
  function buildEmbedUrl(autoplay) {
    var params = [
      "enablejsapi=1",
      "autoplay=" + (autoplay ? "1" : "0"),
      "mute=0",
      "controls=0",
      "disablekb=1",
      "fs=0",
      "iv_load_policy=3",
      "loop=1",
      "playlist=" + VIDEO_ID,
      "modestbranding=1",
      "playsinline=1",
      "rel=0"
    ];
    if (window.location && /^https?:$/.test(window.location.protocol)) {
      params.push("origin=" + encodeURIComponent(window.location.origin));
    }
    return "https://www.youtube.com/embed/" + VIDEO_ID + "?" + params.join("&");
  }

  function postCommand(func, args) {
    if (!hostEl || !hostEl.contentWindow) return;
    try {
      hostEl.contentWindow.postMessage(
        JSON.stringify({
          event: "command",
          func: func,
          args: args || []
        }),
        "*"
      );
    } catch (_) {
      // Ignore cross-origin postMessage errors
    }
  }

  function switchToLocalFallback() {
    state.useLocalAudio = true;
    state.player = null;
    state.apiReady = false;
    if (hostEl) {
      hostEl.removeAttribute("src");
    }
    if (state.wantPlaying && !state.userMuted) {
      startLocalAudio();
    }
  }

  function attachYouTubePlayer() {
    if (state.useLocalAudio || state.player || !window.YT || !window.YT.Player || !hostEl) return;

    if (!hostEl.getAttribute("src")) {
      hostEl.setAttribute("src", buildEmbedUrl(true));
    }

    state.player = new window.YT.Player("ytMusicHost", {
      events: {
        onReady: function () {
          state.apiReady = true;
          if (state.wantPlaying && !state.userMuted) {
            try {
              state.player.unMute();
              state.player.setVolume(75);
              state.player.playVideo();
            } catch (_) {
              postCommand("playVideo");
            }
          }
        },
        onStateChange: function (event) {
          if (!window.YT || !window.YT.PlayerState || state.useLocalAudio) return;
          if (event.data === window.YT.PlayerState.PLAYING) {
            renderToggleUI(true);
            detachUnlockListeners();
          } else if (event.data === window.YT.PlayerState.ENDED) {
            if (state.wantPlaying && !state.userMuted) {
              startInPagePlayback(false);
            } else {
              renderToggleUI(false);
            }
          } else if (
            event.data === window.YT.PlayerState.PAUSED ||
            event.data === window.YT.PlayerState.CUED
          ) {
            renderToggleUI(false);
          }
        },
        onError: function () {
          switchToLocalFallback();
        }
      }
    });
  }

  function loadYouTubeApi() {
    if (state.useLocalAudio || !hostEl) return;

    if (!hostEl.getAttribute("src")) {
      hostEl.setAttribute("src", buildEmbedUrl(true));
    }

    if (window.YT && window.YT.Player) {
      attachYouTubePlayer();
      return;
    }

    var prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = function () {
      if (typeof prevReady === "function") {
        try {
          prevReady();
        } catch (_) {
          // Ignore prior callback errors
        }
      }
      attachYouTubePlayer();
    };

    var tag = document.createElement("script");
    tag.src = "https://www.youtube.com/iframe_api";
    tag.async = true;
    tag.onerror = function () {
      switchToLocalFallback();
    };
    document.head.appendChild(tag);
  }

  /* --------------------------------------------------------------------------
     Unified Play / Pause Orchestration
     -------------------------------------------------------------------------- */
  function startInPagePlayback(fromDirectClick) {
    state.userMuted = false;
    state.wantPlaying = true;

    if (state.useLocalAudio) {
      startLocalAudio();
      return;
    }

    if (fromDirectClick) {
      renderToggleUI(true);
    }

    var currentSrc = hostEl.getAttribute("src") || "";
    if (!currentSrc || (fromDirectClick && !state.apiReady)) {
      hostEl.setAttribute("src", buildEmbedUrl(true));
    }

    if (state.player && state.apiReady) {
      try {
        if (typeof state.player.unMute === "function") state.player.unMute();
        if (typeof state.player.setVolume === "function") state.player.setVolume(75);
        if (typeof state.player.playVideo === "function") state.player.playVideo();
      } catch (_) {
        postCommand("unMute");
        postCommand("setVolume", [75]);
        postCommand("playVideo");
      }
    } else {
      postCommand("unMute");
      postCommand("setVolume", [75]);
      postCommand("playVideo");
    }
  }

  function pauseInPagePlayback(byUser) {
    if (byUser) state.userMuted = true;
    state.wantPlaying = false;

    if (state.useLocalAudio) {
      pauseLocalAudio();
      return;
    }

    renderToggleUI(false);
    if (state.player && state.apiReady) {
      try {
        state.player.pauseVideo();
      } catch (_) {
        postCommand("pauseVideo");
      }
    } else {
      postCommand("pauseVideo");
    }
  }

  toggleBtn.addEventListener("click", function () {
    if (state.isPlaying) {
      pauseInPagePlayback(true);
      showMusicToast("Music turned off");
    } else {
      startInPagePlayback(true);
      showMusicToast("Music turned on");
    }
  });

  function onFirstGesture(event) {
    if (event && event.target && toggleBtn.contains(event.target)) return;
    if (state.userMuted || state.isPlaying) {
      detachUnlockListeners();
      return;
    }
    startInPagePlayback(false);
  }

  unlockEvents.forEach(function (ev) {
    window.addEventListener(ev, onFirstGesture, { passive: true });
  });

  renderToggleUI(false);
  if (state.useLocalAudio) {
    startLocalAudio();
    window.addEventListener("load", function () {
      if (state.wantPlaying && !state.userMuted && !state.isPlaying) {
        startLocalAudio();
      }
    });
  } else {
    loadYouTubeApi();
  }
})();
