import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { ChevronLeft, Play, Pause, Shuffle, Disc3 } from "lucide-react";

import ActiveTrackIndicator from "../components/ActiveTrackIndicator";
import SparkleLoader from "../components/SparkleLoader";
import { usePlayer } from "../store/playerStore";
import { shuffled } from "../utils/shuffle";
import { isSameTrack } from "../utils/trackUtils";
import { getSonariAlbum } from "../services/musicService";

import "./Album.css";

function formatDuration(ms) {
  if (!ms) return "";

  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);

  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}

function formatTotal(ms) {
  const minutes = Math.round(ms / 60000);

  return minutes > 0 ? `${minutes} min` : "";
}

function Album() {
  const { albumId } = useParams();
  const navigate = useNavigate();

  const play = usePlayer((state) => state.play);
  const togglePlay = usePlayer((state) => state.togglePlay);
  const currentSong = usePlayer((state) => state.song);
  const isPlaying = usePlayer((state) => state.isPlaying);

  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();

    setIsLoading(true);
    setData(null);

    getSonariAlbum(albumId, { signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return;

        setData(result);
        setIsLoading(false);
      })
      .catch((error) => {
        if (error.name === "AbortError") return;

        setIsLoading(false);
      });

    return () => controller.abort();
  }, [albumId]);

  const album = data?.album;
  const tracks = data?.tracks ?? [];

  const totalMs = tracks.reduce(
    (sum, track) => sum + (track.durationMs || 0),
    0
  );

  const isAlbumActive = tracks.some((track) =>
    isSameTrack(track, currentSong)
  );
  const isAlbumPlaying = isAlbumActive && isPlaying;

  const year = album?.releaseDate
    ? new Date(album.releaseDate).getFullYear()
    : "";

  function handleTrack(track) {
    if (isSameTrack(track, currentSong)) {
      togglePlay();
      return;
    }

    // The rest of the album becomes the queue.
    play(track, tracks);
  }

  function handlePlayAlbum() {
    if (isAlbumActive) {
      togglePlay();
      return;
    }

    play(tracks[0], tracks);
  }

  function handleShuffle() {
    const order = shuffled(tracks);

    play(order[0], order);
  }

  if (isLoading) {
    return (
      <main className="album-page">
        <SparkleLoader label="Loading album" />
      </main>
    );
  }

  if (!album) {
    return (
      <main className="album-page">
        <button
          className="album-back"
          type="button"
          onClick={() => navigate(-1)}
        >
          <ChevronLeft size={22} /> Back
        </button>

        <p className="album-empty">We couldn't load this album.</p>
      </main>
    );
  }

  return (
    <main className="album-page">
      <button
        className="album-back"
        type="button"
        onClick={() => navigate(-1)}
        aria-label="Go back"
      >
        <ChevronLeft size={22} /> Back
      </button>

      <header className="album-header">
        <div className="album-art">
          {album.image ? (
            <img src={album.image} alt={`${album.title} cover`} />
          ) : (
            <Disc3 size={48} />
          )}
        </div>

        <div className="album-info">
          <h1>{album.title}</h1>

          <button
            className="album-artist-link"
            type="button"
            onClick={() =>
              album.artistId &&
              navigate(`/artist/${encodeURIComponent(album.artistId)}`)
            }
          >
            {album.artist}
          </button>

          <p className="album-meta">
            {[year, `${tracks.length} songs`, formatTotal(totalMs)]
              .filter(Boolean)
              .join(" · ")}
          </p>

          <div className="album-actions">
            <button
              className="album-play"
              type="button"
              disabled={!tracks.length}
              onClick={handlePlayAlbum}
              aria-label={isAlbumPlaying ? "Pause album" : "Play album"}
            >
              {isAlbumPlaying ? (
                <Pause size={24} fill="currentColor" />
              ) : (
                <Play size={24} fill="currentColor" />
              )}
            </button>

            <button
              className="album-shuffle"
              type="button"
              disabled={!tracks.length}
              onClick={handleShuffle}
            >
              <Shuffle size={18} />
              Shuffle
            </button>
          </div>
        </div>
      </header>

      <div className="album-tracks">
        {tracks.map((track, index) => {
          const active = isSameTrack(track, currentSong);

          return (
            <button
              key={track.id}
              type="button"
              className={`album-track${active ? " is-active" : ""}`}
              onClick={() => handleTrack(track)}
            >
              <span className="album-track-number">
                {active ? (
                  <ActiveTrackIndicator isPlaying={isPlaying} />
                ) : (
                  index + 1
                )}
              </span>

              <span className="album-track-title">{track.title}</span>

              <span className="album-track-duration">
                {formatDuration(track.durationMs)}
              </span>
            </button>
          );
        })}
      </div>
    </main>
  );
}

export default Album;