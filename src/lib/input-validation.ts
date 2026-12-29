import * as v from 'valibot';
import { ALL_PERMISSIONS, BARCODE_HEIGHT, BARCODE_SYMBOLOGY, FONT_SIZE, MEDIA_TRACKING, QTY_MODE, isValidPermission } from '../domain';
import { parseStockQuantity } from './stock-quantity';

// oxlint-disable-next-line no-control-regex -- reject control characters in user text.
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const text = (max: number) => v.pipe(
  v.string(),
  v.trim(),
  v.minLength(1),
  v.maxLength(max),
  v.check((value) => !CONTROL_CHARACTERS.test(value), 'Text contains control characters'),
);

const optionalText = (max: number) => v.pipe(
  v.string(),
  v.trim(),
  v.maxLength(max),
  v.check((value) => !CONTROL_CHARACTERS.test(value), 'Text contains control characters'),
);

const nullableText = (max: number) => v.nullable(optionalText(max));
const finiteNumber = v.pipe(v.number(), v.finite());
const positiveNumber = v.pipe(finiteNumber, v.minValue(Number.EPSILON));
const nonNegativeNumber = v.pipe(finiteNumber, v.minValue(0));
const positiveInteger = v.pipe(v.number(), v.integer(), v.minValue(1));
const nonNegativeInteger = v.pipe(v.number(), v.integer(), v.minValue(0));

export const RoleNameSchema = text(64);
export const DescriptionSchema = optionalText(500);
export const EmailSchema = v.pipe(v.string(), v.trim(), v.email(), v.maxLength(320));
export const PermissionSchema = v.pipe(
  v.string(),
  v.check(isValidPermission, 'Unknown permission'),
);
export const PermissionsSchema = v.pipe(
  v.array(PermissionSchema),
  v.maxLength(ALL_PERMISSIONS.length),
  v.check((permissions) => new Set(permissions).size === permissions.length, 'Duplicate permissions'),
);

export const CreateRolePayloadSchema = v.object({
  name: RoleNameSchema,
  description: v.optional(DescriptionSchema, ''),
  permissions: v.optional(PermissionsSchema, []),
});

export const UpdateRolePayloadSchema = v.object({
  name: RoleNameSchema,
  description: v.optional(DescriptionSchema, ''),
});

export const UserRolePayloadSchema = v.object({
  email: EmailSchema,
  role: RoleNameSchema,
});

export const UserEmailPayloadSchema = v.object({ email: EmailSchema });

export const BarcodeDesignSettingsSchema = v.object({
  symbology: v.picklist(Object.values(BARCODE_SYMBOLOGY)),
  barcode_height: v.picklist(Object.values(BARCODE_HEIGHT)),
  font_size: v.picklist(Object.values(FONT_SIZE)),
  qty_mode: v.picklist(Object.values(QTY_MODE)),
  media_tracking: v.optional(v.picklist(Object.values(MEDIA_TRACKING)), MEDIA_TRACKING.CONTINUOUS),
  skip_count: v.pipe(nonNegativeInteger, v.maxValue(50)),
  show_screen_border: v.boolean(),
  zoom: v.pipe(finiteNumber, v.minValue(0.5), v.maxValue(1.5)),
});

const LabelLayoutSchema = v.optional(v.nullable(v.pipe(
  v.string(),
  v.maxLength(200_000),
  v.check((value) => {
    if (!value) return true;
    try {
      return Array.isArray(JSON.parse(value));
    } catch {
      return false;
    }
  }, 'Layout must be a JSON array'),
)));

export const PageDesignPayloadSchema = v.object({
  name: text(120),
  paper: text(32),
  paper_width_mm: positiveNumber,
  paper_height_mm: positiveNumber,
  label_width_mm: positiveNumber,
  label_height_mm: positiveNumber,
  cols: v.pipe(positiveInteger, v.maxValue(1000)),
  rows: v.pipe(positiveInteger, v.maxValue(100_000)),
  gap_x_mm: nonNegativeNumber,
  gap_y_mm: nonNegativeNumber,
  margin_top_mm: nonNegativeNumber,
  margin_left_mm: nonNegativeNumber,
  label_layout: LabelLayoutSchema,
  settings: v.optional(BarcodeDesignSettingsSchema),
});

export const LabelLayoutPresetPayloadSchema = v.object({
  name: text(120),
  label_layout: v.pipe(v.string(), v.maxLength(200_000), v.check((value) => {
    try {
      return Array.isArray(JSON.parse(value));
    } catch {
      return false;
    }
  }, 'Layout must be a JSON array')),
});

export const BarcodeQueueTextSchema = text(240);
export const BarcodeQueueQuantitySchema = v.pipe(
  v.string(),
  v.trim(),
  v.check((value) => {
    try {
      if (!/^\d+$/.test(value)) return false;
      const quantity = parseStockQuantity(value);
      return quantity > 0n && quantity <= BigInt(Number.MAX_SAFE_INTEGER);
    } catch {
      return false;
    }
  }, 'Quantity must be a positive whole number'),
);
export function validateBarcodeQueueField(field: 'itemNo' | 'itemName' | 'barcode' | 'quantity' | 'unit', value: string): string | undefined {
  const schema = field === 'quantity' ? BarcodeQueueQuantitySchema : v.pipe(BarcodeQueueTextSchema, v.maxLength(field === 'itemNo' ? 30 : field === 'unit' ? 32 : 240));
  const result = v.safeParse(schema, value);
  return result.success ? undefined : result.issues[0]?.message ?? 'Invalid value';
}

export const StockCodeSchema = text(240);
export const PositiveStockQuantitySchema = v.pipe(
  v.string(),
  v.trim(),
  v.minLength(1),
  v.maxLength(32),
  v.check((value) => {
    try { return parseStockQuantity(value) > 0n; } catch { return false; }
  }, 'Quantity must be greater than zero'),
);
export const NonNegativeStockQuantitySchema = v.pipe(
  v.string(),
  v.trim(),
  v.minLength(1),
  v.maxLength(32),
  v.check((value) => {
    try { return parseStockQuantity(value) >= 0n; } catch { return false; }
  }, 'Quantity must be zero or greater'),
);

export const DateSchema = v.pipe(
  v.string(),
  v.trim(),
  v.regex(ISO_DATE, 'Date must use YYYY-MM-DD'),
  v.check((value) => {
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, 'Date is invalid'),
);
export const NullableDateSchema = v.nullable(DateSchema);

export const TrackingTypeSchema = v.picklist(['none', 'lot', 'serial']);
export const TrackingModeSchema = v.picklist(['count', 'attach']);
export const TrackingEntrySchema = v.strictObject({
  identifier: StockCodeSchema,
  quantity: PositiveStockQuantitySchema,
  expiration_date: v.optional(NullableDateSchema),
});
export const TrackingEntriesSchema = v.array(TrackingEntrySchema);
export const ExpirationEntrySchema = v.strictObject({
  expiration_date: DateSchema,
  quantity: PositiveStockQuantitySchema,
});
export const ExpirationEntriesSchema = v.array(ExpirationEntrySchema);

export const PendingIssueSchema = v.strictObject({
  reference: text(240),
  quantity: PositiveStockQuantitySchema,
  recipient: optionalText(240),
  direction: v.optional(v.picklist(['receipt', 'dispatch'])),
  arrival_date: v.optional(NullableDateSchema),
  notes: v.optional(nullableText(2000)),
  expiration_date: v.optional(NullableDateSchema),
  tracking_entries: v.optional(TrackingEntriesSchema),
});
export const PendingIssuesSchema = v.array(PendingIssueSchema);
export const NotesSchema = optionalText(2000);
export const ScanPayloadSchema = v.strictObject({ code: StockCodeSchema, qty: PositiveStockQuantitySchema });
export const CorrectCountPayloadSchema = v.strictObject({ countedQty: NonNegativeStockQuantitySchema });
export const RecordTrackingPayloadSchema = v.strictObject({
  identifier: StockCodeSchema,
  quantity: PositiveStockQuantitySchema,
  mode: TrackingModeSchema,
  expiration_date: v.optional(NullableDateSchema),
});

export const ReturnPayloadSchema = v.strictObject({
  edit: v.boolean(),
  reason: v.optional(NotesSchema),
  exportAcknowledgement: v.optional(positiveInteger),
});

export function validationMessage(result: { success: boolean; issues?: readonly { message: string }[] }): string | undefined {
  return result.success ? undefined : result.issues?.[0]?.message ?? 'Invalid input';
}

