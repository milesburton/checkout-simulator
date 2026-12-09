/** What the status bar says about the build. */
export interface Build {
  version: string;
  sha: string;
  date: string;
  repo: string;
}

export interface BuildLinks {
  version: string;
  /** Short commit id and its page on GitHub, or null outside a git checkout. */
  commit: { label: string; href: string } | null;
  date: string;
  repo: string;
}

export const BUILD: Build = {
  version: __APP_VERSION__,
  sha: __COMMIT_SHA__,
  date: __BUILD_DATE__,
  repo: __REPO_URL__,
};

export function describeBuild(build: Build): BuildLinks {
  const sha = /^[0-9a-f]{7,40}$/i.test(build.sha) ? build.sha.toLowerCase() : '';
  return {
    version: `v${build.version}`,
    commit: sha ? { label: sha.slice(0, 7), href: `${build.repo}/commit/${sha}` } : null,
    date: build.date,
    repo: build.repo,
  };
}
