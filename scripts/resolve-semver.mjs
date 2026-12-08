import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const SEMVER_RE = /^v?(\d+)\.(\d+)\.(\d+)$/;
const BREAKING_HEADER_RE = /^[a-zA-Z0-9_-]+(?:\([^)]+\))?!:/;
const BREAKING_BODY_RE = /^BREAKING[ -]CHANGE:\s*/m;
const FEAT_HEADER_RE = /^feat(?:\([^)]+\))?:/i;

export function parseSemver(raw) {
  if (typeof raw !== 'string') return null;
  const match = SEMVER_RE.exec(raw.trim());
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
  };
}

export function formatSemver(v) {
  return `${v.major}.${v.minor}.${v.patch}`;
}

export function detectBumpType(commits) {
  if (!Array.isArray(commits) || commits.length === 0) {
    return 'none';
  }
  let bump = 'patch';
  for (const commit of commits) {
    const subject = commit.subject ?? '';
    const body = commit.body ?? '';
    if (BREAKING_HEADER_RE.test(subject) || BREAKING_BODY_RE.test(body)) {
      return 'major';
    }
    if (FEAT_HEADER_RE.test(subject)) {
      bump = 'minor';
    }
  }
  return bump;
}

export function bumpSemver(base, bump) {
  switch (bump) {
    case 'none':
      return formatSemver(base);
    case 'major':
      return `${base.major + 1}.0.0`;
    case 'minor':
      return `${base.major}.${base.minor + 1}.0`;
    case 'patch':
      return `${base.major}.${base.minor}.${base.patch + 1}`;
    default:
      throw new Error(`Unknown bump type: ${bump}`);
  }
}

export function resolveVersionFromGitState({
  channel,
  latestTag,
  hasOriginMain = false,
  totalCommitCount = 0,
  commits = [],
  shortSha,
  packageVersion = '1.0.0',
}) {
  if (channel !== 'dev' && channel !== 'prod') {
    throw new Error(`Unsupported channel "${channel}". Expected "dev" or "prod".`);
  }
  const safeSha = (shortSha || 'unknown').trim();

  if (latestTag) {
    const base = parseSemver(latestTag);
    if (!base) {
      throw new Error(`Latest tag "${latestTag}" is not valid vX.Y.Z semver.`);
    }
    const bump = detectBumpType(commits);

    if (channel === 'prod') {
      if (bump === 'none') {
        const version = formatSemver(base);
        return {
          version,
          tag: `v${version}`,
          previousTag: latestTag,
          bump,
          shouldTag: false,
        };
      }
      const version = bumpSemver(base, bump);
      return {
        version,
        tag: `v${version}`,
        previousTag: latestTag,
        bump,
        shouldTag: true,
      };
    }

    const nextCore = bump === 'none' ? formatSemver(base) : bumpSemver(base, bump);
    return {
      version: `${nextCore}-dev.${commits.length}.g${safeSha}`,
      tag: '',
      previousTag: latestTag,
      bump,
      shouldTag: false,
    };
  }

  const base = parseSemver(packageVersion) ?? { major: 0, minor: 0, patch: 0 };
  if (channel === 'prod') {
    const version = formatSemver(base);
    return {
      version,
      tag: `v${version}`,
      previousTag: '',
      bump: 'initial',
      shouldTag: true,
    };
  }

  if (hasOriginMain) {
    const bump = detectBumpType(commits);
    const nextCore = bump === 'none' ? formatSemver(base) : bumpSemver(base, bump);
    return {
      version: `${nextCore}-dev.${commits.length}.g${safeSha}`,
      tag: '',
      previousTag: '',
      bump: bump === 'none' ? 'initial' : bump,
      shouldTag: false,
    };
  }

  const version = formatSemver(base);
  return {
    version: `${version}-dev.${totalCommitCount}.g${safeSha}`,
    tag: '',
    previousTag: '',
    bump: 'initial',
    shouldTag: false,
  };
}

function git(args) {
  return execFileSync('git', args, { encoding: 'utf8' }).trim();
}

function tryGit(args) {
  try {
    return execFileSync('git', args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
}

export function readCommitsInRange(range) {
  const args = ['log', '--format=%H%x1f%s%x1f%b%x1e'];
  if (range) {
    args.push(range);
  }
  const raw = execFileSync('git', args, { encoding: 'utf8' });
  if (!raw.trim()) return [];
  return raw
    .split('\x1e')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const [hash = '', subject = '', body = ''] = entry.split('\x1f');
      return { hash, subject, body };
    });
}

function findLatestStableTag() {
  const output = tryGit([
    'tag',
    '--merged',
    'HEAD',
    '--list',
    'v[0-9]*.[0-9]*.[0-9]*',
    '--sort=-v:refname',
  ]);
  if (!output) return null;
  for (const line of output.split('\n')) {
    const trimmed = line.trim();
    if (SEMVER_RE.test(trimmed)) {
      return trimmed;
    }
  }
  return null;
}

function parseCliArgs(argv) {
  let channel = process.env.SEMVER_CHANNEL || '';
  let githubOutput = process.env.GITHUB_OUTPUT || '';

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--channel' && argv[i + 1]) {
      channel = argv[i + 1];
      i += 1;
    } else if (arg === '--github-output' && argv[i + 1]) {
      githubOutput = argv[i + 1];
      i += 1;
    }
  }
  return { channel, githubOutput };
}

function main() {
  const { channel, githubOutput } = parseCliArgs(process.argv.slice(2));
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const latestTag = findLatestStableTag();
  const shortSha = git(['rev-parse', '--short=7', 'HEAD']);
  const originMainExists = tryGit(['rev-parse', '--verify', 'origin/main']) !== null;
  const totalCommitCount = Number(git(['rev-list', '--count', 'HEAD'])) || 0;

  let commits = [];
  if (latestTag) {
    commits = readCommitsInRange(`${latestTag}..HEAD`);
  } else if (channel === 'dev' && originMainExists) {
    commits = readCommitsInRange('origin/main..HEAD');
  }

  const resolved = resolveVersionFromGitState({
    channel,
    latestTag,
    hasOriginMain: originMainExists,
    totalCommitCount,
    commits,
    shortSha,
    packageVersion: pkg.version,
  });

  if (githubOutput) {
    const lines = [
      `version=${resolved.version}`,
      `tag=${resolved.tag}`,
      `previous_tag=${resolved.previousTag}`,
      `bump=${resolved.bump}`,
      `should_tag=${resolved.shouldTag ? 'true' : 'false'}`,
    ];
    appendFileSync(githubOutput, `${lines.join('\n')}\n`);
  }

  process.stdout.write(`${JSON.stringify(resolved, null, 2)}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
