import { describe, expect, it } from 'vitest';
import { visibleLessons } from './course';

const operations = ['start', 'queue', 'design', 'preview', 'session', 'count', 'tracking', 'finish'];

describe('manual lesson visibility', () => {
  it.each([
    { permissions: [], administration: [] },
    { permissions: ['user:read'], administration: ['users'] },
    { permissions: ['role:read'], administration: ['roles'] },
    { permissions: ['user:read', 'role:read'], administration: ['users', 'roles'] },
  ])('keeps both workflows and only the allowed lessons for $permissions', ({ permissions, administration }) => {
    const granted = new Set(permissions);
    expect(visibleLessons((permission) => granted.has(permission))).toEqual([
      ...operations,
      ...administration,
    ]);
  });
});
