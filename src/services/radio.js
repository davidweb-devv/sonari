import { usePlayer } from "../store/playerStore";
import { useSettings } from "../store/settingsStore";
import { getRelatedTracks } from "./musicService";

let lastFilledFor = null;

async function fillRelated(song) {
  try {
    const { played, upNext } = usePlayer.getState();

    const related = await getRelatedTracks(song, {
      exclude: [...played, ...upNext],
    });

    // The request takes a moment. If you've moved to another song
    // since, these results are stale, so drop them.
    const now = usePlayer.getState();
    if (now.song?.qid !== song.qid) return;

    now.appendToUpNext(related);
  } catch (error) {
    if (error.name !== "AbortError") {
      console.error("Related songs failed:", error);
    }
  }
}

// Whenever a song is playing with nothing queued after it,
// fetch related songs (if Autoplay is on).
export function startAutoRadio() {
  return usePlayer.subscribe((state) => {
    const { song, upNext, isPlaying } = state;

    if (!song || !isPlaying || upNext.length > 0) return;
    if (!useSettings.getState().autoplay) return;

    // Only try once per play, so a failed fetch can't loop.
    if (lastFilledFor === song.qid) return;
    lastFilledFor = song.qid;

    fillRelated(song);
  });
}