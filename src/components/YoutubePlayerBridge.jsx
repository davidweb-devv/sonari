import { useEffect, useRef } from "react";

let ytApiPromise = null;

export function loadYouTubeIframeAPI() {
  if (window.YT && typeof window.YT.Player === "function") {
    return Promise.resolve(window.YT);
  }

  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve) => {
    const existingScript = document.querySelector(
      'script[src="https://www.youtube.com/iframe_api"]'
    );

    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof prevReady === "function") prevReady();
      resolve(window.YT);
    };

    if (!existingScript) {
      const tag = document.createElement("script");
      tag.src = "https://www.youtube.com/iframe_api";
      tag.async = true;
      document.body.appendChild(tag);
    }
  });

  return ytApiPromise;
}

function applyVolume(player, volume) {
  try {
    player.setVolume(Math.round(Math.max(0, Math.min(1, volume)) * 100));
  } catch {
    // player isn't ready yet
  }
}

export default function YouTubePlayerBridge({
  videoId,
  isPlaying,
  volume = 1,
  seekToSec = null,
  onReady,
  onStateChange,
  onTimeUpdate,
  onDurationChange,
  onEnded,
  onError,
}) {
  const containerRef = useRef(null);
  const playerRef = useRef(null);
  const isPlayerReadyRef = useRef(false);
  const latestPropsRef = useRef({
    videoId,
    isPlaying,
    volume,
    onReady,
    onStateChange,
    onTimeUpdate,
    onDurationChange,
    onEnded,
    onError,
  });

  latestPropsRef.current = {
    videoId,
    isPlaying,
    volume,
    onReady,
    onStateChange,
    onTimeUpdate,
    onDurationChange,
    onEnded,
    onError,
  };

  // Create the player once
  useEffect(() => {
    let cancelled = false;

    loadYouTubeIframeAPI().then((YT) => {
      if (cancelled || !containerRef.current || playerRef.current) return;

      playerRef.current = new YT.Player(containerRef.current, {
        height: "200",
        width: "200",
        videoId: latestPropsRef.current.videoId || "",
        playerVars: {
          autoplay: latestPropsRef.current.isPlaying ? 1 : 0,
          controls: 0,
          disablekb: 1,
          fs: 0,
          iv_load_policy: 3,
          modestbranding: 1,
          playsinline: 1,
          rel: 0,
        },
        events: {
          onReady: (event) => {
            isPlayerReadyRef.current = true;
            const volPercent = Math.round(
              Math.max(0, Math.min(1, latestPropsRef.current.volume)) * 100
            );
            event.target.setVolume(volPercent);

            if (latestPropsRef.current.videoId) {
              if (latestPropsRef.current.isPlaying) {
                event.target.loadVideoById(latestPropsRef.current.videoId);
              } else {
                event.target.cueVideoById(latestPropsRef.current.videoId);
              }
            }

            latestPropsRef.current.onReady?.(event.target);
          },
          onStateChange: (event) => {
            const state = event.data;
                        // YouTube can reset its volume to 100 when a new video loads.
            // 1 = playing, 3 = buffering, 5 = cued
            if (state === 1 || state === 3 || state === 5) {
              applyVolume(event.target, latestPropsRef.current.volume);
            }
            latestPropsRef.current.onStateChange?.(state);

            const duration = event.target.getDuration?.() || 0;
            if (duration > 0) {
              latestPropsRef.current.onDurationChange?.(duration);
            }

            // YT.PlayerState.ENDED === 0
            if (state === 0) {
              latestPropsRef.current.onEnded?.();
            }
          },
          onError: (event) => {
            latestPropsRef.current.onError?.(event.data);
          },
        },
      });
    });

    return () => {
      cancelled = true;
      if (playerRef.current && typeof playerRef.current.destroy === "function") {
        playerRef.current.destroy();
        playerRef.current = null;
        isPlayerReadyRef.current = false;
      }
    };
  }, []);

  // Load or cue new video when videoId changes
  useEffect(() => {
    const player = playerRef.current;
    if (!player || !isPlayerReadyRef.current) return;

    // Song changed and the new one isn't resolved yet: stop the old audio
    if (!videoId) {
      try {
        player.stopVideo();
      } catch {
        // ignore
      }
      return;
    }

        if (isPlaying) {
      player.loadVideoById(videoId);
    } else {
      player.cueVideoById(videoId);
    }

    applyVolume(player, latestPropsRef.current.volume);
  }, [videoId]);

  // Phones block play() that isn't triggered by a tap. If the song is loaded
  // but not playing, the next tap anywhere gives the browser the permission it wants.
  useEffect(() => {
    function nudge() {
      const player = playerRef.current;
      const p = latestPropsRef.current;
      if (!player || !isPlayerReadyRef.current || !p.videoId || !p.isPlaying) {
        return;
      }

      try {
        const state = player.getPlayerState?.();
        // 1 = playing, 3 = buffering
        if (state !== 1 && state !== 3) player.playVideo();
      } catch {
        // ignore
      }
    }

    window.addEventListener("touchend", nudge, true);
    window.addEventListener("click", nudge, true);

    return () => {
      window.removeEventListener("touchend", nudge, true);
      window.removeEventListener("click", nudge, true);
    };
  }, []);

  // Sync play / pause state
  useEffect(() => {
    const player = playerRef.current;
    if (!player || !isPlayerReadyRef.current || !videoId) return;

    try {
      if (isPlaying) {
        player.playVideo();
      } else {
        player.pauseVideo();
      }
    } catch {
      // Ignore transient player state errors before media loads
    }
  }, [isPlaying, videoId]);

  // Sync volume (0..1 -> 0..100)
  useEffect(() => {
    const player = playerRef.current;
    if (!player || !isPlayerReadyRef.current) return;

    try {
      const volPercent = Math.round(Math.max(0, Math.min(1, volume)) * 100);
      player.setVolume(volPercent);
    } catch {
      // Ignore if player is still initializing
    }
  }, [volume]);

  // Handle seeking from UI
  useEffect(() => {
    const player = playerRef.current;
    if (
      !player ||
      !isPlayerReadyRef.current ||
      typeof seekToSec !== "number" ||
      Number.isNaN(seekToSec)
    ) {
      return;
    }

    try {
      player.seekTo(seekToSec, true);
    } catch {
      // Ignore seek errors before duration is ready
    }
  }, [seekToSec]);

  // Poll current playback time & duration smoothly while playing
  useEffect(() => {
    const interval = setInterval(() => {
      const player = playerRef.current;
      if (!player || !isPlayerReadyRef.current || !isPlaying) return;

      try {
        const currentTime = player.getCurrentTime?.() || 0;
        const duration = player.getDuration?.() || 0;
        latestPropsRef.current.onTimeUpdate?.(currentTime);
        if (duration > 0) {
          latestPropsRef.current.onDurationChange?.(duration);
        }
      } catch {
        // Ignore polling errors during track transitions
      }
    }, 500);

    return () => clearInterval(interval);
  }, [isPlaying]);

  return (
    <div
      aria-hidden="true"
      style={{
        position: "fixed",
        left: "-9999px",
        top: 0,
        width: "200px",
        height: "200px",
        pointerEvents: "none",
      }}
    >
      <div ref={containerRef} />
    </div>
  );
}