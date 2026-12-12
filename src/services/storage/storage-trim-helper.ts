import { JellyfinItem } from '../api/jellyfin-client';
import { UnifiedMediaItem } from '../media-source/types';

export function trimRawMediaItem(
  raw?: JellyfinItem | UnifiedMediaItem
): JellyfinItem | UnifiedMediaItem | undefined {
  if (!raw || typeof raw !== 'object') return undefined;

  if ('Id' in raw) {
    const trimmed: JellyfinItem = {
      Id: raw.Id,
      Name: raw.Name,
      Type: raw.Type,
    };
    if (raw.Path !== undefined) trimmed.Path = raw.Path;
    if (raw.ParentId !== undefined) trimmed.ParentId = raw.ParentId;
    if (raw.SeriesName !== undefined) trimmed.SeriesName = raw.SeriesName;
    if (raw.SeriesId !== undefined) trimmed.SeriesId = raw.SeriesId;
    if (raw.SeasonName !== undefined) trimmed.SeasonName = raw.SeasonName;
    if (raw.SeasonId !== undefined) trimmed.SeasonId = raw.SeasonId;
    if (raw.IndexNumber !== undefined) trimmed.IndexNumber = raw.IndexNumber;
    if (raw.ParentIndexNumber !== undefined) trimmed.ParentIndexNumber = raw.ParentIndexNumber;
    if (raw.ProductionYear !== undefined) trimmed.ProductionYear = raw.ProductionYear;
    if (raw.OfficialRating !== undefined) trimmed.OfficialRating = raw.OfficialRating;
    if (raw.CommunityRating !== undefined) trimmed.CommunityRating = raw.CommunityRating;
    if (raw.PrimaryImageAspectRatio !== undefined) {
      trimmed.PrimaryImageAspectRatio = raw.PrimaryImageAspectRatio;
    }
    if (raw.ImageTags !== undefined) trimmed.ImageTags = raw.ImageTags;
    if (raw.BackdropImageTags !== undefined) trimmed.BackdropImageTags = raw.BackdropImageTags;
    if (raw.RunTimeTicks !== undefined) trimmed.RunTimeTicks = raw.RunTimeTicks;
    if (raw.UserData !== undefined) trimmed.UserData = raw.UserData;
    return trimmed;
  }

  const trimmedUnified: UnifiedMediaItem = {
    id: raw.id,
    sourceType: raw.sourceType,
    sourceId: raw.sourceId,
    title: raw.title,
    type: raw.type,
  };
  if (raw.path !== undefined) trimmedUnified.path = raw.path;
  if (raw.year !== undefined) trimmedUnified.year = raw.year;
  if (raw.rating !== undefined) trimmedUnified.rating = raw.rating;
  if (raw.durationSeconds !== undefined) trimmedUnified.durationSeconds = raw.durationSeconds;
  if (raw.playbackPositionSeconds !== undefined) {
    trimmedUnified.playbackPositionSeconds = raw.playbackPositionSeconds;
  }
  if (raw.posterUrl !== undefined) trimmedUnified.posterUrl = raw.posterUrl;
  if (raw.backdropUrl !== undefined) trimmedUnified.backdropUrl = raw.backdropUrl;
  if (raw.sizeBytes !== undefined) trimmedUnified.sizeBytes = raw.sizeBytes;
  if (raw.updatedAt !== undefined) trimmedUnified.updatedAt = raw.updatedAt;
  if (raw.isFolder !== undefined) trimmedUnified.isFolder = raw.isFolder;
  if (raw.childCount !== undefined) trimmedUnified.childCount = raw.childCount;
  return trimmedUnified;
}
