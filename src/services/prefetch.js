import { usePlayer } from "../store/playerStore";
import { resolveTrackStream } from "./streamResolver";

const PREFETCH_COUNT = 2;

let lastSignature = "";

// Looks up the next songs one at a time, so the Piped proxy isn't hammered.
async function prefetchSongs(songs) {
  for (const song of songs) {
    try {
      await resolveTrackStream(song);
    } catch {
      // A failed prefetch is fine. The real play will try again.
    }
  }
}

export function startPrefetch() {
  return usePlayer.subscribe((state) => {
    // Wait until the current song is actually playing, so we never
    // compete with its own lookup.
    if (state.status !== "playing") return;

    // Respect the browser's Data Saver setting.
    if (navigator.connection?.saveData) return;

    const upcoming = state.upNext.slice(0, PREFETCH_COUNT);
    const signature = upcoming.map((song) => song.qid).join("|");

    if (!signature || signature === lastSignature) return;

    lastSignature = signature;
    prefetchSongs(upcoming);
  });
}