import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  ChevronLeft,
  Play,
  Pause,
  Shuffle,
  Heart,
  ChevronRight,
  Check,
  Plus,
  Music2,
  Disc3,
  CalendarDays,
  Clock3,
} from "lucide-react";

import { usePlayer } from "../store/playerStore";
import { useArtistPhoto } from "../hooks/useArtistPhoto";
import { useLibrary } from "../store/libraryStore";
import { shuffled } from "../utils/shuffle";
import { isSameTrack } from "../utils/trackUtils";

import {
  getSonariArtist,
  getSonariArtistTracks,
  getSonariArtistAlbums,
  getSonariAlbum,
} from "../services/musicService";

import "./Artist.css";

function formatDuration(durationMs) {
  if (!durationMs) return "";

  const seconds = Math.floor(durationMs / 1000);
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;

  return `${minutes}:${String(remainingSeconds).padStart(2, "0")}`;
}

function getReleaseYear(date) {
  if (!date) return "";

  const year = new Date(date).getFullYear();

  return Number.isNaN(year) ? "" : year;
}

function Artist() {
  const { artistId } = useParams();
  const navigate = useNavigate();

  const play = usePlayer((state) => state.play);
  const togglePlay = usePlayer((state) => state.togglePlay);
  const currentSong = usePlayer((state) => state.song);
  const isPlaying = usePlayer((state) => state.isPlaying);

  const likedSongs = useLibrary((state) => state.likedSongs);
  const followedArtists = useLibrary((state) => state.followedArtists);
  const toggleFollowArtist = useLibrary(
    (state) => state.toggleFollowArtist
  );

  const [artist, setArtist] = useState(null);
  const [tracks, setTracks] = useState([]);
  const [albums, setAlbums] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeSection, setActiveSection] = useState("music");

  useEffect(() => {
    const controller = new AbortController();

    async function loadArtistPage() {
      setIsLoading(true);
      setError("");
      setActiveSection("music");
      setArtist(null);
      setTracks([]);
      setAlbums([]);

      try {
        const [artistData, trackData, albumData] =
          await Promise.all([
            getSonariArtist(artistId, {
              signal: controller.signal,
            }),
            getSonariArtistTracks(artistId, {
              signal: controller.signal,
            }),
            getSonariArtistAlbums(artistId, {
              signal: controller.signal,
            }),
          ]);

        if (controller.signal.aborted) return;

        if (!artistData) {
          setError("We couldn't find this artist.");
          setIsLoading(false);
          return;
        }

        setArtist(artistData);
        setTracks(trackData);
        setAlbums(albumData);
        setIsLoading(false);
      } catch (err) {
        if (err.name === "AbortError") return;

        console.error("Artist page failed to load:", err);

        if (!controller.signal.aborted) {
          setError("Something went wrong loading this artist.");
          setIsLoading(false);
        }
      }
    }

    loadArtistPage();

    return () => controller.abort();
  }, [artistId]);

  function playArtistTracks(selectedTrack, playlist = tracks) {
    if (!playlist.length) return;
    play(selectedTrack, playlist);
  }

    function openAlbum(album) {
    navigate(`/album/${encodeURIComponent(album.id)}`);
  }

  // The small play button on a card plays the album without opening it.
  async function playAlbum(album) {
    const result = await getSonariAlbum(album.id);

    if (!result?.tracks.length) return;

    play(result.tracks[0], result.tracks);
  }

  function handleTrackAction(track) {
    if (isSameTrack(track, currentSong)) {
      togglePlay();
      return;
    }

    playArtistTracks(track);
  }

   const artistPhoto = useArtistPhoto(artist?.name);
   const heroImage =
    artistPhoto ||
    artist?.image ||
    tracks[0]?.image ||
    "";

  const isArtistTrackActive = tracks.some((track) =>
    isSameTrack(track, currentSong)
  );
  const isArtistPlaying = isArtistTrackActive && isPlaying;

  const isFollowing = followedArtists.some(
    (item) => item.id === artist?.id
  );

  const likedArtistTracks = likedSongs.filter((track) => {
    const trackArtistId = String(track.artistId || "").toLowerCase();
    const pageArtistId = String(
      artist?.id || artistId || ""
    ).toLowerCase();

    if (trackArtistId && pageArtistId) {
      return trackArtistId === pageArtistId;
    }

    return (
      track.artist?.trim().toLowerCase() ===
      artist?.name?.trim().toLowerCase()
    );
  });

  if (isLoading) {
    return (
      <main className="artist-page">
        <div className="artist-loading">
          <div className="artist-loading-spinner" />
          <p>Loading artist...</p>
        </div>
      </main>
    );
  }

  if (error || !artist) {
    return (
      <main className="artist-page">
        <button
          className="artist-back-button"
          onClick={() => navigate(-1)}
          type="button"
          aria-label="Go back"
        >
          <ChevronLeft size={28} />
        </button>

        <div className="artist-error">
          <Music2 size={34} />
          <h2>Artist unavailable</h2>
          <p>{error || "This artist could not be found."}</p>
        </div>
      </main>
    );
  }

  return (
    <main className="artist-page">
      <section className="artist-hero">
        <div
          className="artist-hero-background"
          style={
            heroImage
              ? { backgroundImage: `url("${heroImage}")` }
              : {}
          }
        />

        <div className="artist-hero-top">
          <button
            className="artist-back-button"
            onClick={() => navigate(-1)}
            type="button"
            aria-label="Go back"
          >
            <ChevronLeft size={28} />
          </button>
        </div>

        <div className="artist-hero-content">
          <div className="artist-details">
            <span className="artist-verified-label">
              {artist.artistType || "Artist"}
            </span>

            <h1>{artist.name}</h1>
          </div>
        </div>
      </section>

      <div className="artist-content">
        <section className="artist-controls">
  <div className="artist-controls-left">
    {artist.genre && (
      <div className="artist-summary">
        <span>{artist.genre}</span>
      </div>
    )}

    <button
      className={`artist-follow-button${
        isFollowing ? " is-following" : ""
      }`}
      type="button"
      onClick={() => toggleFollowArtist(artist)}
      aria-pressed={isFollowing}
    >
      {isFollowing ? "Following" : "Follow"}
    </button>
  </div>

  <div className="artist-action-row">
    <button
      className="artist-shuffle-button"
      type="button"
      disabled={!tracks.length}
      onClick={() => {
        const shuffledTracks = shuffled(tracks);
        playArtistTracks(shuffledTracks[0], shuffledTracks);
      }}
    >
      <Shuffle size={20} />
      <span>Shuffle</span>
    </button>

    {tracks.length > 0 && (
      <button
        className="artist-play-button"
        type="button"
        onClick={() =>
          isArtistTrackActive
            ? togglePlay()
            : playArtistTracks(tracks[0])
        }
        aria-label={isArtistPlaying ? "Pause artist" : "Play artist"}
      >
        {isArtistPlaying ? (
          <Pause size={22} fill="currentColor" />
        ) : (
          <Play size={22} fill="currentColor" />
        )}
      </button>
    )}
  </div>
</section>

        <nav className="artist-tabs" aria-label="Artist sections">
          <a
            className={activeSection === "music" ? "active" : ""}
            href="#artist-music"
            onClick={() => setActiveSection("music")}
          >
            Music
          </a>
          <a
            className={
              activeSection === "discography" ? "active" : ""
            }
            href="#artist-discography"
            onClick={() => setActiveSection("discography")}
          >
            Discography
          </a>
        </nav>

        {likedArtistTracks.length > 0 && (
          <button
            className="artist-liked-row"
            type="button"
            onClick={() =>
              play(likedArtistTracks[0], likedArtistTracks)
            }
          >
            <span className="artist-liked-artwork">
              <img
                src={likedArtistTracks[0].image || heroImage}
                alt=""
              />
              <span>
                <Heart size={17} fill="currentColor" />
              </span>
            </span>

            <span className="artist-liked-info">
              <strong>Liked songs</strong>
              <span>
                {likedArtistTracks.length} songs &middot; {artist.name}
              </span>
            </span>

            <ChevronRight size={25} />
          </button>
        )}

        <section className="artist-section" id="artist-music">
          <div className="artist-section-heading">
            <h2>Popular</h2>
          </div>

          {tracks.length > 0 ? (
            <div className="artist-track-list">
              {tracks.slice(0, 10).map((track, index) => {
                const active = isSameTrack(track, currentSong);
                const currentlyPlaying = active && isPlaying;

                return (
                  <div
                    className={`artist-track ${
                      active ? "is-active" : ""
                    }`}
                    key={track.id}
                  >
                    <button
                      className="artist-track-main"
                      type="button"
                      onClick={() => handleTrackAction(track)}
                      aria-label={`${
                        currentlyPlaying ? "Pause" : "Play"
                      } ${track.title}`}
                    >
                      <span className="artist-track-number">
                        {active ? (
                          <span
                            className="artist-track-playing"
                            aria-hidden="true"
                          >
                            <span />
                            <span />
                            <span />
                          </span>
                        ) : (
                          index + 1
                        )}
                      </span>

                      <span className="artist-track-artwork">
                        {track.image ? (
                          <img
                            src={track.image}
                            alt=""
                            loading="lazy"
                          />
                        ) : (
                          <Music2 size={19} />
                        )}
                      </span>

                      <span className="artist-track-info">
                        <span className="artist-track-title">
                          {track.title}
                        </span>
                        <span className="artist-track-album">
                          {track.album}
                        </span>
                      </span>

                      <span className="artist-track-duration">
                        {formatDuration(track.durationMs)}
                      </span>
                    </button>

                    
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="artist-empty">
              <Music2 size={25} />
              <p>No tracks are available for this artist yet.</p>
            </div>
          )}
        </section>

        <section
          className="artist-section"
          id="artist-discography"
        >
          <div className="artist-section-heading">
            <div>
              <h2>Discography</h2>
              <p>Albums and releases</p>
            </div>
          </div>

          {albums.length > 0 ? (
            <div className="artist-album-grid">
              {albums.map((album) => {
                const year = getReleaseYear(album.releaseDate);

                return (
                 <article
                    className="artist-album-card"
                    key={album.id}
                    role="link"
                    tabIndex={0}
                    onClick={() => openAlbum(album)}
                    onKeyDown={(event) => {
                      if (event.target !== event.currentTarget) return;

                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        openAlbum(album);
                      }
                    }}
                  >
                    <div className="artist-album-artwork">
                      {album.image ? (
                        <img
                          src={album.image}
                          alt={`${album.title} cover`}
                          loading="lazy"
                        />
                      ) : (
                        <Disc3 size={34} />
                      )}
                    </div>

                    <div className="artist-album-info">
                      <h3>{album.title}</h3>

                      <div className="artist-album-meta">
                        {year && (
                          <span>
                            <CalendarDays size={12} />
                            {year}
                          </span>
                        )}

                        {album.trackCount && (
                          <span>
                            <Clock3 size={12} />
                            {album.trackCount} tracks
                          </span>
                        )}
                      </div>

                      <span className="artist-album-type">
                        {album.collectionType || "Release"}
                      </span>
                    </div>

                 <button
                      className="artist-album-link"
                      type="button"
                      aria-label={`Play ${album.title}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        playAlbum(album);
                      }}
                    >
                      <Play size={15} />
                    </button>
                    
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="artist-empty">
              <Disc3 size={25} />
              <p>No releases are available for this artist yet.</p>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

export default Artist;