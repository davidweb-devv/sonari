import { Play, Pause } from "lucide-react";

export default function PlayPauseIcon({ isPlaying, size = 24 }) {
  return (
    <span
      className={`pp-icon${isPlaying ? " is-playing" : ""}`}
      style={{ width: size, height: size }}
    >
      <Pause className="pp-pause" size={size} fill="currentColor" />
      <Play className="pp-play" size={size} fill="currentColor" />
    </span>
  );
}