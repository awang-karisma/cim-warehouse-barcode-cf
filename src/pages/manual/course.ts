const lessonIds = [
  'start', 'queue', 'design', 'preview', 'session', 'count', 'tracking', 'finish', 'users', 'roles',
] as const;

export type LessonId = typeof lessonIds[number];

export interface Lesson {
  title: string;
  goal: string;
  prerequisites: string;
  steps: readonly string[];
  image: string;
  width: number;
  height: number;
  caption: string;
  alt: string;
  success: string;
  recovery: string;
  question: string;
  answer: string;
}

export function visibleLessons(hasPermission: (permission: string) => boolean): LessonId[] {
  return lessonIds.filter((id) => {
    if (id === 'users') return hasPermission('user:read');
    if (id === 'roles') return hasPermission('role:read');
    return true;
  });
}
