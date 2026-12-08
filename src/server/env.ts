import 'server-only';

export interface WorkerBindings {
  DB: D1Database;
  ASSETS?: Fetcher;
  GOOGLE_CLIENT_ID?: string;
  JWT_SECRET?: string;
  SUPERADMIN_EMAILS?: string;
  ALLOW_DEV_AUTH_BYPASS?: string;
}

declare module '@solidjs/web' {
  interface RequestEventLocals {
    warehouseBindings?: WorkerBindings;
  }
}
