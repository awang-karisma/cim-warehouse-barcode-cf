import 'server-only';

export interface WorkerBindings {
  DB: D1Database;
  ASSETS?: Fetcher;
  GOOGLE_CLIENT_ID?: string;
  JWT_SECRET?: string;
  SUPERADMIN_EMAILS?: string;
}

declare module '@solidjs/web' {
  interface RequestEventLocals {
    warehouseBindings?: WorkerBindings;
  }
}
