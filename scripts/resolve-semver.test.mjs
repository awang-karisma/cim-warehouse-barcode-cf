import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  bumpSemver,
  detectBumpType,
  parseSemver,
  resolveVersionFromGitState,
} from './resolve-semver.mjs';

describe('resolve-semver', () => {
  it('parses valid semver tags and rejects prereleases', () => {
    assert.deepEqual(parseSemver('v1.2.3'), { major: 1, minor: 2, patch: 3 });
    assert.deepEqual(parseSemver('1.0.0'), { major: 1, minor: 0, patch: 0 });
    assert.equal(parseSemver('v1.2.3-dev.1'), null);
    assert.equal(parseSemver('invalid'), null);
  });

  it('detects major, minor, patch, and none bumps from conventional commits', () => {
    assert.equal(detectBumpType([]), 'none');
    assert.equal(
      detectBumpType([{ subject: 'chore: update deps', body: '' }]),
      'patch',
    );
    assert.equal(
      detectBumpType([
        { subject: 'fix: handle empty lot', body: '' },
        { subject: 'feat(opname): add barcode scan', body: '' },
      ]),
      'minor',
    );
    assert.equal(
      detectBumpType([
        { subject: 'feat: minor', body: '' },
        { subject: 'refactor(api)!: change payload', body: '' },
      ]),
      'major',
    );
    assert.equal(
      detectBumpType([
        {
          subject: 'feat: drop legacy field',
          body: 'Some details\n\nBREAKING CHANGE: removed legacy field',
        },
      ]),
      'major',
    );
  });

  it('bumps semver numbers accurately', () => {
    const base = { major: 1, minor: 2, patch: 3 };
    assert.equal(bumpSemver(base, 'none'), '1.2.3');
    assert.equal(bumpSemver(base, 'patch'), '1.2.4');
    assert.equal(bumpSemver(base, 'minor'), '1.3.0');
    assert.equal(bumpSemver(base, 'major'), '2.0.0');
  });

  it('handles initial prod release without existing tags', () => {
    const res = resolveVersionFromGitState({
      channel: 'prod',
      latestTag: null,
      shortSha: '8f70910',
      packageVersion: '1.0.0',
    });
    assert.deepEqual(res, {
      version: '1.0.0',
      tag: 'v1.0.0',
      previousTag: '',
      bump: 'initial',
      shouldTag: true,
    });
  });

  it('computes prod release and skips re-tagging when HEAD matches latest tag', () => {
    const tagged = resolveVersionFromGitState({
      channel: 'prod',
      latestTag: 'v1.0.0',
      commits: [],
      shortSha: '8f70910',
    });
    assert.equal(tagged.version, '1.0.0');
    assert.equal(tagged.shouldTag, false);

    const next = resolveVersionFromGitState({
      channel: 'prod',
      latestTag: 'v1.0.0',
      commits: [{ subject: 'feat(ci): add workflow', body: '' }],
      shortSha: 'abc1234',
    });
    assert.deepEqual(next, {
      version: '1.1.0',
      tag: 'v1.1.0',
      previousTag: 'v1.0.0',
      bump: 'minor',
      shouldTag: true,
    });
  });

  it('computes dev prerelease semver without requesting a tag', () => {
    const devWithTag = resolveVersionFromGitState({
      channel: 'dev',
      latestTag: 'v1.0.0',
      commits: [
        { subject: 'feat: add preview', body: '' },
        { subject: 'fix: polish alignment', body: '' },
      ],
      shortSha: '065308a',
    });
    assert.deepEqual(devWithTag, {
      version: '1.1.0-dev.2.g065308a',
      tag: '',
      previousTag: 'v1.0.0',
      bump: 'minor',
      shouldTag: false,
    });

    const devBeforeFirstTag = resolveVersionFromGitState({
      channel: 'dev',
      latestTag: null,
      hasOriginMain: true,
      commits: [{ subject: 'feat: first dev feature', body: '' }],
      shortSha: '065308a',
      packageVersion: '1.0.0',
    });
    assert.deepEqual(devBeforeFirstTag, {
      version: '1.1.0-dev.1.g065308a',
      tag: '',
      previousTag: '',
      bump: 'minor',
      shouldTag: false,
    });
  });
});
