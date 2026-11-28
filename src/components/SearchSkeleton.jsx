
function SearchSkeleton({ mode = "songs" }) {
  const rows = Array.from({ length: 6 });

  return (
    <div
      className="search-skeleton-list"
      role="status"
      aria-label="Loading search results"
      aria-busy="true"
    >
      {rows.map((_, index) => {
        const isArtist =
          mode === "artists" ||
          (index + 1) % 3 === 0;

        return (
          <div
            className="search-skeleton-row"
            key={index}
          >
            <div
              className={`search-skeleton-artwork ${
                isArtist ? "is-artist" : ""
              }`}
            />

            <div className="search-skeleton-info">
              <div className="search-skeleton-title" />
              <div className="search-skeleton-subtitle" />
            </div>

            <div
              className={`search-skeleton-trailing ${
                isArtist ? "is-artist" : ""
              }`}
            />
          </div>
        );
      })}

      <span className="sr-only">
        Loading search results...
      </span>
    </div>
  );
}

export default SearchSkeleton;
