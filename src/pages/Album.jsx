import { useEffect, useMemo, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  ChevronLeft,
  Play,
  Pause,
  Shuffle,
  Disc3,
  Heart,
  Check,
  CalendarDays,
  Clock3,
  Music2,
} from "lucide-react";

import ActiveTrackIndicator from "../components/ActiveTrackIndicator";
import SparkleLoader from "../components/SparkleLoader";
import { usePlayer } from "../store/playerStore";
import { useLibrary } from "../store/libraryStore";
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

  const savedAlbums = useLibrary((state) => state.savedAlbums);
  const toggleSaveAlbum = useLibrary(
    (state) => state.toggleSaveAlbum
  );

  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    async function loadAlbum() {
      setIsLoading(true);
      setHasError(false);
      setData(null);

      try {
        const result = await getSonariAlbum(albumId, {
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        if (!result?.album) {
          setHasError(true);
        } else {
          setData(result);
        }
      } catch (error) {
        if (error.name !== "AbortError") {
          console.error("Album page failed to load:", error);
          setHasError(true);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    }

    loadAlbum();

    return () => controller.abort();
  }, [albumId]);

  const album = data?.album;
  const tracks = data?.tracks ?? [];

  const isSaved = savedAlbums.some(
    (item) => String(item.id) === String(album?.id)
  );

  const totalMs = useMemo(
    () =>
      tracks.reduce(
        (sum, track) => sum + (track.durationMs || 0),
        0
      ),
    [tracks]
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

    play(track, tracks);
  }

  function handlePlayAlbum() {
    if (!tracks.length) return;

    if (isAlbumActive) {
      togglePlay();
      return;
    }

    play(tracks[0], tracks);
  }

  function handleShuffle() {
    if (!tracks.length) return;

    const order = shuffled(tracks);
    play(order[0], order);
  }

  function handleSaveAlbum() {
    if (!album) return;

    toggleSaveAlbum(album);
  }

  if (isLoading) {
    return (
      <main className="album-page">
        <SparkleLoader label="Loading album" />
      </main>
    );
  }

  if (hasError || !album) {
    return (
      <main className="album-page">
        <button
          className="album-back"
          type="button"
          onClick={() => navigate(-1)}
        >
          <ChevronLeft size={22} />
          Back
        </button>

        <div className="album-empty-state">
          <Disc3 size={38} />
          <h2>Album unavailable</h2>
          <p>We couldn't load this album right now.</p>

          <button
            type="button"
            className="album-shuffle"
            onClick={() => navigate("/search")}
          >
            Explore music
          </button>
        </div>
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
        <ChevronLeft size={22} />
        Back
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
          <span className="album-kind-label">
            {album.collectionType || "Album"}
          </span>

          <h1>{album.title}</h1>

          <button
            className="album-artist-link"
            type="button"
            disabled={!album.artistId}
            onClick={() => {
              if (album.artistId) {
                navigate(
                  `/artist/${encodeURIComponent(album.artistId)}`
                );
              }
            }}
          >
            {album.artist}
          </button>

          <p className="album-meta">
            {[
              year,
              `${tracks.length} ${tracks.length === 1 ? "song" : "songs"}`,
              formatTotal(totalMs),
              album.genre,
            ]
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

            <button
              className={`album-save${isSaved ? " is-saved" : ""}`}
              type="button"
              onClick={handleSaveAlbum}
              aria-pressed={isSaved}
            >
              {isSaved ? (
                <Check size={18} />
              ) : (
                <Heart size={18} />
              )}
              {isSaved ? "In your library" : "Save album"}
            </button>
          </div>
        </div>
      </header>

      <section className="album-track-section">
        <div className="album-track-heading">
          <div>
            <h2>Tracklist</h2>
            <p>{tracks.length} tracks in this release</p>
          </div>

          <span>
            <Clock3 size={15} />
            Duration
          </span>
        </div>

        {tracks.length === 0 ? (
          <div className="album-empty-state">
            <Music2 size={32} />
            <p>No tracklist is available for this album.</p>
          </div>
        ) : (
          <div className="album-tracks">
            {tracks.map((track, index) => {
              const active = isSameTrack(track, currentSong);

              return (
                <button
                  key={track.id || `${track.title}-${index}`}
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

                  <span className="album-track-title">
                    {track.title}
                  </span>

                  <span className="album-track-duration">
                    {formatDuration(track.durationMs)}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}

export default Album;