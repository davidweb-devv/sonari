import { useCallback, useEffect, useRef, useState } from "react";
import { usePlayer } from "../store/playerStore";
import {
  clearCachedStream,
  getCachedStream,
  markVideoBlocked,
  resolveTrackStream,
} from "../services/streamResolver";
import YouTubePlayerBridge from "./YoutubePlayerBridge";

function createSessionId(song) {
  return song
    ? `${song.id}-${Date.now()}-${Math.random().toString(36).slice(2)}`
    : null;
}

function normalizeStreamResult(result, song) {
  if (!result && song?.previewUrl) {
    return { kind: "audio", url: song.previewUrl };
  }
  if (typeof result === "string") {
    return { kind: "audio", url: result };
  }
  if (result?.kind === "youtube" && result?.videoId) {
    return { kind: "youtube", videoId: result.videoId, matched: result.matched, };
  }
  if (result?.kind === "audio" && result?.url) {
    return { kind: "audio", url: result.url };
  }
  if (song?.previewUrl) {
    return { kind: "audio", url: song.previewUrl };
  }
  return null;
}

export default function AudioEngine() {
  const audioRef = useRef(null);
  const ytPlayerRef = useRef(null);
  const resolveTokenRef = useRef(0);
  const ytRetriesRef = useRef(0);

  const [resolvedStream, setResolvedStream] = useState(null);
  const [ytSeekTarget, setYtSeekTarget] = useState(null);

  const listenedSecondsRef = useRef(0);
  const lastCurrentTimeRef = useRef(null);
  const countedRef = useRef(false);
  const sessionIdRef = useRef(null);
  const lastSavedSecondRef = useRef(0);

  const song = usePlayer((state) => state.song);
  const isPlaying = usePlayer((state) => state.isPlaying);
  const volume = usePlayer((state) => state.volume);
  const isMuted = usePlayer((state) => state.isMuted);
  const seekTo = usePlayer((state) => state.seekTo);

  const clearSeek = usePlayer((state) => state.clearSeek);
  const setTime = usePlayer((state) => state.setTime);
  const setStatus = usePlayer((state) => state.setStatus);
  const handleEnded = usePlayer((state) => state.handleEnded);

  const isYouTube = resolvedStream?.kind === "youtube" && Boolean(resolvedStream?.videoId);
  const audioSrc = resolvedStream?.kind === "audio" ? resolvedStream.url : null;
  const hasPlayableSource = Boolean(isYouTube || audioSrc || song?.previewUrl);

  // Save the latest duration to the existing listening event.
  const saveListeningDuration = useCallback(() => {
    const sessionId = sessionIdRef.current;

    if (!sessionId || !countedRef.current) return;

    const seconds = listenedSecondsRef.current;

    usePlayer.setState((state) => {
      const events = state.listeningEvents || [];

      const exists = events.some((event) => event.sessionId === sessionId);

      if (!exists) return state;

      return {
        listeningEvents: events.map((event) =>
          event.sessionId === sessionId
            ? {
                ...event,
                listenedSeconds: seconds,
              }
            : event
        ),
      };
    });

    lastSavedSecondRef.current = Math.floor(seconds);
  }, []);

  // Shared progress tracker for both <audio> and YouTube IFrame playback.
  const trackProgressSample = useCallback(
    (currentTime, duration, activePlaying) => {
      if (
        !activePlaying ||
        !Number.isFinite(currentTime) ||
        currentTime < 0
      ) {
        return;
      }

      const previousTime = lastCurrentTimeRef.current;
      lastCurrentTimeRef.current = currentTime;

      if (previousTime === null) return;

      const difference = currentTime - previousTime;

      // Ignore seeking and unexpected timeline jumps.
      if (difference <= 0 || difference > 2.5) return;

      listenedSecondsRef.current += difference;

      const threshold =
        Number.isFinite(duration) && duration > 0
          ? Math.min(30, duration / 2)
          : 15;

      // Qualify the play only once.
      if (!countedRef.current && listenedSecondsRef.current >= threshold) {
        const currentSong = usePlayer.getState().song;
        const sessionId = sessionIdRef.current;

        if (!currentSong || !sessionId) return;

        const recordListening = usePlayer.getState().recordListening;

        if (typeof recordListening === "function") {
          recordListening(currentSong, sessionId, listenedSecondsRef.current);

          countedRef.current = true;
          saveListeningDuration();
        }
      }

      // Continue saving actual listening time after qualification.
      if (countedRef.current) {
        const currentWholeSecond = Math.floor(listenedSecondsRef.current);

        if (currentWholeSecond > lastSavedSecondRef.current) {
          saveListeningDuration();
        }
      }
    },
    [saveListeningDuration]
  );

  // Resolve full track stream when song changes.
  useEffect(() => {
    saveListeningDuration();

    listenedSecondsRef.current = 0;
    lastCurrentTimeRef.current = null;
    countedRef.current = false;
    ytRetriesRef.current = 0;
    lastSavedSecondRef.current = 0;
    setYtSeekTarget(null);
    sessionIdRef.current = createSessionId(song);

    const token = ++resolveTokenRef.current;

    if (!song) {
      setResolvedStream(null);
      return () => {
        saveListeningDuration();
      };
    }

        // Played before? Use the remembered answer in the same render.
    const cached = getCachedStream(song);

    if (cached) {
      setResolvedStream(normalizeStreamResult(cached, song));

      return () => {
        saveListeningDuration();
      };
    }

    setResolvedStream(null);
    setStatus("loading");

    resolveTrackStream(song)
      .then((result) => {
        if (resolveTokenRef.current !== token) return;
        setResolvedStream(normalizeStreamResult(result, song));
      })
      .catch(() => {
        if (resolveTokenRef.current !== token) return;
        setResolvedStream(
          song.previewUrl ? { kind: "audio", url: song.previewUrl } : null
        );
      });

    return () => {
      saveListeningDuration();
    };
  }, [song?.id, song?.qid, song?.previewUrl, setStatus, saveListeningDuration]);

  // Synchronize HTML5 <audio> volume.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !hasPlayableSource) return;

    audio.volume = Math.max(0, Math.min(1, volume ?? 1));
    audio.muted = Boolean(isMuted);
      }, [hasPlayableSource, audioSrc, song?.id, song?.qid, volume, isMuted]);

  // Start or pause HTML5 <audio> playback once an audio source is ready.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !audioSrc) return;

    if (!isPlaying) {
      audio.pause();
      lastCurrentTimeRef.current = null;
      return;
    }

       audio.play().catch((error) => {
      // AbortError just means the song changed while it was loading.
      if (error.name === "AbortError") return;

      console.warn("Playback could not start:", error);
      setStatus("error");
    });
  }, [song?.id, song?.qid, audioSrc, isPlaying, setStatus]);

  // Continuously track HTML5 <audio> playback.
  useEffect(() => {
    const audio = audioRef.current;

    if (!audio || !audioSrc || !isPlaying) return;

    let animationFrame;

    function updateProgress() {
      if (!audio.paused && !audio.ended) {
        setTime(audio.currentTime, audio.duration);
        trackProgressSample(audio.currentTime, audio.duration, true);
      }

      animationFrame = requestAnimationFrame(updateProgress);
    }

    animationFrame = requestAnimationFrame(updateProgress);

    return () => cancelAnimationFrame(animationFrame);
  }, [audioSrc, isPlaying, song?.id, song?.qid, setTime, trackProgressSample]);

  // Handle seeking for HTML5 <audio> and YouTube players.
  useEffect(() => {
    if (seekTo == null || !resolvedStream) return;

    if (isYouTube) {
      const duration = ytPlayerRef.current?.getDuration?.() || 0;
      const clamped =
        duration > 0 ? Math.max(0, Math.min(seekTo, duration)) : Math.max(0, seekTo);
      setYtSeekTarget(clamped);
      lastCurrentTimeRef.current = clamped;
      setTime(clamped, duration || undefined);
      clearSeek();
      return;
    }

    const audio = audioRef.current;
    if (!audio || !audioSrc) return;

    const seek = () => {
      const maxTime = Number.isFinite(audio.duration) ? audio.duration : 0;

      audio.currentTime = Math.max(0, Math.min(seekTo, maxTime));

      lastCurrentTimeRef.current = audio.currentTime;

      setTime(audio.currentTime, audio.duration);
      clearSeek();
    };

    if (audio.readyState >= 1) {
      seek();
    } else {
      audio.addEventListener("loadedmetadata", seek, {
        once: true,
      });

      return () => {
        audio.removeEventListener("loadedmetadata", seek);
      };
    }
  }, [
    seekTo,
    resolvedStream,
    isYouTube,
    audioSrc,
    song?.id,
    song?.qid,
    clearSeek,
    setTime,
  ]);

  const triggerTrackEndOrRepeat = useCallback(() => {
    saveListeningDuration();

    if (usePlayer.getState().repeat === "one") {
      listenedSecondsRef.current = 0;
      countedRef.current = false;
      lastCurrentTimeRef.current = 0;
      lastSavedSecondRef.current = 0;
      sessionIdRef.current = createSessionId(usePlayer.getState().song);

      if (isYouTube && ytPlayerRef.current) {
        ytPlayerRef.current.seekTo?.(0, true);
        ytPlayerRef.current.playVideo?.();
        setTime(0, ytPlayerRef.current.getDuration?.() || undefined);
        return;
      }

      const audio = audioRef.current;
      if (!audio) return;

      audio.currentTime = 0;
      audio.play().catch((error) => {
        console.warn("Repeat playback could not start:", error);
        setStatus("error");
      });
    } else {
      handleEnded();
    }
  }, [saveListeningDuration, isYouTube, setTime, setStatus, handleEnded]);

  if (!song) return null;

  const effectiveVolume = isMuted ? 0 : Math.max(0, Math.min(1, volume ?? 1));

  return (
    <>
      <YouTubePlayerBridge
        videoId={isYouTube ? resolvedStream.videoId : null}
        isPlaying={isPlaying}
        volume={effectiveVolume}
        seekToSec={ytSeekTarget}
        onReady={(player) => {
          ytPlayerRef.current = player;
          const duration = player.getDuration?.() || 0;
          if (duration > 0) {
            setTime(0, duration);
          }
        }}
        onStateChange={(state) => {
          // YT.PlayerState: PLAYING = 1, PAUSED = 2, BUFFERING = 3
          if (state === 1) {
            lastCurrentTimeRef.current =
              ytPlayerRef.current?.getCurrentTime?.() ??
              lastCurrentTimeRef.current;
            setStatus("playing");
          } else if (state === 2) {
            lastCurrentTimeRef.current = null;
            saveListeningDuration();
            setStatus("paused");
          } else if (state === 3) {
            setStatus("loading");
          }
        }}
        onTimeUpdate={(currentTime) => {
          const duration = ytPlayerRef.current?.getDuration?.() || 0;
          setTime(currentTime, duration || undefined);
          trackProgressSample(currentTime, duration, isPlaying);
        }}
        onDurationChange={(duration) => {
          const currentTime = ytPlayerRef.current?.getCurrentTime?.() || 0;
          setTime(currentTime, duration);
        }}
        onEnded={triggerTrackEndOrRepeat}
         onError={(code) => {
          console.warn("YouTube player error:", code, resolvedStream?.matched);

          const failedId = resolvedStream?.videoId;

          // No YouTube video is active, so this is a late echo from the
          // previous song. Ignore it.
          if (!failedId) return;

          // 100 = removed, 101 and 150 = the owner blocks embedding.
          // These will never work here, so remember that for good.
          if (code === 100 || code === 101 || code === 150) {
            markVideoBlocked(failedId);
          }

          clearCachedStream(song);

          // Try the next-best match before giving up.
          if (ytRetriesRef.current < 3) {
            ytRetriesRef.current += 1;

            const token = ++resolveTokenRef.current;

            setResolvedStream(null);

             resolveTrackStream(song, { forceRefresh: true, embeddableOnly: true })
              .then((result) => {
                if (resolveTokenRef.current !== token) return;

                const next = normalizeStreamResult(result, song);
                setResolvedStream(next);
                if (!next) setStatus("error");
              })
              .catch(() => {
                if (resolveTokenRef.current !== token) return;

                setResolvedStream(
                  song.previewUrl
                    ? { kind: "audio", url: song.previewUrl }
                    : null
                );
              });

            return;
          }

          if (song.previewUrl) {
            setResolvedStream({ kind: "audio", url: song.previewUrl });
            return;
          }

          setStatus("error");
        }}
      />

      {audioSrc && (
        <audio
          key={`${song.qid || song.id}-${audioSrc}`}
          ref={audioRef}
          src={audioSrc}
          preload="auto"
          onLoadedMetadata={(event) => {
            setTime(event.currentTarget.currentTime, event.currentTarget.duration);
          }}
          onTimeUpdate={(event) => {
            const audio = event.currentTarget;
            setTime(audio.currentTime, audio.duration);
            trackProgressSample(audio.currentTime, audio.duration, !audio.paused);
          }}
          onSeeking={(event) => {
            lastCurrentTimeRef.current = event.currentTarget.currentTime;
          }}
          onSeeked={(event) => {
            lastCurrentTimeRef.current = event.currentTarget.currentTime;
          }}
          onPlay={(event) => {
            lastCurrentTimeRef.current = event.currentTarget.currentTime;
            setStatus("playing");
          }}
          onPause={() => {
            lastCurrentTimeRef.current = null;
            saveListeningDuration();

            if (!audioRef.current?.ended) {
              setStatus("paused");
            }
          }}
          onEnded={triggerTrackEndOrRepeat}
          onError={async () => {
            clearCachedStream(song);

            if (song.previewUrl && audioSrc !== song.previewUrl) {
              setResolvedStream({ kind: "audio", url: song.previewUrl });
              return;
            }

            setStatus("error");
          }}
        />
      )}
    </>
  );
}