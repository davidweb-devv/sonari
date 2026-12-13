import { create } from "zustand";
import { persist } from "zustand/middleware";

export const useLibrary = create(
  persist(
    (set) => ({
      likedSongs: [],
      followedArtists: [],
      savedAlbums: [],
      playlists: [],
      selectedCollectionId: null,

      setSelectedCollectionId: (id) =>
        set({ selectedCollectionId: id }),

      clearSelectedCollection: () =>
        set({ selectedCollectionId: null }),

      toggleLike: (song) =>
        set((state) => {
          if (!song?.id) return state;

          const exists = state.likedSongs.some(
            (item) => String(item.id) === String(song.id)
          );

          return {
            likedSongs: exists
              ? state.likedSongs.filter(
                  (item) => String(item.id) !== String(song.id)
                )
              : [song, ...state.likedSongs],
          };
        }),

      clearLikes: () => set({ likedSongs: [] }),

      toggleFollowArtist: (artist) =>
  set((state) => {
    if (!artist?.id) return state;

    const exists = state.followedArtists.some(
      (item) => String(item.id) === String(artist.id)
    );

    return {
      followedArtists: exists
        ? state.followedArtists.filter(
            (item) => String(item.id) !== String(artist.id)
          )
        : [
            {
              ...artist,
              followedAt: new Date().toISOString(),
            },
            ...state.followedArtists,
          ],
    };
  }),

toggleSaveAlbum: (album) =>
  set((state) => {
    if (!album?.id) return state;

    const exists = state.savedAlbums.some(
      (item) => String(item.id) === String(album.id)
    );

    return {
      savedAlbums: exists
        ? state.savedAlbums.filter(
            (item) => String(item.id) !== String(album.id)
          )
        : [
            {
              ...album,
              savedAt: new Date().toISOString(),
            },
            ...state.savedAlbums,
          ],
    };
  }),

      removeSavedAlbum: (albumId) =>
        set((state) => ({
          savedAlbums: state.savedAlbums.filter(
            (album) => String(album.id) !== String(albumId)
          ),
        })),

      createPlaylist: (name, song) => {
        const trimmedName = name.trim();

        if (!trimmedName) return null;

        const id = `playlist-${Date.now()}`;

        set((state) => ({
          playlists: [
            {
              id,
              name: trimmedName,
              songs: song ? [song] : [],
              coverImage: song?.image || null,
              createdAt: new Date().toISOString(),
            },
            ...state.playlists,
          ],
        }));

        return id;
      },

      toggleInPlaylist: (playlistId, song) =>
        set((state) => ({
          playlists: state.playlists.map((playlist) => {
            if (playlist.id !== playlistId) return playlist;

            const exists = playlist.songs.some(
              (item) => String(item.id) === String(song.id)
            );

            const updatedSongs = exists
              ? playlist.songs.filter(
                  (item) => String(item.id) !== String(song.id)
                )
              : [...playlist.songs, song];

            return {
              ...playlist,
              songs: updatedSongs,
              coverImage:
                playlist.coverImage ||
                updatedSongs[0]?.image ||
                null,
            };
          }),
        })),

      deletePlaylist: (playlistId) =>
        set((state) => ({
          playlists: state.playlists.filter(
            (playlist) => playlist.id !== playlistId
          ),
          selectedCollectionId:
            state.selectedCollectionId === playlistId
              ? null
              : state.selectedCollectionId,
        })),
    }),
    {
      name: "sonari-library",

      partialize: (state) => ({
        likedSongs: state.likedSongs,
        followedArtists: state.followedArtists,
        savedAlbums: state.savedAlbums,
        playlists: state.playlists,
      }),
    }
  )
);