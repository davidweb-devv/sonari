import { useEffect, useRef, useState } from "react";
import {
  Play,
  Pause,
  SkipForward,
  SkipBack,
  Volume2,
  VolumeX,
  Maximize2,
} from "lucide-react";
import { usePlayer } from "../store/playerStore";

function MiniScrollingTitle({ title }) {
  const containerRef = useRef(null);
  const textRef = useRef(null);
  const [shouldScroll, setShouldScroll] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    const text = textRef.current;

    if (!container || !text) return;

    const checkOverflow = () => {
      const needsScrolling =
        text.scrollWidth > container.clientWidth + 1;

      container.style.setProperty(
        "--mini-title-distance",
        `${text.scrollWidth + 32}px`
      );

      setShouldScroll(needsScrolling);
    };

    checkOverflow();

    const observer = new ResizeObserver(checkOverflow);
    observer.observe(container);
    observer.observe(text);

    return () => observer.disconnect();
  }, [title]);

  return (
    <div
      ref={containerRef}
      className={`mini-title-window${
        shouldScroll ? " is-scrolling" : ""
      }`}
      title={title}
    >
      <div className="mini-title-track">
        <h4 ref={textRef} className="mini-title-text">
          {title}
        </h4>

        {shouldScroll && (
          <h4 className="mini-title-text" aria-hidden="true">
            {title}
          </h4>
        )}
      </div>
    </div>
  );
}

function formatTime(seconds) {
  const safe = Math.max(0, Math.floor(seconds || 0));

  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(
    2,
    "0"
  )}`;
}

export default function MiniPlayer() {
  const song = usePlayer((state) => state.song);
  const isPlaying = usePlayer((state) => state.isPlaying);
  const status = usePlayer((state) => state.status);
  const currentTime = usePlayer((state) => state.currentTime);
  const duration = usePlayer((state) => state.duration);
  const volume = usePlayer((state) => state.volume);
  const isMuted = usePlayer((state) => state.isMuted);

  const togglePlay = usePlayer((state) => state.togglePlay);
  const next = usePlayer((state) => state.next);
  const previous = usePlayer((state) => state.previous);
  const seek = usePlayer((state) => state.seek);
  const setVolume = usePlayer((state) => state.setVolume);
  const toggleMute = usePlayer((state) => state.toggleMute);
  const openFull = usePlayer((state) => state.openFull);

  if (!song) return null;

  const artistText =
    status === "unavailable"
      ? "Preview unavailable"
      : song.artist;

  return (
    <div
  className="mini-player"
  aria-label="Now playing"
  style={{
    "--mini-art": `url("${song.image}")`,
  }}
>
      <button
        type="button"
        className="mini-open"
        onClick={openFull}
        aria-label={`Open player for ${song.title}`}
      >
        <img src={song.image} alt="" />

        <div className="mini-info">
          <MiniScrollingTitle title={song.title} />
          <p>{artistText}</p>
        </div>
      </button>

      <div className="mini-desktop-center">
  <div className="mini-desktop-controls">
    <button
      type="button"
      onClick={previous}
      aria-label="Previous song"
    >
      <SkipBack size={17} fill="currentColor" />
    </button>

    <button
      type="button"
      className="mini-desktop-play"
      onClick={togglePlay}
      aria-label={isPlaying ? "Pause" : "Play"}
    >
      {isPlaying ? (
        <Pause size={18} fill="currentColor" />
      ) : (
        <Play size={18} fill="currentColor" />
      )}
    </button>

    <button
      type="button"
      onClick={next}
      aria-label="Next song"
    >
      <SkipForward size={17} fill="currentColor" />
    </button>
  </div>

  <div className="mini-desktop-seek">
    <span>{formatTime(currentTime)}</span>
    <input
      aria-label="Seek"
      type="range"
      min="0"
      max={duration || 0}
      step="1"
      value={Math.min(currentTime, duration || 0)}
      disabled={!duration}
      onChange={(event) => seek(Number(event.target.value))}
    />
    <span>{formatTime(duration)}</span>
  </div>
</div>

      <div className="mini-desktop-actions">
        <button
          type="button"
          onClick={toggleMute}
          aria-label={isMuted ? "Unmute" : "Mute"}
        >
          {isMuted || volume === 0 ? (
            <VolumeX size={18} />
          ) : (
            <Volume2 size={18} />
          )}
        </button>

        <input
          className="mini-volume"
          aria-label="Volume"
          type="range"
          min="0"
          max="1"
          step="0.01"
          value={isMuted ? 0 : volume}
          onChange={(event) =>
            setVolume(Number(event.target.value))
          }
        />

        <button
          type="button"
          onClick={openFull}
          aria-label="Expand player"
          title="Expand player"
        >
          <Maximize2 size={17} />
        </button>
      </div>

      <div className="mini-mobile-controls">
        <button
          type="button"
          onClick={togglePlay}
          aria-label={isPlaying ? "Pause" : "Play"}
        >
          {isPlaying ? (
            <Pause size={20} fill="currentColor" />
          ) : (
            <Play size={20} fill="currentColor" />
          )}
        </button>

        <button
          type="button"
          onClick={next}
          aria-label="Next song"
        >
          <SkipForward size={20} fill="currentColor" />
        </button>
      </div>
    </div>
  );
}