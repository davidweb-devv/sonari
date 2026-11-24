const PIPED_SEARCH_ENDPOINTS = ["/api/piped"];
const streamCache = new Map();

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

async function fetchWithTimeout(url, timeoutMs = 12000) {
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

function extractVideoId(item) {
  if (item?.url && item.url.includes("v=")) {
    return item.url.split("v=")[1].split("&")[0];
  }
  return item?.id || null;
}

export async function resolveTrackStream(song, { forceRefresh = false } = {}) {
  if (!song) return null;

  const cacheKey = `${normalizeText(song.title)}::${normalizeText(
    song.artist
  )}::${song.durationMs || ""}`;

  if (!forceRefresh && streamCache.has(cacheKey)) {
    return streamCache.get(cacheKey);
  }

  const cleanTitle = normalizeText(song.title) || song.title;
  const cleanArtist = normalizeText(song.artist) || song.artist;
  const query = encodeURIComponent(`${cleanArtist} ${cleanTitle}`.trim());

  let resolved = null;

  for (const endpoint of PIPED_SEARCH_ENDPOINTS) {
    try {
      const data = await fetchWithTimeout(
        `${endpoint}/search?q=${query}&filter=music_songs`
      );
      const items = Array.isArray(data?.items) ? data.items : [];

      const ranked = items
        .map((item) => {
          const videoId = extractVideoId(item);
          if (!videoId) return null;

          const candidateTitle = item?.title || "";
          const candidateArtist = item?.uploaderName || "";
          const candidateDurationMs =
            typeof item?.duration === "number" && item.duration > 0
              ? item.duration * 1000
              : null;

          const score = scoreCandidate({
            targetTitle: song.title,
            targetArtist: song.artist,
            targetDurationMs: song.durationMs,
            candidateTitle,
            candidateArtist,
            candidateDurationMs,
          });

          return { videoId, candidateTitle, candidateArtist, score };
        })
        .filter(
          (entry) => entry && Number.isFinite(entry.score) && entry.score >= 40
        )
        .sort((a, b) => b.score - a.score);

      console.log("[Sonari Stream] YouTube IDs ranked:", ranked);

      if (ranked.length > 0) {
        resolved = {
          kind: "youtube",
          videoId: ranked[0].videoId,
          source: `piped-search (${endpoint})`,
          matched: `${ranked[0].candidateTitle} — ${ranked[0].candidateArtist} (score: ${ranked[0].score})`,
        };
        break;
      }
    } catch (err) {
      console.warn("[Sonari Stream] Search failed:", endpoint, err?.message);
    }
  }

  if (!resolved && song.previewUrl) {
    resolved = {
      kind: "audio",
      url: song.previewUrl,
      source: "fallback previewUrl",
      matched: null,
    };
  }

  console.log("[Sonari Stream] Final decision:", {
    requested: `${song.title} — ${song.artist}`,
    resolved,
  });

  if (resolved) {
    streamCache.set(cacheKey, resolved);
  }

  return resolved;
}

export function clearCachedStream(song) {
  if (!song) return;
  const cacheKey = `${normalizeText(song.title)}::${normalizeText(
    song.artist
  )}::${song.durationMs || ""}`;
  streamCache.delete(cacheKey);
}