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
export const MEDIA_TRACKING = {
  CONTINUOUS: 'continuous',
  WEB: 'web',
  MARK: 'mark',
} as const;

export type MediaTracking = (typeof MEDIA_TRACKING)[keyof typeof MEDIA_TRACKING];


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
  opname: { label: 'Stock Opname', verbs: ['read', 'read-all', 'write', 'delete-all', 'override-lock', 'review', 'self-approve', 'export', 'replace'] },
  [LABEL_PRINT_RESOURCES.manual]: { label: 'Barcode Printer', verbs: ['read'] },
  user: { label: 'User Management', verbs: ['read', 'create', 'update', 'delete'] },
  role: { label: 'Role Management', verbs: ['read', 'create', 'update', 'delete'] },
  system: { label: 'System', verbs: ['read'] },
} as const;

export type Permission = {
  [Resource in keyof typeof PERMISSION_RESOURCES]: `${Resource}:${(typeof PERMISSION_RESOURCES)[Resource]['verbs'][number]}`;
}[keyof typeof PERMISSION_RESOURCES];

export const BARCODE_PAGE_GRANT = 'label_print_manual:read' satisfies Permission;

// Page ordering and resource ownership for the permission matrix. Resources not
// listed here (such as system) remain standalone permissions.
export const PERMISSION_PAGES = [
  { id: 'barcode', labelKey: 'nav.barcodePrinter', activation: BARCODE_PAGE_GRANT, resources: ['label_print_manual', 'design', 'preset'] },
  { id: 'opname', labelKey: 'nav.opname', resources: ['opname'] },
  { id: 'user', labelKey: 'nav.userManagement', resources: ['user'] },
  { id: 'role', labelKey: 'nav.roleManagement', resources: ['role'] },
] as const satisfies readonly {
  id: string;
  labelKey: string;
  activation?: Permission;
  resources: readonly (keyof typeof PERMISSION_RESOURCES)[];
}[];

// Object.entries loses the relationship between each resource and its verbs.
export const ALL_PERMISSIONS: readonly Permission[] = Object.entries(PERMISSION_RESOURCES).flatMap(
  ([resource, { verbs }]) => verbs.map((verb) => `${resource}:${verb}`),
) as Permission[];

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
