
import { usePlayer } from "../store/playerStore";
import { readStorage, writeStorage } from "../utils/storage";

const ITUNES_BASE_URL = "https://itunes.apple.com";

function getProviderArtistId(artistId) {
  return String(artistId ?? "").replace(
    /^itunes-artist-/,
    ""
  );
}

function getLargeArtwork(url) {
  if (!url) return "";

  return url.replace(
    /\d+x\d+bb\.(jpg|png|webp)/i,
    "600x600bb.$1"
  );
}

async function requestItunes(endpoint, params = {}, options = {}) {
  const searchParams = new URLSearchParams(params);

  const response = await fetch(
    `${ITUNES_BASE_URL}/${endpoint}?${searchParams.toString()}`,
    { signal: options.signal }
  );

  if (!response.ok) {
    throw new Error(`iTunes request failed: ${response.status}`);
  }

  return response.json();
}

function normalizeSearchText(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function getEditDistance(a, b) {
  const previous = Array.from(
    { length: b.length + 1 },
    (_, index) => index
  );

  for (let i = 1; i <= a.length; i++) {
    let diagonal = previous[0];
    previous[0] = i;

    for (let j = 1; j <= b.length; j++) {
      const above = previous[j];

      previous[j] = Math.min(
        previous[j] + 1,
        previous[j - 1] + 1,
        diagonal + (a[i - 1] === b[j - 1] ? 0 : 1)
      );

      diagonal = above;
    }
  }

  return previous[b.length];
}

function getWordScore(word, target) {
  if (!word || !target) return 0;

  if (word === target) return 12;
  if (word.startsWith(target)) return 9;
  if (word.includes(target)) return 6;

  if (Math.min(word.length, target.length) < 4) {
    return 0;
  }

  const distance = getEditDistance(word, target);
  const allowedDistance =
    Math.max(word.length, target.length) >= 8 ? 2 : 1;

  return distance <= allowedDistance
    ? 5 - distance
    : 0;
}

function getTextMatchScore(value, query) {
  const text = normalizeSearchText(value);
  const search = normalizeSearchText(query);

  if (!text || !search) return 0;

  if (text === search) return 100;
  if (text.startsWith(search)) return 75;
  if (text.includes(search)) return 60;

  const queryWords = search.split(/\s+/);
  const valueWords = text.split(/\s+/);

  let score = 0;

  queryWords.forEach((queryWord) => {
    const bestScore = Math.max(
      0,
      ...valueWords.map((word) =>
        getWordScore(word, queryWord)
      )
    );

    score += bestScore;
  });

  return score;
}

// ----------------------------------------
// POPULARITY DATA (Apple Music charts)
// ----------------------------------------

// Which countries' top-100 charts count as "mainstream".
// Add or remove two-letter country codes to taste.
const CHART_COUNTRIES = ["us", "gb", "ng"];
const CHART_CACHE_KEY = "sonari-chart-cache-v1";
const CHART_MAX_AGE_MS = 24 * 60 * 60 * 1000;

const popularity = {
  ready: false,
  artists: new Map(), // "burnaboy" -> { name: "Burna Boy", weight }
  songs: new Map(), // "calmdown|rema" -> weight (0 to 1)
  words: new Set(), // vocabulary used to fix misspelled words
};

function compactText(value) {
  return normalizeSearchText(value).replace(/ /g, "");
}

// "Calm Down (feat. Selena Gomez) - Single" -> "Calm Down"
function cleanTitle(title) {
  return String(title ?? "")
    .replace(/\s*[([]\s*(?:feat|ft|featuring|with)\b[^)\]]*[)\]]/gi, "")
    .replace(
      /\s+-\s+(?:single|ep|remastered.*|deluxe.*|radio edit)$/i,
      ""
    )
    .trim();
}

// "Rema & Selena Gomez" -> ["Rema & Selena Gomez", "Rema", "Selena Gomez"]
function getArtistNames(artistName) {
  const full = String(artistName ?? "").trim();

  const pieces = full
    .split(/\s*(?:,|&|\bfeat\.?|\bft\.?|\bfeaturing\b|\bx\b)\s*/i)
    .map((piece) => piece.trim())
    .filter(Boolean);

  return [...new Set([full, ...pieces])];
}

function buildPopularityIndex(rows) {
  popularity.artists.clear();
  popularity.songs.clear();
  popularity.words.clear();

  rows.forEach(({ title, artist, weight }) => {
    const titleKey = compactText(cleanTitle(title));

    getArtistNames(artist).forEach((name) => {
      const artistKey = compactText(name);
      if (!artistKey) return;

      const entry = popularity.artists.get(artistKey) || {
        name,
        weight: 0,
      };
      entry.weight = Math.min(3, entry.weight + weight);
      popularity.artists.set(artistKey, entry);

      const songKey = `${titleKey}|${artistKey}`;
      popularity.songs.set(
        songKey,
        Math.max(popularity.songs.get(songKey) || 0, weight)
      );
    });

    `${artist} ${title}`
      .split(/\s+/)
      .map(normalizeSearchText)
      .filter((word) => word.length >= 4)
      .forEach((word) => popularity.words.add(word));
  });

  popularity.ready = true;
}

async function fetchChart(country) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);

  try {
    const response = await fetch(
      `https://rss.applemarketingtools.com/api/v2/${country}/music/most-played/100/songs.json`,
      { signal: controller.signal }
    );

    if (!response.ok) return [];

    const data = await response.json();
    const results = data?.feed?.results ?? [];

    return results.map((item, index) => ({
      title: item.name || "",
      artist: item.artistName || "",
      weight: 1 - index / Math.max(results.length, 1),
    }));
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function loadPopularity() {
  const cached = readStorage(CHART_CACHE_KEY, null);
  const hasCache = Array.isArray(cached?.rows) && cached.rows.length > 0;

  if (hasCache && Date.now() - cached.savedAt < CHART_MAX_AGE_MS) {
    buildPopularityIndex(cached.rows);
    return;
  }

  const lists = await Promise.all(CHART_COUNTRIES.map(fetchChart));
  const rows = lists.flat();

  if (rows.length > 0) {
    writeStorage(CHART_CACHE_KEY, { savedAt: Date.now(), rows });
    buildPopularityIndex(rows);
  } else if (hasCache) {
    // Charts are unreachable right now: an old copy beats nothing.
    buildPopularityIndex(cached.rows);
  }
}

let popularityPromise = null;

// Call once when the Search page opens so the data is ready early.
export function warmUpSearch() {
  if (!popularityPromise) {
    popularityPromise = loadPopularity().catch(() => {});
  }

  return popularityPromise;
}

async function waitForPopularity() {
  if (popularity.ready) return;

  await Promise.race([
    warmUpSearch(),
    new Promise((resolve) => setTimeout(resolve, 1500)),
  ]);
}

// ----------------------------------------
// SPELLING CORRECTION
// ----------------------------------------

// Finds the chart artist whose name is closest to what was typed.
function findClosestArtist(compact) {
  if (compact.length < 4) return null;

  let best = null;

  popularity.artists.forEach((entry, key) => {
    if (key[0] !== compact[0]) return;

    const allowed = key.length >= 8 ? 2 : key.length >= 5 ? 1 : 0;
    if (Math.abs(key.length - compact.length) > allowed) return;

    const distance = key === compact ? 0 : getEditDistance(compact, key);
    if (distance > allowed) return;

    // Still typing a longer name ("burn" -> "burna boy"): not a typo.
    if (distance > 0 && key.startsWith(compact)) return;

    if (
      !best ||
      distance < best.distance ||
      (distance === best.distance && entry.weight > best.entry.weight)
    ) {
      best = { entry, distance };
    }
  });

  return best;
}

// Fixes one misspelled word using words from popular songs.
// Gives up when two different words are equally close.
function correctWord(word) {
  if (word.length < 4 || popularity.words.has(word)) return word;

  const allowed = word.length >= 8 ? 2 : 1;
  let best = null;
  let bestDistance = Infinity;
  let tie = false;

  popularity.words.forEach((candidate) => {
    if (candidate[0] !== word[0]) return;
    if (Math.abs(candidate.length - word.length) > allowed) return;

    const distance = getEditDistance(word, candidate);
    if (distance > allowed) return;

    if (distance < bestDistance) {
      best = candidate;
      bestDistance = distance;
      tie = false;
    } else if (distance === bestDistance) {
      tie = true;
    }
  });

  return best && !tie ? best : word;
}

// "burnaboy lst lst" -> "Burna Boy last last". Returns null if nothing to fix.
function correctQuery(query) {
  if (!popularity.ready) return null;

  const normalized = normalizeSearchText(query);
  if (normalized.length < 4) return null;

  const words = normalized.split(" ");
  let head = [];
  let rest = words;

  // The start of the query is usually an artist, so try that first.
  for (let take = Math.min(3, words.length); take >= 1; take--) {
    const match = findClosestArtist(words.slice(0, take).join(""));

    if (match) {
      head = [match.entry.name];
      rest = words.slice(take);
      break;
    }
  }

  const corrected = [...head, ...rest.map(correctWord)].join(" ");

  return normalizeSearchText(corrected) === normalized ? null : corrected;
}

// For the "Showing results for ..." line on the Search page.
export function getQueryCorrection(query) {
  return correctQuery(String(query ?? "").trim());
}

// If the whole query is a popular artist, we can also pull their songs.
function getArtistFocus(searchTerm, corrected) {
  if (!popularity.ready) return null;

  for (const text of [corrected, searchTerm]) {
    if (!text) continue;

    const entry = popularity.artists.get(compactText(text));
    if (entry) return entry.name;
  }

  return null;
}

// ----------------------------------------
// LISTENER PERSONALISATION
// ----------------------------------------

function getFamiliarityBoost(item) {
  const {
    artistPlayCounts = {},
  } = usePlayer.getState();

  const artistName = item.artist || item.name || "";

  const artistId =
    item.artistId ||
    item.providerArtistId ||
    (item.id?.startsWith("itunes-artist-")
      ? item.id.replace("itunes-artist-", "")
      : null);

  const idCount = artistId
    ? Number(artistPlayCounts[String(artistId)] || 0)
    : 0;

  const nameKey = artistName
    ? `artist:${normalizeSearchText(artistName)}`
    : null;

  const nameCount = nameKey
    ? Number(artistPlayCounts[nameKey] || 0)
    : 0;

  const plays = Math.max(idCount, nameCount);

  return Math.min(
    5,
    Math.log2(plays + 1) * 1.5
  );
}

// ----------------------------------------
// RANKING
// ----------------------------------------

// A search is a list of what the person typed, plus a spelling-corrected
// version (counted slightly less, so exact matches still win).
function buildQueries(searchTerm, corrected) {
  const queries = [{ text: searchTerm, weight: 1 }];

  if (
    corrected &&
    normalizeSearchText(corrected) !== normalizeSearchText(searchTerm)
  ) {
    queries.push({ text: corrected, weight: 0.9 });
  }

  return queries;
}

function getTrackRelevance(track, query) {
  const title = getTextMatchScore(track.title, query);
  const artist = getTextMatchScore(track.artist, query);
  const both = getTextMatchScore(
    `${track.artist} ${track.title}`,
    query
  );
  const album = getTextMatchScore(track.album, query);

  const best = Math.max(title * 1.5, artist * 1.2, both * 1.1);

  // The album name only matters when nothing else matched. Otherwise
  // single releases would beat the album version of the same song.
  return best < 20 ? best + album * 0.25 : best;
}

function getArtistChartWeight(name) {
  return Math.max(
    0,
    ...getArtistNames(name).map(
      (piece) => popularity.artists.get(compactText(piece))?.weight || 0
    )
  );
}

function getSongChartWeight(title, artistName) {
  const titleKey = compactText(cleanTitle(title));

  return Math.max(
    0,
    ...getArtistNames(artistName).map(
      (piece) =>
        popularity.songs.get(`${titleKey}|${compactText(piece)}`) || 0
    )
  );
}

// The provider already lists better-known results first, so position
// in its list is a useful popularity hint.
function getRankBoost(rank, limit) {
  return 14 * Math.pow(Math.max(0, 1 - rank / limit), 1.5);
}

const JUNK_PATTERNS = [
  [/karaoke|tribute|made famous|originally performed|in the style of/i, 50],
  [/instrumental|lullaby|8[- ]?bit|piano version|string quartet|backing track/i, 35],
  [/sped up|slowed|nightcore|reverb version|ringtone/i, 30],
  [/\bcover\b/i, 15],
  [/\blive\b/i, 8],
];

// Karaoke, covers and "workout hits" albums should sit below the real thing,
// unless the person actually typed that word.
function getJunkPenalty(track, query) {
  const text = `${track.title} ${track.album} ${track.artist}`;
  const searched = normalizeSearchText(query);
  let penalty = 0;

  JUNK_PATTERNS.forEach(([pattern, points]) => {
    const match = text.match(pattern);

    if (match && !searched.includes(normalizeSearchText(match[0]))) {
      penalty = Math.max(penalty, points);
    }
  });

  if (/^various artists$/i.test(track.artist)) penalty += 15;

  if (
    /\b(top \d+|best of|greatest hits|workout|party mix|now that's)\b/i.test(
      track.album
    )
  ) {
    penalty += 10;
  }

  return penalty;
}

function scoreTrack(track, queries, rank, limit) {
  const relevance = Math.max(
    ...queries.map(
      (query) => getTrackRelevance(track, query.text) * query.weight
    )
  );

  // Popularity only helps results that actually match what was typed.
  const trust = Math.min(1, relevance / 50);

  const popular =
    getSongChartWeight(track.title, track.artist) * 30 +
    Math.min(2, getArtistChartWeight(track.artist)) * 7 +
    getRankBoost(rank, limit);

  return {
    relevance,
    score:
      relevance +
      popular * trust +
      getFamiliarityBoost(track) -
      getJunkPenalty(track, queries[0].text),
  };
}

function scoreArtist(artist, queries, rank, limit) {
  const relevance = Math.max(
    ...queries.map(
      (query) => getTextMatchScore(artist.name, query.text) * query.weight
    )
  );

  const trust = Math.min(1, relevance / 50);
  const chartWeight = getArtistChartWeight(artist.name);

  const popular =
    Math.min(2, chartWeight) * 12 + getRankBoost(rank, limit) * 0.8;

  return {
    relevance,
    chartWeight,
    score: relevance + popular * trust + getFamiliarityBoost(artist),
  };
}

// ----------------------------------------
// SEARCH REQUESTS
// ----------------------------------------

// Last resort for badly misspelled words: drop the final letter of each
// longer word and try again.
function getFallbackSearchTerms(query) {
  const words = normalizeSearchText(query).split(/\s+/);
  const candidates = [];

  words.forEach((word, index) => {
    if (word.length < 5) return;

    const shortenedWords = [...words];
    shortenedWords[index] = word.slice(0, -1);

    candidates.push(shortenedWords.join(" "));
  });

  return [...new Set(candidates)].filter(
    (term) => normalizeSearchText(term).length >= 2
  );
}

// iTunes only allows around 20 requests a minute, so results are
// remembered while the app is open.
const resultCache = new Map();

async function itunesList(params, options = {}) {
  const key = JSON.stringify(params);

  if (resultCache.has(key)) return resultCache.get(key);

  try {
    const data = await requestItunes("search", params, options);
    const list = data.results ?? [];

    if (resultCache.size > 80) {
      resultCache.delete(resultCache.keys().next().value);
    }

    resultCache.set(key, list);
    return list;
  } catch (error) {
    if (error.name === "AbortError") throw error;
    return [];
  }
}

// Combines several result lists. Remembers each item's best position.
function mergeLists(lists, getId) {
  const merged = new Map();

  lists.forEach((list) => {
    list.forEach((item, rank) => {
      const id = getId(item);
      if (!id) return;

      const existing = merged.get(String(id));

      if (!existing || rank < existing.rank) {
        merged.set(String(id), { item, rank });
      }
    });
  });

  return [...merged.values()];
}

// Same song, different releases (single, album, deluxe) -> keep the best one.
function removeDuplicateTracks(ranked) {
  const seen = new Set();

  return ranked.filter(({ track }) => {
    const key = `${compactText(cleanTitle(track.title))}|${compactText(
      track.artist
    )}`;

    if (seen.has(key)) return false;

    seen.add(key);
    return true;
  });
}

// Same artist name twice -> keep the better-ranked one.
function removeDuplicateArtists(ranked) {
  const seen = new Set();

  return ranked.filter(({ artist }) => {
    const key = compactText(artist.name);

    if (seen.has(key)) return false;

    seen.add(key);
    return true;
  });
}

function sortByScore(entries) {
  return entries.sort((a, b) =>
    b.score !== a.score ? b.score - a.score : a.index - b.index
  );
}

// ----------------------------------------
// NORMALISERS
// ----------------------------------------

function normalizeTrack(item) {
  return {
    id: `itunes-${item.trackId}`,

    provider: "itunes",
    providerTrackId: String(item.trackId),
    trackId: String(item.trackId),

    title: item.trackName || "Unknown track",
    artist: item.artistName || "Unknown artist",
    album: item.collectionName || "Single",

    artistId: item.artistId
      ? `itunes-artist-${item.artistId}`
      : null,

    albumId: item.collectionId
      ? `itunes-album-${item.collectionId}`
      : null,

    genres: item.primaryGenreName
      ? [item.primaryGenreName.toLowerCase()]
      : [],

    durationMs: item.trackTimeMillis ?? null,
    releaseDate: item.releaseDate ?? null,

    image: getLargeArtwork(
      item.artworkUrl600 ||
        item.artworkUrl100 ||
        item.artworkUrl60
    ),

    previewUrl: item.previewUrl ?? null,
    source: "itunes-preview",
  };
}

function normalizeArtist(item) {
  if (!item?.artistId) return null;

  return {
    id: `itunes-artist-${item.artistId}`,

    provider: "itunes",
    providerArtistId: String(item.artistId),

    name: item.artistName || "Unknown artist",
    genre: item.primaryGenreName || null,

    genres: item.primaryGenreName
      ? [item.primaryGenreName.toLowerCase()]
      : [],

    artistType: item.artistType || "Artist",
    artistUrl: item.artistLinkUrl || null,

    image: getLargeArtwork(
      item.artworkUrl600 ||
        item.artworkUrl100 ||
        item.artworkUrl60
    ),
  };
}

function normalizeAlbum(item) {
  if (!item?.collectionId) return null;

  return {
    id: `itunes-album-${item.collectionId}`,

    provider: "itunes",
    providerAlbumId: String(item.collectionId),

    title: item.collectionName || "Unknown album",
    artist: item.artistName || "Unknown artist",

    artistId: item.artistId
      ? `itunes-artist-${item.artistId}`
      : null,

    image: getLargeArtwork(item.artworkUrl100),

    releaseDate: item.releaseDate || null,
    trackCount: item.trackCount ?? null,
    genre: item.primaryGenreName || null,
    collectionType: item.collectionType || null,

    albumUrl: item.collectionViewUrl || null,
  };
}

// ----------------------------------------
// SEARCH SONGS
// ----------------------------------------

const TRACK_LIMIT = 50;

function rankTracks(lists, queries) {
  return sortByScore(
    mergeLists(lists, (item) => item.trackId)
      .filter(({ item }) => item.trackId)
      .map(({ item, rank }, index) => {
        const track = normalizeTrack(item);

        return {
          track,
          index,
          ...scoreTrack(track, queries, rank, TRACK_LIMIT),
        };
      })
  );
}

export async function searchSonariTracks(
  query,
  options = {}
) {
  const searchTerm = String(query ?? "").trim();

  if (!searchTerm) return [];

  try {
    await waitForPopularity();

    const corrected = correctQuery(searchTerm);
    const queries = buildQueries(searchTerm, corrected);
    const focus = getArtistFocus(searchTerm, corrected);

    const requests = queries.map((query) =>
      itunesList(
        { term: query.text, entity: "song", limit: TRACK_LIMIT },
        options
      )
    );

    if (focus) {
      // The whole query is a popular artist: also pull their songs.
      requests.push(
        itunesList(
          {
            term: focus,
            entity: "song",
            attribute: "artistTerm",
            limit: 30,
          },
          options
        )
      );
    }

    const lists = await Promise.all(requests);
    let ranked = rankTracks(lists, queries);

    // Nothing matched well: try shortened spellings as a last resort.
    if (!ranked[0] || ranked[0].relevance < 40) {
      const extra = await Promise.all(
        getFallbackSearchTerms(searchTerm)
          .slice(0, 2)
          .map((term) =>
            itunesList(
              { term, entity: "song", limit: TRACK_LIMIT },
              options
            )
          )
      );

      ranked = rankTracks([...lists, ...extra], queries);
    }

    return removeDuplicateTracks(ranked)
      .slice(0, 12)
      .map((result) => result.track);
  } catch (error) {
    if (error.name === "AbortError") throw error;

    console.error("Sonari music search failed:", error);
    return [];
  }
}

// ----------------------------------------
// SEARCH ARTISTS
// ----------------------------------------

const ARTIST_LIMIT = 25;

export async function searchSonariArtists(
  query,
  options = {}
) {
  const searchTerm = String(query ?? "").trim();

  if (!searchTerm) return [];

  try {
    await waitForPopularity();

    const corrected = correctQuery(searchTerm);
    const queries = buildQueries(searchTerm, corrected);

    const lists = await Promise.all(
      queries.map((query) =>
        itunesList(
          {
            term: query.text,
            entity: "musicArtist",
            limit: ARTIST_LIMIT,
          },
          options
        )
      )
    );

    const ranked = sortByScore(
      mergeLists(lists, (item) => item.artistId)
        .map(({ item, rank }, index) => {
          const artist = normalizeArtist(item);
          if (!artist) return null;

          return {
            artist,
            index,
            ...scoreArtist(artist, queries, rank, ARTIST_LIMIT),
          };
        })
        .filter(Boolean)
    );

    return removeDuplicateArtists(ranked)
      .slice(0, 10)
      .map(({ artist, relevance, chartWeight }, position) => ({
        ...artist,
        // Lets the Search page put a clear best match first.
        isStrongMatch:
          position === 0 &&
          relevance >= 75 &&
          (chartWeight > 0 || ranked.length <= 3),
      }));
  } catch (error) {
    if (error.name === "AbortError") throw error;

    console.error("Sonari artist search failed:", error);
    return [];
  }
}

// ----------------------------------------
// GET ARTIST INFORMATION
// ----------------------------------------

export async function getSonariArtist(
  artistId,
  options = {}
) {
  const providerArtistId = getProviderArtistId(artistId);

  if (!providerArtistId) return null;

  try {
    const data = await requestItunes(
      "lookup",
      { id: providerArtistId },
      options
    );

    const artist = (data.results ?? []).find(
      (item) =>
        item.wrapperType === "artist" || item.artistId
    );

    return normalizeArtist(artist);
  } catch (error) {
    if (error.name === "AbortError") throw error;

    console.error("Sonari artist lookup failed:", error);
    return null;
  }
}

// ----------------------------------------
// GET ARTIST ALBUMS
// ----------------------------------------

export async function getSonariArtistAlbums(
  artistId,
  options = {}
) {
  const providerArtistId = getProviderArtistId(artistId);

  if (!providerArtistId) return [];

  try {
    const data = await requestItunes(
      "lookup",
      {
        id: providerArtistId,
        entity: "album",
        limit: 200,
      },
      options
    );

    return (data.results ?? [])
      .filter((item) => item.collectionId)
      .map(normalizeAlbum)
      .filter(Boolean)
      .sort((a, b) => {
        const dateA = a.releaseDate
          ? new Date(a.releaseDate).getTime()
          : 0;

        const dateB = b.releaseDate
          ? new Date(b.releaseDate).getTime()
          : 0;

        return dateB - dateA;
      });
  } catch (error) {
    if (error.name === "AbortError") throw error;

    console.error("Sonari artist albums failed:", error);
    return [];
  }
}

// ----------------------------------------
// GET ARTIST TRACKS
// ----------------------------------------

export async function getSonariArtistTracks(
  artistId,
  options = {}
) {
  const providerArtistId = getProviderArtistId(artistId);

  if (!providerArtistId) return [];

  try {
    const data = await requestItunes(
      "lookup",
      {
        id: providerArtistId,
        entity: "song",
        limit: 200,
      },
      options
    );

    return (data.results ?? [])
      .filter((item) => item.trackId)
      .map(normalizeTrack);
  } catch (error) {
    if (error.name === "AbortError") throw error;

    console.error("Sonari artist tracks failed:", error);
    return [];
  }
}

// ----------------------------------------
// RELATED TRACKS
// ----------------------------------------

const RELATED_LIMIT = 20;
const MAX_SAME_ARTIST = 5;
const relatedCache = new Map();

function getTrackKey(track) {
  return `${compactText(cleanTitle(track.title))}|${compactText(
    track.artist
  )}`;
}

// Takes `every` songs from `main`, then one from `extra`, and repeats.
function mixLists(main, extra, every = 2) {
  const out = [];
  let m = 0;
  let e = 0;

  while (m < main.length || e < extra.length) {
    for (let i = 0; i < every && m < main.length; i++) {
      out.push(main[m++]);
    }

    if (e < extra.length) out.push(extra[e++]);
  }

  return out;
}

// Stops the same artist playing twice in a row when possible.
function separateSameArtist(list) {
  const remaining = [...list];
  const out = [];

  while (remaining.length > 0) {
    const last = out[out.length - 1];

    let index = remaining.findIndex(
      (track) =>
        !last ||
        compactText(track.artist) !== compactText(last.artist)
    );

    if (index === -1) index = 0;

    out.push(remaining.splice(index, 1)[0]);
  }

  return out;
}

function scoreRelated(track) {
  const chart =
    getSongChartWeight(track.title, track.artist) * 30 +
    Math.min(2, getArtistChartWeight(track.artist)) * 7;

  return (
    chart + getFamiliarityBoost(track) - getJunkPenalty(track, "")
  );
}

function rankRelated(tracks) {
  return tracks
    .filter((track) => getJunkPenalty(track, "") < 30)
    .map((track, index) => ({
      track,
      index,
      score: scoreRelated(track),
    }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((item) => item.track);
}

async function buildRelatedPool(seed, options) {
  await waitForPopularity();

  const genre = seed.genres?.[0] ?? "";

  const [artistTracks, genreItems] = await Promise.all([
    seed.artistId ? getSonariArtistTracks(seed.artistId, options) : [],
    genre
      ? itunesList(
          { term: genre, entity: "song", limit: 50 },
          options
        )
      : [],
  ]);

  // Searching a genre word also matches song titles, so keep only
  // tracks whose real genre is the same.
  const genreTracks = genreItems
    .filter((item) => item.trackId)
    .map(normalizeTrack)
    .filter((track) => track.genres[0] === genre);

  return { artistTracks, genreTracks };
}

export async function getRelatedTracks(
  seed,
  { limit = RELATED_LIMIT, exclude = [], signal } = {}
) {
  if (!seed?.id) return [];

  const cacheKey = String(seed.id);
  let pool = relatedCache.get(cacheKey);

  if (!pool) {
    pool = await buildRelatedPool(seed, { signal });

    if (relatedCache.size > 40) {
      relatedCache.delete(relatedCache.keys().next().value);
    }

    relatedCache.set(cacheKey, pool);
  }

  const seen = new Set([seed, ...exclude].map(getTrackKey));

  const keepNew = (track) => {
    const key = getTrackKey(track);

    if (seen.has(key)) return false;

    seen.add(key);
    return true;
  };

  const sameGenre = rankRelated(pool.genreTracks);
  const sameArtist = rankRelated(pool.artistTracks).slice(
    0,
    sameGenre.length > 0 ? MAX_SAME_ARTIST : limit
  );

  const mixed = mixLists(sameGenre, sameArtist, 2).filter(keepNew);

  return separateSameArtist(mixed).slice(0, limit);
}

// ----------------------------------------
// ARTIST PHOTOS
// ----------------------------------------

const ARTIST_PHOTO_CACHE_KEY = "sonari-artist-photos-v1";
const ARTIST_PHOTO_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const artistPhotoRequests = new Map();

// "Rema (musician)" -> "Rema"
function stripBrackets(title) {
  return String(title ?? "").replace(/\s*\([^)]*\)\s*$/, "");
}

async function fetchArtistPhoto(name) {
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    origin: "*",
    generator: "search",
    gsrsearch: `${name} musician`,
    gsrnamespace: "0",
    gsrlimit: "5",
    prop: "pageimages",
    piprop: "thumbnail",
    pithumbsize: "800",
  });

  const response = await fetch(
    `https://en.wikipedia.org/w/api.php?${params.toString()}`
  );

  if (!response.ok) {
    throw new Error(`Photo lookup failed: ${response.status}`);
  }

  const data = await response.json();

  const pages = Object.values(data?.query?.pages ?? {}).sort(
    (a, b) => a.index - b.index
  );

  const wanted = compactText(name);

  // Only accept a page whose title really is this artist.
  const match = pages.find(
    (page) =>
      page.thumbnail?.source &&
      compactText(stripBrackets(page.title)) === wanted
  );

  return match?.thumbnail?.source ?? "";
}

export function getArtistPhoto(name) {
  const key = compactText(name);

  if (!key) return Promise.resolve("");

  const cache = readStorage(ARTIST_PHOTO_CACHE_KEY, {});
  const saved = cache[key];

  if (saved && Date.now() - saved.savedAt < ARTIST_PHOTO_MAX_AGE_MS) {
    return Promise.resolve(saved.url);
  }

  // Two cards asking for the same artist share one request.
  if (artistPhotoRequests.has(key)) return artistPhotoRequests.get(key);

  const request = fetchArtistPhoto(name)
    .then((url) => {
      writeStorage(ARTIST_PHOTO_CACHE_KEY, {
        ...readStorage(ARTIST_PHOTO_CACHE_KEY, {}),
        [key]: { url, savedAt: Date.now() },
      });

      return url;
    })
    .catch(() => "") // failures aren't cached, so they retry next time
    .finally(() => artistPhotoRequests.delete(key));

  artistPhotoRequests.set(key, request);

  return request;
}

// ----------------------------------------
// GET ONE ALBUM (with its tracks)
// ----------------------------------------

function getProviderAlbumId(albumId) {
  return String(albumId ?? "").replace(/^itunes-album-/, "");
}

export async function getSonariAlbum(albumId, options = {}) {
  const providerAlbumId = getProviderAlbumId(albumId);

  if (!providerAlbumId) return null;

  try {
    const data = await requestItunes(
      "lookup",
      { id: providerAlbumId, entity: "song", limit: 200 },
      options
    );

    const results = data.results ?? [];

    // The first result is the album itself; the rest are its songs.
    const album = normalizeAlbum(
      results.find((item) => item.wrapperType === "collection")
    );

    if (!album) return null;

    const tracks = results
      .filter((item) => item.trackId && item.wrapperType === "track")
      .sort(
        (a, b) =>
          (a.discNumber ?? 1) - (b.discNumber ?? 1) ||
          (a.trackNumber ?? 0) - (b.trackNumber ?? 0)
      )
      .map(normalizeTrack);

    return { album, tracks };
  } catch (error) {    if (error.name === "AbortError") throw error;

    console.error("Sonari album lookup failed:", error);
    return null;
  }
}