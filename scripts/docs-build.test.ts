import { describe, expect, it } from 'vitest';
import { buildDocs, type DocsBuildIo } from './docs-build.ts';

function fakeIo(failing?: Error) {
  const calls: string[] = [];
  const io: DocsBuildIo = {
    run: (...args) => {
      calls.push(args.join(' '));
      if (failing) throw failing;
    },
    usePrebuilt: (dir) => calls.push(`use prebuilt ${dir}`),
    log: () => {},
  };
  return { io, calls };
}

describe('buildDocs', () => {
  it('builds the Astro docs with the committed screenshots, without capturing', () => {
    const { io, calls } = fakeIo();
    buildDocs(undefined, io);
    expect(calls).toEqual(['--dir docs build']);
  });

  it('fails when the Astro build fails', () => {
    const { io } = fakeIo(new Error('Command failed: pnpm --dir docs build'));
    expect(() => buildDocs(undefined, io)).toThrow('Command failed: pnpm --dir docs build');
  });

  it('uses prebuilt docs instead of building', () => {
    const { io, calls } = fakeIo();
    buildDocs('/tmp/prebuilt', io);
    expect(calls).toEqual(['use prebuilt /tmp/prebuilt']);
  });
});
