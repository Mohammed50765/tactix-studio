export interface AppBuildInfo {
  appName: string;
  version: string;
  buildId: string;
  builtAtIso: string | null;
  commitSha: string | null;
  commitNote: string;
}

/**
 * Returns honest runtime build metadata injected at Vite build time (never fakes a Git SHA).
 */
export function getAppBuildInfo(): AppBuildInfo {
  const version =
    typeof __MAYDAN_APP_VERSION__ === 'string' && __MAYDAN_APP_VERSION__.trim()
      ? __MAYDAN_APP_VERSION__.trim()
      : '1.0.0';
  const buildId =
    typeof __MAYDAN_BUILD_ID__ === 'string' && __MAYDAN_BUILD_ID__.trim()
      ? __MAYDAN_BUILD_ID__.trim()
      : 'dev-local';
  const builtAtIso =
    typeof __MAYDAN_BUILD_TIME__ === 'string' && __MAYDAN_BUILD_TIME__.trim()
      ? __MAYDAN_BUILD_TIME__.trim()
      : null;

  return {
    appName: 'MAYDAN',
    version,
    buildId,
    builtAtIso,
    commitSha: null,
    commitNote: 'Git metadata unavailable in this workspace runtime',
  };
}
