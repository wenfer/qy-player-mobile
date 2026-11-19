/**
 * NFO Metadata Parser for Kodi / Jellyfin / Emby XML NFO files.
 * Pure TypeScript implementation without heavy DOM or native XML dependencies.
 */

export interface NfoActor {
  name: string;
  role?: string;
  thumb?: string;
}

export interface NfoMetadata {
  type: 'movie' | 'tvshow' | 'episode' | 'unknown';
  title: string;
  originalTitle?: string;
  sortTitle?: string;
  year?: number;
  releaseDate?: string;
  rating?: number;
  plot?: string;
  tagline?: string;
  runtimeMinutes?: number;
  mpaa?: string;
  genres: string[];
  directors: string[];
  writers: string[];
  actors: NfoActor[];
  poster?: string;
  fanart?: string;
  season?: number;
  episode?: number;
  studio?: string;
}

/**
 * Strips CDATA and decodes standard XML entities
 */
function cleanXmlText(text: string): string {
  if (!text) return '';
  return text
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => {
      const num = parseInt(code, 10);
      return !isNaN(num) && num > 0 ? String.fromCharCode(num) : '';
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const num = parseInt(hex, 16);
      return !isNaN(num) && num > 0 ? String.fromCharCode(num) : '';
    })
    .trim();
}

/**
 * Extracts the first matching content of a tag <tag>...</tag>
 */
function getTagContent(xml: string, tagName: string): string | undefined {
  const regex = new RegExp(`<${tagName}(?:\\s+[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = xml.match(regex);
  return match ? cleanXmlText(match[1]) : undefined;
}

/**
 * Extracts all matching contents of a tag <tag>...</tag>
 */
function getAllTagContents(xml: string, tagName: string): string[] {
  const regex = new RegExp(`<${tagName}(?:\\s+[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'gi');
  const results: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(xml)) !== null) {
    const val = cleanXmlText(match[1]);
    if (val) results.push(val);
  }
  return results;
}

/**
 * Extracts actors from <actor> tags
 */
function extractActors(xml: string): NfoActor[] {
  const actorBlockRegex = /<actor(?:\s+[^>]*)?>([\s\S]*?)<\/actor>/gi;
  const actors: NfoActor[] = [];
  let match: RegExpExecArray | null;

  while ((match = actorBlockRegex.exec(xml)) !== null) {
    const block = match[1];
    const name = getTagContent(block, 'name');
    if (name) {
      const role = getTagContent(block, 'role');
      const thumb = getTagContent(block, 'thumb');
      actors.push({
        name,
        role: role || undefined,
        thumb: thumb || undefined,
      });
    }
  }

  return actors;
}

/**
 * Extracts poster and fanart from <thumb> or <fanart> tags
 */
function extractArtworks(xml: string): { poster?: string; fanart?: string } {
  let poster: string | undefined;
  let fanart: string | undefined;

  // 1. Poster thumb: <thumb aspect="poster">...</thumb> or standalone <poster> or first <thumb>
  const posterTag = getTagContent(xml, 'poster');
  if (posterTag && posterTag.startsWith('http')) {
    poster = posterTag;
  } else {
    const posterMatch = xml.match(/<thumb[^>]*aspect=["']poster["'][^>]*>([\s\S]*?)<\/thumb>/i);
    if (posterMatch) {
      poster = cleanXmlText(posterMatch[1]);
    } else {
      const plainThumb = getTagContent(xml, 'thumb');
      if (plainThumb && plainThumb.startsWith('http')) {
        poster = plainThumb;
      }
    }
  }

  // 2. Fanart: <fanart><thumb>...</thumb></fanart> or <fanart>...</fanart>
  const fanartBlockMatch = xml.match(/<fanart(?:\s+[^>]*)?>([\s\S]*?)<\/fanart>/i);
  if (fanartBlockMatch) {
    const innerThumb = getTagContent(fanartBlockMatch[1], 'thumb');
    if (innerThumb && innerThumb.startsWith('http')) {
      fanart = innerThumb;
    } else {
      const plain = cleanXmlText(fanartBlockMatch[1]);
      if (plain.startsWith('http')) fanart = plain;
    }
  }

  return { poster, fanart };
}

/**
 * Parses raw XML string of an NFO file into structured NfoMetadata
 */
export function parseNfo(xmlContent: string): NfoMetadata {
  if (!xmlContent || typeof xmlContent !== 'string') {
    return {
      type: 'unknown',
      title: '',
      genres: [],
      directors: [],
      writers: [],
      actors: [],
    };
  }

  // Detect NFO type
  let type: NfoMetadata['type'] = 'unknown';
  if (/<movie(?:\s+[^>]*)?>/i.test(xmlContent)) {
    type = 'movie';
  } else if (/<tvshow(?:\s+[^>]*)?>/i.test(xmlContent)) {
    type = 'tvshow';
  } else if (/<episodedetails(?:\s+[^>]*)?>/i.test(xmlContent)) {
    type = 'episode';
  }

  const title = getTagContent(xmlContent, 'title') || getTagContent(xmlContent, 'name') || '';
  const originalTitle = getTagContent(xmlContent, 'originaltitle');
  const sortTitle = getTagContent(xmlContent, 'sorttitle');

  // Year & dates
  const yearStr = getTagContent(xmlContent, 'year');
  const year = yearStr ? parseInt(yearStr, 10) : undefined;
  const releaseDate = getTagContent(xmlContent, 'releasedate') || getTagContent(xmlContent, 'premiered');

  // Rating
  const ratingStr = getTagContent(xmlContent, 'rating');
  let rating: number | undefined;
  if (ratingStr) {
    const parsed = parseFloat(ratingStr);
    if (!isNaN(parsed)) rating = Math.round(parsed * 10) / 10;
  }

  // Plot / Overview
  const plot = getTagContent(xmlContent, 'plot') || getTagContent(xmlContent, 'overview');
  const tagline = getTagContent(xmlContent, 'tagline');

  // Runtime
  const runtimeStr = getTagContent(xmlContent, 'runtime');
  let runtimeMinutes: number | undefined;
  if (runtimeStr) {
    const parsedRuntime = parseInt(runtimeStr, 10);
    if (!isNaN(parsedRuntime)) runtimeMinutes = parsedRuntime;
  }

  const mpaa = getTagContent(xmlContent, 'mpaa');
  const studio = getTagContent(xmlContent, 'studio');

  // Series Season & Episode
  const seasonStr = getTagContent(xmlContent, 'season');
  const episodeStr = getTagContent(xmlContent, 'episode');
  const season = seasonStr ? parseInt(seasonStr, 10) : undefined;
  const episode = episodeStr ? parseInt(episodeStr, 10) : undefined;

  // Collections & Arrays
  const genres = getAllTagContents(xmlContent, 'genre');
  const directors = getAllTagContents(xmlContent, 'director');
  const writers = getAllTagContents(xmlContent, 'writer');
  const actors = extractActors(xmlContent);
  const artworks = extractArtworks(xmlContent);

  return {
    type,
    title,
    originalTitle: originalTitle || undefined,
    sortTitle: sortTitle || undefined,
    year: !isNaN(year as number) ? year : undefined,
    releaseDate: releaseDate || undefined,
    rating: rating !== undefined ? rating : undefined,
    plot: plot || undefined,
    tagline: tagline || undefined,
    runtimeMinutes,
    mpaa: mpaa || undefined,
    genres,
    directors,
    writers,
    actors,
    poster: artworks.poster,
    fanart: artworks.fanart,
    season: !isNaN(season as number) ? season : undefined,
    episode: !isNaN(episode as number) ? episode : undefined,
    studio: studio || undefined,
  };
}
