import { readStorage, writeStorage } from "../utils/storage";

const PIPED_SEARCH_ENDPOINTS = ["/api/piped"];
const YOUTUBE_API_KEY = import.meta.env.VITE_YOUTUBE_API_KEY;
const YOUTUBE_SEARCH_URL = "https://www.googleapis.com/youtube/v3/search";
const PIPED_COOLDOWN_MS = 2 * 60 * 1000;

// When Piped fails, skip it for a couple of minutes instead of making
// every song wait for it.
let pipedDownUntil = 0;

const STREAM_CACHE_KEY = "sonari-stream-cache-v1";
const STREAM_CACHE_MAX_AGE_MS = 60 * 24 * 60 * 60 * 1000;
const STREAM_CACHE_MAX_ENTRIES = 500;

const streamCache = new Map(); // key -> { videoId, matched, savedAt }
const inflight = new Map(); // key -> promise for a lookup already running
const BLOCKED_VIDEOS_KEY = "sonari-blocked-videos-v1";
const MAX_BLOCKED_VIDEOS = 1000;

// Videos YouTube refuses to play inside our player. Remembered for good.
const blockedVideos = new Set(readStorage(BLOCKED_VIDEOS_KEY, []));

export function markVideoBlocked(videoId) {
  if (!videoId) return;

  blockedVideos.add(videoId);

  // A Set remembers insertion order, so the oldest entry comes first.
  while (blockedVideos.size > MAX_BLOCKED_VIDEOS) {
    blockedVideos.delete(blockedVideos.values().next().value);
  }

  writeStorage(BLOCKED_VIDEOS_KEY, [...blockedVideos]);
}

function loadStreamCache() {
  const saved = readStorage(STREAM_CACHE_KEY, {});
  const now = Date.now();

  Object.entries(saved).forEach(([key, entry]) => {
    if (entry?.videoId && now - entry.savedAt < STREAM_CACHE_MAX_AGE_MS) {
      streamCache.set(key, entry);
    }
  });
}

function saveStreamCache() {
  // A Map remembers insertion order, so the oldest entries come first.
  while (streamCache.size > STREAM_CACHE_MAX_ENTRIES) {
    streamCache.delete(streamCache.keys().next().value);
  }

  writeStorage(STREAM_CACHE_KEY, Object.fromEntries(streamCache));
}

loadStreamCache();

function normalizeText(value = "") {
  return String(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\b(feat|ft|featuring)\b.*/gi, "")
    .replace(/\(.*?\)|\[.*?\]/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function getTokens(value = "") {
  const norm = normalizeText(value);
  return norm ? norm.split(" ").filter(Boolean) : [];
}

function decodeHtmlEntities(str = "") {
  return String(str)
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function hasArtistMatch(targetArtist, candidateArtist, rawCandidateTitle) {
  const normTargetArtist = normalizeText(targetArtist);
  if (!normTargetArtist) return true;

  const normCandidateArtist = normalizeText(candidateArtist)
    .replace(/\btopic\b/g, "")
    .replace(/\bvevo\b/g, "")
    .replace(/\bofficial\b/g, "")
    .trim();

  const normCandidateFullTitle = normalizeText(rawCandidateTitle);

  if (
    normCandidateArtist.includes(normTargetArtist) ||
    normTargetArtist.includes(normCandidateArtist) ||
    normCandidateFullTitle.includes(normTargetArtist)
  ) {
    return true;
  }

  const targetTokens = getTokens(normTargetArtist).filter((t) => t.length > 1);
  if (!targetTokens.length) return true;

  const matchedTokens = targetTokens.filter(
    (t) =>
      normCandidateArtist.split(" ").includes(t) ||
      normCandidateFullTitle.split(" ").includes(t)
  );

  return matchedTokens.length >= Math.ceil(targetTokens.length * 0.6);
}

function scoreCandidate({
  targetTitle,
  targetArtist,
  targetDurationMs,
  candidateTitle,
  candidateArtist,
  candidateDurationMs,
}) {
  const rawTargetTitle = String(targetTitle || "").toLowerCase();
  const rawCandidateTitle = decodeHtmlEntities(
    String(candidateTitle || "")
  ).toLowerCase();

  const hardRejectFlags = [
    "karaoke",
    "tribute",
    "ringtone",
    "8d audio",
    "nightcore",
  ];
  for (const flag of hardRejectFlags) {
    if (rawCandidateTitle.includes(flag) && !rawTargetTitle.includes(flag)) {
      return -Infinity;
    }
  }

  if (!hasArtistMatch(targetArtist, candidateArtist, rawCandidateTitle)) {
    return -Infinity;
  }

  const normTargetTitle = normalizeText(rawTargetTitle);
  const normCandidateTitle = normalizeText(rawCandidateTitle);
  const normTargetArtist = normalizeText(targetArtist);
  const normCandidateArtist = normalizeText(candidateArtist);

  if (!normTargetTitle || !normCandidateTitle) return -Infinity;

  const targetTitleTokens = getTokens(targetTitle);
  const candidateTitleTokens = getTokens(rawCandidateTitle);

  let score = 0;

  if (normCandidateTitle === normTargetTitle) {
    score += 55;
  } else if (
    normCandidateTitle.includes(normTargetTitle) ||
    normTargetTitle.includes(normCandidateTitle)
  ) {
    score += 35;
  }

  const matchedTitleTokens = targetTitleTokens.filter((t) =>
    candidateTitleTokens.includes(t)
  );

  if (targetTitleTokens.length > 0) {
    const ratio = matchedTitleTokens.length / targetTitleTokens.length;
    if (ratio < 0.6 && !normCandidateTitle.includes(normTargetTitle)) {
      return -Infinity;
    }
    score += ratio * 30;
  }

  if (
    normCandidateArtist.includes(normTargetArtist) ||
    normTargetArtist.includes(normCandidateArtist)
  ) {
    score += 25;
  }

    // "Artist - Topic" channels are auto-generated from the distributor's
  // audio, and usually allow embedding, unlike many official video uploads.
  if (/\btopic\b/i.test(candidateArtist)) score += 15;

  const softVariantFlags = [
    "remix",
    "cover",
    "instrumental",
    "sped up",
    "slowed",
    "live",
    "acapella",
    "extended",
  ];

  for (const flag of softVariantFlags) {
    const wanted = rawTargetTitle.includes(flag);
    const present = rawCandidateTitle.includes(flag);
    if (present && !wanted) score -= 35;
    if (present && wanted) score += 15;
  }

  if (
    typeof targetDurationMs === "number" &&
    targetDurationMs > 0 &&
    typeof candidateDurationMs === "number" &&
    candidateDurationMs > 0
  ) {
    const diffSeconds = Math.abs(targetDurationMs - candidateDurationMs) / 1000;
    if (diffSeconds <= 4) score += 25;
    else if (diffSeconds <= 10) score += 12;
    else if (diffSeconds > 20) score -= 30;
  }

  return score;
}

async function fetchWithTimeout(url, timeoutMs = 5000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

// Slow networks often fail once and then succeed, so try one more time.
// A timeout is the exception: waiting another 8 seconds would be worse.
async function fetchWithRetry(url) {
  try {
    return await fetchWithTimeout(url);
  } catch (error) {
    if (error.name === "AbortError") throw error;

    await new Promise((resolve) => setTimeout(resolve, 400));
    return fetchWithTimeout(url);
  }
}

function extractVideoId(item) {
  if (item?.url && item.url.includes("v=")) {
    return item.url.split("v=")[1].split("&")[0];
  }
  return item?.id || null;
}

function getCacheKey(song) {
  return `${normalizeText(song.title)}::${normalizeText(
    song.artist
  )}::${song.durationMs || ""}`;
}

// Instant, no network: returns the remembered answer or null.
export function getCachedStream(song) {
  if (!song) return null;

  const entry = streamCache.get(getCacheKey(song));
  if (!entry) return null;

  return {
    kind: "youtube",
    videoId: entry.videoId,
    source: "cache",
    matched: entry.matched,
  };
}

// Every source is turned into the same shape:
// { videoId, title, uploader, durationMs }
async function searchPiped(song) {
  const cleanTitle = normalizeText(song.title) || song.title;
  const cleanArtist = normalizeText(song.artist) || song.artist;
  const query = encodeURIComponent(`${cleanArtist} ${cleanTitle}`.trim());

  for (const endpoint of PIPED_SEARCH_ENDPOINTS) {
    try {
      const data = await fetchWithRetry(
        `${endpoint}/search?q=${query}&filter=music_songs`
      );
      const items = Array.isArray(data?.items) ? data.items : [];

      return items
        .map((item) => ({
          videoId: extractVideoId(item),
          title: item?.title || "",
          uploader: item?.uploaderName || "",
          durationMs:
            typeof item?.duration === "number" && item.duration > 0
              ? item.duration * 1000
              : null,
        }))
        .filter((candidate) => candidate.videoId);
    } catch (err) {
      console.warn("[Sonari Stream] Search failed:", endpoint, err?.message);
    }
  }

  throw new Error("Piped is unavailable");
}

// YouTube's own search, limited to videos whose owners allow embedding.
// This is what stops error 150 at the source.
async function searchEmbeddable(song) {
  if (!YOUTUBE_API_KEY) return [];

  const params = new URLSearchParams({
    part: "snippet",
    type: "video",
    videoCategoryId: "10",
    videoEmbeddable: "true",
    maxResults: "8",
    q: `${song.artist} ${song.title}`,
    key: YOUTUBE_API_KEY,
  });

  const data = await fetchWithTimeout(
    `${YOUTUBE_SEARCH_URL}?${params.toString()}`,
    8000
  );

  return (data?.items ?? [])
    .map((item) => ({
      videoId: item?.id?.videoId,
      title: item?.snippet?.title || "",
      uploader: item?.snippet?.channelTitle || "",
      durationMs: null, // search results don't include duration
    }))
    .filter((candidate) => candidate.videoId);
}

function rankCandidates(song, candidates) {
  return candidates
    .map((candidate) => ({
      ...candidate,
      score: scoreCandidate({
        targetTitle: song.title,
        targetArtist: song.artist,
        targetDurationMs: song.durationMs,
        candidateTitle: candidate.title,
        candidateArtist: candidate.uploader,
        candidateDurationMs: candidate.durationMs,
      }),
    }))
    .filter(
      (entry) =>
        Number.isFinite(entry.score) &&
        entry.score >= 40 &&
        !blockedVideos.has(entry.videoId)
    )
    .sort((a, b) => b.score - a.score);
}

function toStream(entry, source) {
  return {
    kind: "youtube",
    videoId: entry.videoId,
    source,
    matched: `${entry.title} — ${entry.uploader} (score: ${entry.score})`,
  };
}

// Asks YouTube whether a video may be embedded, without needing an API key.
// Returns "ok", "blocked", or "unknown" (we couldn't tell, so don't guess).
async function checkEmbeddable(videoId) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);

  try {
    const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
    const res = await fetch(
      `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(
        watchUrl
      )}`,
      { signal: controller.signal }
    );

    if (res.ok) return "ok";

    // 401 = the owner disabled embedding. 404 = removed or private.
    if (res.status === 401 || res.status === 404) return "blocked";

    return "unknown";
  } catch {
    // Offline, timed out, or the browser refused the request.
    return "unknown";
  } finally {
    clearTimeout(timer);
  }
}

// Checks the best few matches at once and returns the highest-ranked one
// that is allowed to play. Blocked ones are remembered for good.
async function pickEmbeddable(ranked) {
  const top = ranked.slice(0, 3);
  const verdicts = await Promise.all(
    top.map((entry) => checkEmbeddable(entry.videoId))
  );

  const playable = [];

  top.forEach((entry, index) => {
    if (verdicts[index] === "blocked") {
      markVideoBlocked(entry.videoId);
    } else {
      playable.push(entry);
    }
  });

  return playable[0] ?? null;
}

async function lookupStream(song, { embeddableOnly = false } = {}) {
  // Without an API key there is nothing else to try, so keep using Piped.
  const skipPiped = embeddableOnly && Boolean(YOUTUBE_API_KEY);

  // 1. Piped: free, but slow or down at times.
  if (!skipPiped && Date.now() >= pipedDownUntil) {
    try {
            const ranked = rankCandidates(song, await searchPiped(song));
      const pick = await pickEmbeddable(ranked);

      if (pick) return toStream(pick, "piped");
    } catch {
      pipedDownUntil = Date.now() + PIPED_COOLDOWN_MS;
    }
  }

  // 2. YouTube search, embeddable videos only.
  try {
    const ranked = rankCandidates(song, await searchEmbeddable(song));

    if (ranked.length > 0) return toStream(ranked[0], "youtube-api");
  } catch (err) {
    console.warn("[Sonari Stream] YouTube search failed:", err?.message);
  }

  // 3. Last resort: the 30-second preview.
  if (song.previewUrl) {
    return {
      kind: "audio",
      url: song.previewUrl,
      source: "fallback previewUrl",
      matched: null,
    };
  }

  return null;
}

export function resolveTrackStream(
  song,
  { forceRefresh = false, embeddableOnly = false } = {}
) {
  if (!song) return Promise.resolve(null);

  const key = getCacheKey(song);

  if (!forceRefresh) {
    const cached = getCachedStream(song);
    if (cached) return Promise.resolve(cached);

    // Already being looked up (for example by the prefetcher): share it.
    if (inflight.has(key)) return inflight.get(key);
  }

    const request = lookupStream(song, { embeddableOnly })
    .then((resolved) => {
      // Only a real YouTube match is worth remembering. A preview fallback
      // means the lookup failed, and remembering it would lock the song
      // to 30 seconds even after the network recovers.
      if (resolved?.kind === "youtube") {
        streamCache.delete(key); // re-insert so it counts as newest
        streamCache.set(key, {
          videoId: resolved.videoId,
          matched: resolved.matched,
          savedAt: Date.now(),
        });
        saveStreamCache();
      }

      return resolved;
    })
    .finally(() => inflight.delete(key));

  inflight.set(key, request);

  return request;
}

export function clearCachedStream(song) {
  if (!song) return;

  streamCache.delete(getCacheKey(song));
  saveStreamCache();
}