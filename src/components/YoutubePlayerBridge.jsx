import { useEffect, useRef } from "react";

let ytApiPromise = null;

function loadYouTubeIframeAPI() {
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

  useEffect(() => {
    let cancelled = false;

    loadYouTubeIframeAPI().then((YT) => {
      if (cancelled || !containerRef.current || playerRef.current) return;

      playerRef.current = new YT.Player(containerRef.current, {
        height: "1",
        width: "1",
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
    if (!player || !isPlayerReadyRef.current || !videoId) return;

    if (isPlaying) {
      player.loadVideoById(videoId);
    } else {
      player.cueVideoById(videoId);
    }
  }, [videoId]);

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
        width: "1px",
        height: "1px",
        opacity: 0,
        pointerEvents: "none",
        overflow: "hidden",
        bottom: 0,
        right: 0,
      }}
    >
      <div ref={containerRef} />
    </div>
  );
}