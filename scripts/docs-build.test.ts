import { describe, expect, it } from 'vitest';
import { buildDocs, type DocsBuildIo } from './docs-build.ts';

function fakeIo(failing: Partial<Record<'docs:screenshots' | 'build', Error>> = {}) {
  const calls: string[] = [];
  const io: DocsBuildIo = {
    run: (...args) => {
      calls.push(args.join(' '));
      const failure = failing[args.at(-1) as 'docs:screenshots' | 'build'];
      if (failure) throw failure;
    },
    clearScreenshots: () => calls.push('clear screenshots'),
    usePrebuilt: (dir) => calls.push(`use prebuilt ${dir}`),
    warn: (message) => calls.push(`warn ${message}`),
    log: () => {},
  };
  return { io, calls };
}

describe('buildDocs', () => {
  it('captures the screenshots, then builds the Astro docs', () => {
    const { io, calls } = fakeIo();
    buildDocs(undefined, io);
    expect(calls).toEqual(['docs:screenshots', '--dir docs build']);
  });

  it('builds the docs without screenshots when the capture process itself crashes', () => {
    // execFileSync's error when `node capture.ts` dies (bad fixture, failed import, …).
    const crash = new Error('Command failed: pnpm docs:screenshots\nSyntaxError: Unexpected token in fixture.json');
    const { io, calls } = fakeIo({ 'docs:screenshots': crash });
    expect(() => buildDocs(undefined, io)).not.toThrow();
    expect(calls).toEqual([
      'docs:screenshots',
      'warn the screenshot capture crashed (Command failed: pnpm docs:screenshots); building the docs without screenshots',
      'clear screenshots',
      '--dir docs build',
    ]);
  });

  it('fails when the Astro build fails', () => {
    const { io } = fakeIo({ build: new Error('Command failed: pnpm --dir docs build') });
    expect(() => buildDocs(undefined, io)).toThrow('Command failed: pnpm --dir docs build');
  });

  it('uses prebuilt docs instead of capturing and building', () => {
    const { io, calls } = fakeIo();
    buildDocs('/tmp/prebuilt', io);
    expect(calls).toEqual(['use prebuilt /tmp/prebuilt']);
  });
});
