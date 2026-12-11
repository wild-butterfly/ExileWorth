export { compareVersions, formatVersion, isNewer, parseVersion } from './version';
export type { Version } from './version';
export {
  RELEASES_API,
  RELEASES_PAGE,
  REPOSITORY,
  releaseVersion,
  selectLatestRelease,
} from './releases';
export type {
  AvailableRelease,
  GitHubAsset,
  GitHubRelease,
  ReleaseDownload,
  UpdatePlatform,
} from './releases';
export { AUTOMATIC_INTERVAL_MS, MANUAL_INTERVAL_MS, checkForUpdate } from './check';
export type {
  CheckOptions,
  FetchResponse,
  UpdateCache,
  UpdateFetch,
  UpdateProblem,
  UpdateStatus,
} from './check';
