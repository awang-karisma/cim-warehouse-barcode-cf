import { mkdirSync, mkdtempSync, readFileSync, existsSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { usePrebuiltDocs } from './prebuilt-docs.ts';

let root: string;
const write = (path: string, content: string) => {
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(path, content);
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'prebuilt-docs-'));
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('usePrebuiltDocs', () => {
  it('replaces the served docs with the prebuilt copy', () => {
    const prebuilt = join(root, 'prebuilt-docs');
    const served = join(root, 'public', 'docs');
    write(join(prebuilt, 'index.html'), 'prebuilt');
    write(join(prebuilt, 'id', 'index.html'), 'prebuilt id');
    write(join(served, 'stale.html'), 'stale');

    usePrebuiltDocs(prebuilt, served);

    expect(readFileSync(join(served, 'index.html'), 'utf8')).toBe('prebuilt');
    expect(readFileSync(join(served, 'id', 'index.html'), 'utf8')).toBe('prebuilt id');
    expect(existsSync(join(served, 'stale.html'))).toBe(false);
  });

  it('accepts docs already in place', () => {
    const served = join(root, 'public', 'docs');
    write(join(served, 'index.html'), 'built');

    usePrebuiltDocs(served, served);

    expect(readFileSync(join(served, 'index.html'), 'utf8')).toBe('built');
  });

  it('fails when the prebuilt folder holds no built docs', () => {
    const prebuilt = join(root, 'prebuilt-docs');
    mkdirSync(prebuilt);

    expect(() => usePrebuiltDocs(prebuilt, join(root, 'public', 'docs'))).toThrow(/index\.html/);
    expect(() => usePrebuiltDocs(join(root, 'missing'), join(root, 'public', 'docs'))).toThrow(/index\.html/);
  });
});
