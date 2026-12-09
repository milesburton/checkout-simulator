import { BUILD, describeBuild } from '../buildInfo';

/** Fills in the version, commit and build date in the bar along the bottom of the page. */
export function fillStatusBar(root: HTMLElement): void {
  const build = describeBuild(BUILD);
  const version = root.querySelector<HTMLElement>('#build-version');
  const commit = root.querySelector<HTMLAnchorElement>('#build-commit');
  const date = root.querySelector<HTMLTimeElement>('#build-date');
  const repo = root.querySelector<HTMLAnchorElement>('#repo-link');
  if (version) version.textContent = build.version;
  if (commit) {
    if (build.commit) {
      commit.textContent = build.commit.label;
      commit.href = build.commit.href;
    } else {
      commit.hidden = true;
    }
  }
  if (date) {
    date.textContent = `built ${build.date}`;
    date.dateTime = build.date;
  }
  if (repo) repo.href = build.repo;
}
