import { describe, expect, it } from 'vitest';
import { BUILD, describeBuild } from '../src/buildInfo';

const repo = 'https://github.com/milesburton/checkout-simulator';

describe('describeBuild', () => {
  it('links the short commit id to its page', () => {
    const build = describeBuild({
      version: '1.2.3',
      sha: 'ABCDEF1234567',
      date: '2026-12-09',
      repo,
    });
    expect(build.version).toBe('v1.2.3');
    expect(build.commit).toEqual({ label: 'abcdef1', href: `${repo}/commit/abcdef1234567` });
    expect(build.date).toBe('2026-12-09');
    expect(build.repo).toBe(repo);
  });

  it('leaves the commit out when there is none', () => {
    expect(
      describeBuild({ version: '1.0.0', sha: '', date: '2026-12-09', repo }).commit,
    ).toBeNull();
    expect(
      describeBuild({ version: '1.0.0', sha: 'dev', date: '2026-12-09', repo }).commit,
    ).toBeNull();
  });

  it('is given the package version and today by the build', () => {
    expect(BUILD.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(BUILD.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(BUILD.repo).toBe(repo);
  });
});
