import { useMemo } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Disc3,
  Headphones,
  Heart,
  ListMusic,
  Music2,
  Plus,
  Sparkles,
  Users,
} from "lucide-react";
import { useNavigate } from "react-router-dom";

import { usePlayer } from "../store/playerStore";
import { useLibrary } from "../store/libraryStore";
import { useAuth } from "../store/authStore";
import SearchResultCard from "./SearchResultCard";

const TAGLINES = [
  "Something mellow",
  "Back to your rhythm",
  "Your daily frequency",
  "Curated for right now",
  "What are we feeling today?",
];

function Home() {
  const navigate = useNavigate();

  const listeningEvents = usePlayer(
    (state) => state.listeningEvents || []
  );
  const play = usePlayer((state) => state.play);

  const likedSongs = useLibrary((state) => state.likedSongs);
  const playlists = useLibrary((state) => state.playlists);
  const savedAlbums = useLibrary((state) => state.savedAlbums);
  const followedArtists = useLibrary(
    (state) => state.followedArtists
  );

  const setSelectedCollectionId = useLibrary(
    (state) => state.setSelectedCollectionId
  );

  const { user, isAuthenticated } = useAuth();

  const userName = useMemo(() => {
    if (!isAuthenticated || !user) return "Guest";

    return (
      user.name ||
      user.full_name ||
      user.email?.split("@")[0] ||
      "Listener"
    );
  }, [isAuthenticated, user]);

  const greeting = useMemo(() => {
    const hour = new Date().getHours();

    if (hour < 12) return "Good morning";
    if (hour < 18) return "Good afternoon";
    return "Good evening";
  }, []);

  const tagline = useMemo(
    () => TAGLINES[Math.floor(Math.random() * TAGLINES.length)],
    []
  );

  const recentSongs = useMemo(() => {
    const sorted = [...listeningEvents]
      .filter((event) => event?.songId)
      .sort(
        (a, b) =>
          new Date(b.playedAt || 0) -
          new Date(a.playedAt || 0)
      );

    const seen = new Set();

    return sorted
      .filter((event) => {
        const id = String(event.songId);
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
      })
      .map((event) => ({
        ...event,
        id: event.songId,
        title: event.title || "Unknown Title",
        artist: event.artist || "Unknown Artist",
        image: event.image || event.cover_url || "",
        previewUrl: event.previewUrl || null,
      }))
      .slice(0, 6);
  }, [listeningEvents]);

  function openLibrary() {
    setSelectedCollectionId(null);
    navigate("/library");
  }

  function openCollection(id) {
    setSelectedCollectionId(id);
    navigate("/library");
  }

  function openArtist(artist) {
    if (!artist?.id) return;

    navigate(`/artist/${encodeURIComponent(artist.id)}`);
  }

  function openAlbum(album) {
    if (!album?.id) return;

    navigate(`/album/${encodeURIComponent(album.id)}`);
  }

  const quickLinks = [
    {
      id: "liked",
      title: "Liked Songs",
      description: `${likedSongs.length} saved tracks`,
      icon: Heart,
      action: () => openCollection("liked"),
    },
    {
      id: "library",
      title: "Your Library",
      description: "Everything you've collected",
      icon: Headphones,
      action: openLibrary,
    },
    {
      id: "discover",
      title: "Explore Music",
      description: "Find your next favourite",
      icon: Sparkles,
      action: () => navigate("/search"),
    },
  ];

  return (
    <main className="home home-refined">
      <section className="home-intro">
        <div className="home-welcome-copy">
          <p className="home-eyebrow">{greeting},</p>
          <h1>{userName}</h1>
          <p className="home-subtitle">{tagline}</p>
        </div>

        <div className="home-welcome-mark" aria-hidden="true">
          <Headphones size={30} />
        </div>
      </section>

      <section className="home-collections">
        <div className="section-header">
          <div>
            <h2>Your Space</h2>
            <p className="section-subtitle">
              Pick up where you left off
            </p>
          </div>
        </div>

        <div className="home-tile-grid">
          {quickLinks.map((item) => {
            const Icon = item.icon;

            return (
              <button
                key={item.id}
                type="button"
                className={`home-tile home-quick-tile home-${item.id}-tile`}
                onClick={item.action}
              >
                <span className="home-tile-icon">
                  <Icon size={19} />
                </span>

                <span className="home-tile-content">
                  <strong>{item.title}</strong>
                  <span>{item.description}</span>
                </span>

                <ArrowUpRight
                  className="home-tile-arrow"
                  size={16}
                />
              </button>
            );
          })}
        </div>
      </section>

      {recentSongs.length > 0 && (
        <section className="home-recent">
          <div className="section-header">
            <div>
              <h2>Recently Played</h2>
              <p className="section-subtitle">
                Your music, right where you left it
              </p>
            </div>

            <button
              type="button"
              className="home-section-link"
              onClick={() => navigate("/you")}
            >
              See all <ArrowUpRight size={15} />
            </button>
          </div>

          <div className="search-results-list">
            {recentSongs.map((song) => (
              <SearchResultCard
                key={song.id}
                song={song}
                onClick={() => play(song, recentSongs)}
              />
            ))}
          </div>
        </section>
      )}

      <section className="home-discover">
        <div className="home-discover-content">
          <span className="home-discover-icon">
            <Sparkles size={19} />
          </span>

          <p className="home-eyebrow">A little discovery</p>
          <h2>Find your sound.</h2>

          <p>
            In the mood for something familiar, or ready to hear
            something different? There's always more to explore.
          </p>

          <button
            type="button"
            className="home-discover-button"
            onClick={() => navigate("/search")}
          >
            Explore music <ArrowRight size={17} />
          </button>
        </div>
      </section>

      {playlists.length > 0 && (
        <section className="home-playlists">
          <div className="section-header">
            <div>
              <h2>Your Playlists</h2>
              <p className="section-subtitle">
                Collections you've put together
              </p>
            </div>

            <button
              type="button"
              className="home-section-link"
              onClick={openLibrary}
            >
              See all <ArrowUpRight size={15} />
            </button>
          </div>

          <div className="home-media-grid">
            {playlists.slice(0, 6).map((playlist) => {
              const cover =
                playlist.coverImage || playlist.songs?.[0]?.image;

              return (
                <button
                  key={playlist.id}
                  type="button"
                  className="home-media-card"
                  onClick={() => openCollection(playlist.id)}
                >
                  <span className="home-media-art">
                    {cover ? (
                      <img src={cover} alt="" />
                    ) : (
                      <ListMusic size={30} />
                    )}
                  </span>

                  <strong>{playlist.name}</strong>
                  <small>
                    {playlist.songs?.length || 0} tracks
                  </small>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {savedAlbums.length > 0 && (
        <section className="home-albums">
          <div className="section-header">
            <div>
              <h2>Saved Albums</h2>
              <p className="section-subtitle">
                Releases you've added to your library
              </p>
            </div>

            <button
              type="button"
              className="home-section-link"
              onClick={openLibrary}
            >
              See all <ArrowUpRight size={15} />
            </button>
          </div>

          <div className="home-media-grid">
            {savedAlbums.slice(0, 6).map((album) => (
              <button
                key={album.id}
                type="button"
                className="home-media-card"
                onClick={() => openAlbum(album)}
              >
                <span className="home-media-art">
                  {album.image ? (
                    <img src={album.image} alt="" />
                  ) : (
                    <Disc3 size={30} />
                  )}
                </span>

                <strong>{album.title}</strong>
                <small>{album.artist}</small>
              </button>
            ))}
          </div>
        </section>
      )}

      {followedArtists.length > 0 && (
        <section className="home-artists">
          <div className="section-header">
            <div>
              <h2>Artists You Follow</h2>
              <p className="section-subtitle">
                Keep up with the artists you enjoy
              </p>
            </div>

            <button
              type="button"
              className="home-section-link"
              onClick={openLibrary}
            >
              See all <ArrowUpRight size={15} />
            </button>
          </div>

          <div className="home-artist-grid">
            {followedArtists.slice(0, 6).map((artist) => (
              <button
                key={artist.id}
                type="button"
                className="home-artist-card"
                onClick={() => openArtist(artist)}
              >
                <span className="home-artist-art">
                  {artist.image ? (
                    <img src={artist.image} alt="" />
                  ) : (
                    <Users size={28} />
                  )}
                </span>

                <strong>{artist.name}</strong>
                <small>Artist</small>
              </button>
            ))}
          </div>
        </section>
      )}

      <button
        type="button"
        className="home-library-footer"
        onClick={openLibrary}
      >
        <span>
          <Music2 size={19} />
          Your music, all in one place
        </span>
        <ArrowRight size={18} />
      </button>
    </main>
  );
}

export default Home;