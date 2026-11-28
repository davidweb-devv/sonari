
import { useMemo } from "react";
import {
  Clock3,
  ListMusic,
  ArrowUpRight,
  Sparkles,
  Headphones,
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

  const listeningEvents =
    usePlayer((state) => state.listeningEvents) || [];

  const play = usePlayer((state) => state.play);

  const likedSongs = useLibrary((state) => state.likedSongs);
  const playlists = useLibrary((state) => state.playlists);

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
    const sortedEvents = [...listeningEvents]
      .filter((event) => event?.songId)
      .sort(
        (a, b) =>
          new Date(b.playedAt || 0) -
          new Date(a.playedAt || 0)
      );

    const seenSongs = new Set();
    const uniqueSongs = [];

    sortedEvents.forEach((event) => {
      const songId = String(event.songId);

      if (seenSongs.has(songId)) return;

      seenSongs.add(songId);

      uniqueSongs.push({
        ...event,
        id: event.songId,
        title: event.title || "Unknown Title",
        artist: event.artist || "Unknown Artist",
        image: event.image || event.cover_url || "",
        previewUrl: event.previewUrl || null,
      });
    });

    return uniqueSongs.slice(0, 6);
  }, [listeningEvents]);

  const openLibrary = () => {
    setSelectedCollectionId(null);
    navigate("/library");
  };

  const openCollection = (collectionId) => {
    setSelectedCollectionId(collectionId);
    navigate("/library");
  };

  const openSearch = () => navigate("/search");
  const openListeningHistory = () => navigate("/you");

  const quickLinks = [
    {
      id: "liked",
      title: "Liked Songs",
      description: `${likedSongs.length} saved tracks`,
      
      action: () => openCollection("liked"),
    },
    {
      id: "library",
      title: "Your Library",
      description: "Your saved music and collections",
      
      action: openLibrary,
    },
    {
      id: "discover",
      title: "Explore Music",
      description: "Find something new to enjoy",
      
      action: openSearch,
    },
  ];

  return (
    <main className="home">
      {/* Welcome */}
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

      {/* Quick access */}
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
                
                </span>

                <span className="home-tile-content">
                  <strong>{item.title}</strong>
                  <span>{item.description}</span>
                </span>

              </button>
            );
          })}
        </div>
      </section>

      {/* Listening history */}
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
              onClick={openListeningHistory}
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

      {/* Discovery */}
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
            onClick={openSearch}
          >
            Explore music
          </button>
        </div>
      </section>

      {/* Playlists */}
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

          <div className="home-tile-grid">
            {playlists.map((playlist) => {
              const cover =
                playlist.coverImage ||
                playlist.songs?.[0]?.image;

              return (
                <button
                  key={playlist.id}
                  type="button"
                  className="home-tile playlist-tile"
                  onClick={() => openCollection(playlist.id)}
                  style={{
                    backgroundImage: cover
                      ? `linear-gradient(0deg, rgba(15,15,18,0.96), rgba(15,15,18,0.2)), url("${cover}")`
                      : "linear-gradient(145deg, var(--surface), rgba(127,16,155,0.22))",
                  }}
                >
                  <span className="home-tile-icon">
                    <ListMusic size={19} />
                  </span>

                  <span className="home-tile-content">
                    <strong>{playlist.name}</strong>
                    <span>
                      {playlist.songs?.length ?? 0} tracks
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </main>
  );
}

export default Home;
