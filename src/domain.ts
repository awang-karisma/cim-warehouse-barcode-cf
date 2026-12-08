export const USER_ROLE = {
  GUEST: 'guest',
  USER: 'user',
  ADMIN: 'admin',
  SUPERADMIN: 'superadmin',
} as const;

export const LOCALE = {
  ENGLISH: 'en',
  INDONESIAN: 'id',
} as const;

export const BARCODE_SYMBOLOGY = {
  CODE128: 'CODE128',
  CODE39: 'CODE39',
  EAN13: 'EAN13',
  QRCODE: 'QRCODE',
  DATAMATRIX: 'DATAMATRIX',
} as const;

export const BARCODE_HEIGHT = {
  COMPACT: 'compact',
  MEDIUM: 'medium',
  LARGE: 'large',
} as const;

export const FONT_SIZE = {
  SMALL: 'small',
  MEDIUM: 'medium',
  LARGE: 'large',
} as const;

export const QTY_MODE = {
  SINGLE: 'single',
  MULTIPLY: 'multiply',
} as const;

export type UserRole = (typeof USER_ROLE)[keyof typeof USER_ROLE];
export type Locale = (typeof LOCALE)[keyof typeof LOCALE];
export type BarcodeSymbology = (typeof BARCODE_SYMBOLOGY)[keyof typeof BARCODE_SYMBOLOGY];
export type BarcodeHeight = (typeof BARCODE_HEIGHT)[keyof typeof BARCODE_HEIGHT];
export type FontSize = (typeof FONT_SIZE)[keyof typeof FONT_SIZE];
export type QtyMode = (typeof QTY_MODE)[keyof typeof QTY_MODE];

export const LABEL_PRINT_RESOURCES = { manual: 'label_print_manual' } as const;
export type LabelPrintPage = keyof typeof LABEL_PRINT_RESOURCES;

export const PERMISSION_RESOURCES = {
  design: { label: 'Page Designs', verbs: ['read', 'create', 'update', 'delete'] },
  preset: { label: 'Label Presets', verbs: ['read', 'create', 'update', 'delete'] },
  opname: { label: 'Stock Opname', verbs: ['read', 'write', 'review', 'export'] },
  [LABEL_PRINT_RESOURCES.manual]: { label: 'Barcode Printer', verbs: ['read'] },
  user: { label: 'User Management', verbs: ['read', 'create', 'update', 'delete'] },
  role: { label: 'Role Management', verbs: ['read', 'create', 'update', 'delete'] },
  system: { label: 'System', verbs: ['read'] },
} as const;

export const ALL_PERMISSIONS = [
  'design:read',
  'design:create',
  'design:update',
  'design:delete',
  'preset:read',
  'preset:create',
  'preset:update',
  'preset:delete',
  'opname:read',
  'opname:write',
  'opname:review',
  'opname:export',
  'label_print_manual:read',
  'user:read',
  'user:create',
  'user:update',
  'user:delete',
  'role:read',
  'role:create',
  'role:update',
  'role:delete',
  'system:read',
] as const;

export type Permission = (typeof ALL_PERMISSIONS)[number];

const PERMISSION_SET = new Set<string>(ALL_PERMISSIONS);

export function isValidPermission(value: string): value is Permission {
  return PERMISSION_SET.has(value);
}

export const SYSTEM_ROLES = new Set(['guest', 'user', 'admin', 'superadmin']);
export const IMMUTABLE_PERMISSION_ROLES = new Set(['guest', 'superadmin']);

export const DEFAULT_PAPER = 'A4';
export const DEFAULT_PAPER_WIDTH_MM = 210;
export const DEFAULT_PAPER_HEIGHT_MM = 297;
export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 1.5;
export const MAX_SKIP_COUNT = 50;
