import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Disc3,
  Heart,
  ListMusic,
  Music2,
  Play,
  Plus,
  Search,
  Shuffle,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";
import { useNavigate } from "react-router-dom";

import SearchResultCard from "./SearchResultCard";
import { useLibrary } from "../store/libraryStore";
import { usePlayer } from "../store/playerStore";
import { searchSonariTracks } from "../services/musicService";
import { shuffled } from "../utils/shuffle";

const LIKED_ID = "liked";

function Library() {
  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  const likedSongs = useLibrary((s) => s.likedSongs);
  const playlists = useLibrary((s) => s.playlists);
  const savedAlbums = useLibrary((s) => s.savedAlbums);
  const followedArtists = useLibrary((s) => s.followedArtists);

  const createPlaylist = useLibrary((s) => s.createPlaylist);
  const deletePlaylist = useLibrary((s) => s.deletePlaylist);
  const toggleInPlaylist = useLibrary((s) => s.toggleInPlaylist);
  const removeSavedAlbum = useLibrary((s) => s.removeSavedAlbum);

  const selectedCollectionId = useLibrary(
    (s) => s.selectedCollectionId
  );
  const clearSelectedCollection = useLibrary(
    (s) => s.clearSelectedCollection
  );

  const play = usePlayer((s) => s.play);

  const [activeTab, setActiveTab] = useState("all");
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState("recent");

  const [openId, setOpenId] = useState(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [playlistTitle, setPlaylistTitle] = useState("");

  const [showAddSongsModal, setShowAddSongsModal] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showArtModal, setShowArtModal] = useState(false);

  const [songSearchQuery, setSongSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [searchLoading, setSearchLoading] = useState(false);

  const [sortMenuOpen, setSortMenuOpen] = useState(false);

  const isLiked = openId === LIKED_ID;
  const playlist = playlists.find((item) => item.id === openId);
  const songs = isLiked ? likedSongs : playlist?.songs ?? [];

  useEffect(() => {
    if (!selectedCollectionId) return;

    setOpenId(selectedCollectionId);
    clearSelectedCollection();
  }, [selectedCollectionId, clearSelectedCollection]);

  useEffect(() => {
    const search = songSearchQuery.trim();

    if (!showAddSongsModal || search.length < 2) {
      setSearchResults([]);
      setSearchLoading(false);
      return;
    }

    const controller = new AbortController();

    const timeout = setTimeout(async () => {
      setSearchLoading(true);

      try {
        const results = await searchSonariTracks(search, {
          signal: controller.signal,
        });

        if (!controller.signal.aborted) {
          setSearchResults(results || []);
        }
      } catch (error) {
        if (error.name !== "AbortError") {
          console.error("Library song search failed:", error);
          setSearchResults([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setSearchLoading(false);
        }
      }
    }, 350);

    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [songSearchQuery, showAddSongsModal]);

  const allItems = useMemo(() => {
    const items = [
      {
        id: LIKED_ID,
        type: "liked",
        title: "Liked Songs",
        subtitle: `${likedSongs.length} songs`,
        image: null,
        date: null,
      },
      ...playlists.map((item) => ({
        id: item.id,
        type: "playlist",
        title: item.name,
        subtitle: `${item.songs?.length || 0} songs`,
        image: item.coverImage || item.songs?.[0]?.image || null,
        date: item.createdAt || null,
      })),
      ...savedAlbums.map((item) => ({
        id: item.id,
        type: "album",
        title: item.title,
        subtitle: item.artist,
        image: item.image,
        date: item.savedAt || null,
        original: item,
      })),
      ...followedArtists.map((item) => ({
        id: item.id,
        type: "artist",
        title: item.name,
        subtitle: "Artist",
        image: item.image,
        date: item.followedAt || null,
        original: item,
      })),
    ];

    const filtered = items.filter((item) => {
      const matchesTab =
        activeTab === "all" ||
        (activeTab === "playlists" &&
          ["playlist", "liked"].includes(item.type)) ||
        item.type === activeTab.slice(0, -1);

      const searchText =
        `${item.title} ${item.subtitle}`.toLowerCase();

      return (
        matchesTab &&
        searchText.includes(query.trim().toLowerCase())
      );
    });

    if (sortBy === "alphabetical") {
      filtered.sort((a, b) =>
        a.title.localeCompare(b.title)
      );
    }

    if (sortBy === "recent") {
      filtered.sort((a, b) => {
        const dateA = a.date ? new Date(a.date).getTime() : 0;
        const dateB = b.date ? new Date(b.date).getTime() : 0;
        return dateB - dateA;
      });
    }

    return filtered;
  }, [
    likedSongs,
    playlists,
    savedAlbums,
    followedArtists,
    activeTab,
    query,
    sortBy,
  ]);

  function openCollection(id) {
    setOpenId(id);
  }

  function goBackToLibrary() {
    setOpenId(null);
    setShowDeleteConfirm(false);
    setShowAddSongsModal(false);
    setShowArtModal(false);
  }

  function openAlbum(album) {
    navigate(`/album/${encodeURIComponent(album.id)}`);
  }

  function openArtist(artist) {
    navigate(`/artist/${encodeURIComponent(artist.id)}`);
  }

  function handleItemClick(item) {
    if (item.type === "album") {
      openAlbum(item.original);
      return;
    }

    if (item.type === "artist") {
      openArtist(item.original);
      return;
    }

    openCollection(item.id);
  }

  function handleCreateSubmit(event) {
    event.preventDefault();

    if (!playlistTitle.trim()) return;

    const id = createPlaylist(playlistTitle.trim());

    setPlaylistTitle("");
    setShowCreateModal(false);

    if (id) setOpenId(id);
  }

  function playAll() {
    if (!songs.length) return;

    usePlayer.setState({ shuffle: false });
    play(songs[0], songs);
  }

  function shuffleAll() {
    if (!songs.length) return;

    const order = shuffled(songs);

    usePlayer.setState({ shuffle: true });
    play(order[0], order);
  }

  function confirmDelete() {
    if (!playlist) return;

    deletePlaylist(playlist.id);
    goBackToLibrary();
  }

  function handleFileUpload(event) {
    const file = event.target.files?.[0];

    if (!file || !playlist) return;

    if (!file.type.startsWith("image/")) {
      event.target.value = "";
      return;
    }

    const reader = new FileReader();

    reader.onloadend = () => {
      useLibrary.setState((state) => ({
        playlists: state.playlists.map((item) =>
          item.id === playlist.id
            ? { ...item, coverImage: reader.result }
            : item
        ),
      }));

      setShowArtModal(false);
    };

    reader.readAsDataURL(file);
    event.target.value = "";
  }

  function openAddSongs() {
    setSongSearchQuery("");
    setSearchResults([]);
    setShowAddSongsModal(true);
  }

  const pageStyle = {
    width: "100%",
    minWidth: 0,
  };

  const modalBackdrop = {
    position: "fixed",
    inset: 0,
    zIndex: 1000,
    background: "rgba(0,0,0,.78)",
    backdropFilter: "blur(12px)",
    display: "grid",
    placeItems: "center",
    padding: 20,
  };

  const modalPanel = {
    width: "100%",
    maxWidth: 440,
    maxHeight: "85vh",
    overflowY: "auto",
    background: "var(--surface)",
    border: "1px solid var(--border)",
    borderRadius: 18,
    padding: 22,
  };

  // Playlist and liked-song detail.
  if (isLiked || playlist) {
    const coverImage = isLiked
      ? null
      : playlist.coverImage || songs[0]?.image || null;

    return (
      <main className="library library-refined" style={pageStyle}>
        <div className="library-detail-top">
          <button
            type="button"
            className="back-link"
            onClick={goBackToLibrary}
          >
            <ChevronLeft size={18} />
            Your Library
          </button>

          {!isLiked && (
            <div className="library-detail-tools">
              <button
                type="button"
                className="icon-btn"
                onClick={() => setShowArtModal(true)}
                aria-label="Change playlist artwork"
                title="Change artwork"
              >
                <Upload size={18} />
              </button>

              <button
                type="button"
                className="icon-btn"
                onClick={() => setShowDeleteConfirm(true)}
                aria-label="Delete playlist"
                title="Delete playlist"
              >
                <Trash2 size={18} />
              </button>
            </div>
          )}
        </div>

        <header className="collection-head library-detail-head">
          <button
            type="button"
            className="collection-art"
            onClick={() => {
              if (!isLiked) setShowArtModal(true);
            }}
            aria-label={
              isLiked ? "Liked songs artwork" : "Change playlist artwork"
            }
          >
            {isLiked ? (
              <Heart size={48} fill="currentColor" />
            ) : coverImage ? (
              <img src={coverImage} alt="" />
            ) : (
              <ListMusic size={42} />
            )}
          </button>

          <div className="collection-info">
            <p className="collection-kind">
              {isLiked ? "Collection" : "Playlist"}
            </p>

            <h1>{isLiked ? "Liked Songs" : playlist.name}</h1>

            <p className="collection-count">
              {songs.length} {songs.length === 1 ? "song" : "songs"}
            </p>

            <div className="collection-actions">
              <button
                type="button"
                className="primary-btn"
                onClick={playAll}
                disabled={!songs.length}
              >
                <Play size={17} fill="currentColor" />
                Play
              </button>

              <button
                type="button"
                className="ghost-btn"
                onClick={shuffleAll}
                disabled={!songs.length}
              >
                <Shuffle size={17} />
                Shuffle
              </button>
            </div>
          </div>
        </header>

        {songs.length === 0 ? (
          <div className="library-empty-state">
            <Music2 size={34} />
            <h3>{isLiked ? "No liked songs yet" : "Your playlist is empty"}</h3>
            <p>
              {isLiked
                ? "Songs you like will appear here."
                : "Start building this collection with music you enjoy."}
            </p>

            {!isLiked && (
              <button
                type="button"
                className="primary-btn"
                onClick={openAddSongs}
              >
                <Plus size={17} />
                Add songs
              </button>
            )}
          </div>
        ) : (
          <div className="search-results-list">
            {songs.map((song, index) => (
              <SearchResultCard
                key={song.id || `${song.title}-${index}`}
                song={song}
                playlistId={isLiked ? undefined : playlist?.id}
                onClick={() => play(song, songs)}
              />
            ))}
          </div>
        )}

        {!isLiked && songs.length > 0 && (
          <button
            type="button"
            className="library-add-songs"
            onClick={openAddSongs}
          >
            <Plus size={17} />
            Add more songs
          </button>
        )}

        {/* Delete playlist */}
        {showDeleteConfirm && playlist && (
          <div style={modalBackdrop}>
            <div style={modalPanel}>
              <h3>Delete playlist?</h3>
              <p className="library-modal-copy">
                Are you sure you want to delete "{playlist.name}"?
                This cannot be undone.
              </p>

              <div className="library-modal-actions">
                <button
                  type="button"
                  className="ghost-btn"
                  onClick={() => setShowDeleteConfirm(false)}
                >
                  Cancel
                </button>

                <button
                  type="button"
                  className="library-danger-button"
                  onClick={confirmDelete}
                >
                  Delete playlist
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Add songs */}
        {showAddSongsModal && playlist && (
          <div style={modalBackdrop}>
            <div style={modalPanel}>
              <div className="library-modal-heading">
                <div>
                  <h3>Add songs</h3>
                  <p>Find music for {playlist.name}</p>
                </div>

                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setShowAddSongsModal(false)}
                  aria-label="Close"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="library-search-input">
                <Search size={17} />

                <input
                  type="text"
                  placeholder="Search songs or artists..."
                  value={songSearchQuery}
                  onChange={(event) =>
                    setSongSearchQuery(event.target.value)
                  }
                  autoFocus
                />
              </div>

              {songSearchQuery.trim().length < 2 ? (
                <p className="library-modal-empty">
                  Search for a song or artist to get started.
                </p>
              ) : searchLoading ? (
                <p className="library-modal-empty">Searching...</p>
              ) : searchResults.length === 0 ? (
                <p className="library-modal-empty">
                  No matching songs found.
                </p>
              ) : (
                <div className="search-results-list">
                  {searchResults.map((song) => {
                    const inPlaylist = playlist.songs.some(
                      (item) => String(item.id) === String(song.id)
                    );

                    return (
                      <div className="library-add-song-row" key={song.id}>
                        <SearchResultCard
                          song={song}
                          onClick={() => {}}
                        />

                        <button
                          type="button"
                          className={`icon-btn${inPlaylist ? " is-selected" : ""}`}
                          onClick={() =>
                            toggleInPlaylist(playlist.id, song)
                          }
                          aria-label={
                            inPlaylist
                              ? `Remove ${song.title}`
                              : `Add ${song.title}`
                          }
                        >
                          {inPlaylist ? (
                            <Check size={17} />
                          ) : (
                            <Plus size={17} />
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Playlist artwork */}
        {showArtModal && playlist && (
          <div style={modalBackdrop}>
            <div style={modalPanel}>
              <div className="library-modal-heading">
                <div>
                  <h3>Playlist artwork</h3>
                  <p>Choose an image for your collection.</p>
                </div>

                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setShowArtModal(false)}
                  aria-label="Close"
                >
                  <X size={20} />
                </button>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                hidden
                onChange={handleFileUpload}
              />

              <button
                type="button"
                className="library-upload-button"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={20} />
                <span>
                  <strong>Choose from device</strong>
                  <small>Upload an image from your files</small>
                </span>
              </button>
            </div>
          </div>
        )}
      </main>
    );
  }

  // Main Library view.
  return (
    <main className="library library-refined" style={pageStyle}>
      <header className="library-page-heading">
        <div>
          <p className="home-eyebrow">Your collection</p>
          <h1>Your Library</h1>
          <p className="section-subtitle">
            Everything you've saved, followed and created.
          </p>
        </div>

        <button
          type="button"
          className="library-create-button"
          onClick={() => setShowCreateModal(true)}
          aria-label="Create playlist"
          title="Create playlist"
        >
          <Plus size={21} />
          <span>Create</span>
        </button>
      </header>

      <div className="library-overview">
        <div>
          <strong>{playlists.length + 1}</strong>
          <span>Collections</span>
        </div>

        <div>
          <strong>{savedAlbums.length}</strong>
          <span>Albums</span>
        </div>

        <div>
          <strong>{followedArtists.length}</strong>
          <span>Artists</span>
        </div>

        <div>
          <strong>{likedSongs.length}</strong>
          <span>Liked songs</span>
        </div>
      </div>

      <div className="library-controls">
        <div className="library-search-input">
          <Search size={17} />

          <input
            type="search"
            placeholder="Search your library..."
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />

          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear search"
            >
              <X size={16} />
            </button>
          )}
        </div>

        <div className="library-sort-wrap">
          <button
            type="button"
            className="library-sort-button"
            onClick={() => setSortMenuOpen((value) => !value)}
          >
            {sortBy === "recent" ? "Recently added" : "Alphabetical"}
            <ChevronRight size={15} />
          </button>

          {sortMenuOpen && (
            <div className="library-sort-menu">
              <button
                type="button"
                onClick={() => {
                  setSortBy("recent");
                  setSortMenuOpen(false);
                }}
              >
                Recently added
                {sortBy === "recent" && <Check size={15} />}
              </button>

              <button
                type="button"
                onClick={() => {
                  setSortBy("alphabetical");
                  setSortMenuOpen(false);
                }}
              >
                Alphabetical
                {sortBy === "alphabetical" && <Check size={15} />}
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="library-tabs" role="tablist">
        {[
          ["all", "All"],
          ["playlists", "Playlists"],
          ["albums", "Albums"],
          ["artists", "Artists"],
        ].map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={activeTab === value}
            className={activeTab === value ? "active" : ""}
            onClick={() => setActiveTab(value)}
          >
            {label}
          </button>
        ))}
      </div>

      {allItems.length === 0 ? (
        <div className="library-empty-state">
          <Music2 size={36} />
          <h3>{query ? "No results found" : "Your library is waiting"}</h3>
          <p>
            {query
              ? "Try another search or change the selected filter."
              : "Save albums, follow artists or create playlists to build your collection."}
          </p>

          {!query && (
            <button
              type="button"
              className="primary-btn"
              onClick={() => navigate("/search")}
            >
              Explore music
            </button>
          )}
        </div>
      ) : (
        <div className="library-collection-grid">
          {allItems.map((item) => (
            <button
              key={`${item.type}-${item.id}`}
              type="button"
              className="library-collection-card"
              onClick={() => handleItemClick(item)}
            >
              <span className={`library-card-art ${item.type}`}>
                {item.image ? (
                  <img src={item.image} alt="" />
                ) : item.type === "liked" ? (
                  <Heart size={30} fill="currentColor" />
                ) : item.type === "artist" ? (
                  <Users size={30} />
                ) : item.type === "album" ? (
                  <Disc3 size={30} />
                ) : (
                  <ListMusic size={30} />
                )}
              </span>

              <span className="library-card-copy">
                <strong>{item.title}</strong>
                <small>{item.subtitle}</small>
              </span>

              <ArrowUpRight
                className="library-card-arrow"
                size={17}
              />
            </button>
          ))}
        </div>
      )}

      {/* Create playlist */}
      {showCreateModal && (
        <div style={modalBackdrop}>
          <div style={modalPanel}>
            <div className="library-modal-heading">
              <div>
                <h3>Create a playlist</h3>
                <p>Give your collection a name.</p>
              </div>

              <button
                type="button"
                className="icon-btn"
                onClick={() => setShowCreateModal(false)}
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit}>
              <input
                className="library-playlist-name-input"
                type="text"
                autoFocus
                maxLength={60}
                value={playlistTitle}
                onChange={(event) =>
                  setPlaylistTitle(event.target.value)
                }
                placeholder="e.g. Late night listening"
              />

              <div className="library-modal-actions">
                <button
                  type="button"
                  className="ghost-btn"
                  onClick={() => setShowCreateModal(false)}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="primary-btn"
                  disabled={!playlistTitle.trim()}
                >
                  Create playlist
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}

export default Library;