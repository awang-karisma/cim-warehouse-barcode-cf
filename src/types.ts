import type {
  BarcodeHeight,
  BarcodeSymbology,
  FontSize,
  MediaTracking,
  QtyMode,
} from './domain';

export type { BarcodeHeight, BarcodeSymbology, FontSize, MediaTracking, QtyMode } from './domain';

export type TrackingType = 'unknown' | 'none' | 'lot' | 'serial';
export type SessionStatus = 'active' | 'submitted' | 'verified' | 'completed';

export type WarehouseResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; message: string; details?: WarehouseErrorDetail[] };

/** An actionable problem in uploaded data, such as a Stok Opname Form row. */
export interface WarehouseErrorDetail {
  row?: number;
  code?: string;
  message: string;
}

export interface AuthUser {
  email: string;
  name: string;
  picture: string;
  role: string;
  locale: string;
  permissions: string[];
}

export interface AuthConfigResponse {
  auth_enabled: boolean;
  google_client_id?: string;
}

export interface UserRecord {
  id: number;
  email: string;
  name: string;
  picture: string;
  role: string;
  locale: string;
  created_at: string;
  updated_at: string;
}

export type User = UserRecord;

export interface UsersResponse {
  users: UserRecord[];
}

export interface RoleRecord {
  id: number;
  name: string;
  description: string;
  is_system: boolean;
  permissions: string[];
  created_at: string;
  updated_at: string;
}

export type Role = RoleRecord;

export interface RolesResponse {
  roles: RoleRecord[];
}

export interface PermissionsResponse {
  permissions: string[];
}

export type Symbology = BarcodeSymbology;

export interface BarcodePresetSettings {
  symbology: Symbology;
  barcode_height: BarcodeHeight;
  font_size: FontSize;
  qty_mode: QtyMode;
  media_tracking: MediaTracking;
  skip_count: number;
  show_screen_border: boolean;
  zoom: number;
}

export interface PageDesign {
  id: number;
  name: string;
  paper: string;
  paper_width_mm: number;
  paper_height_mm: number;
  label_width_mm: number;
  label_height_mm: number;
  cols: number;
  rows: number;
  gap_x_mm: number;
  gap_y_mm: number;
  margin_top_mm: number;
  margin_left_mm: number;
  label_layout?: string | null;
  settings: BarcodePresetSettings;
  created_at: string;
  updated_at: string;
}

export interface PageDesignsResponse {
  designs: PageDesign[];
}

export interface LabelLayoutPreset {
  id: number;
  name: string;
  label_layout: string;
  created_at: string;
  updated_at: string;
}

export interface LabelLayoutPresetsResponse {
  presets: LabelLayoutPreset[];
}

export interface BarcodeItem {
  id: number;
  selected: boolean;
  itemNo: string;
  itemName: string;
  barcode: string;
  quantity: number;
  unit: string;
}

export interface PresetConfig {
  name: string;
  paper: string;
  paperWidthMM: number;
  paperHeightMM: number;
  labelWidthMM: number;
  labelHeightMM: number;
  cols: number;
  rows: number;
  gapXMM: number;
  gapYMM: number;
  marginTopMM: number;
  marginLeftMM: number;
}

export type LabelElementType =
  | 'company'
  | 'itemName'
  | 'barcode'
  | 'barcodeText'
  | 'itemCode'
  | 'unit'
  | 'separator'
  | 'customText';

export interface LabelElement {
  id: string;
  type: LabelElementType;
  x: number;
  y: number;
  w: number;
  h: number;
  align: 'left' | 'center' | 'right';
  fontScale: number;
  visible: boolean;
  customText?: string;
}

export type LabelLayout = LabelElement[];

export interface SystemResponse {
  runtime: 'cloudflare-workers' | 'workerd-selfhosted';
  database: 'd1';
  version: string;
  commit: string;
  buildDate: string;
  tables: Record<string, number>;
}

export interface WarehouseImportRow {
  item_code: string;
  item_name: string;
  unit: string;
  expected_qty: string;
}

export interface WarehouseImportMetadata {
  warehouse_name: string;
  snapshot_at: string;
  source_filename: string;
  /** From the native Accurate report heading; absent for mapped imports. */
  company_name?: string;
}

export type StockExportRow = [
  string, // itemName
  string, // itemCode
  string, // unit
  string, // quantity
  string, // serialActive
  string, // isProductionBatch
  string, // serialBatchNumbers
  string, // batchQuantities
];

export interface StockCountSessionHeader {
  id: number;
  warehouse_name: string;
  snapshot_at: string;
  source_filename: string;
  status: SessionStatus;
  revision: number;
  blind_mode: boolean;
  locked_by: string;
  is_lock_owner: boolean;
  can_review?: boolean;
  verified_by?: string | null;
  verified_at?: string | null;
  verified_revision?: number | null;
  snapshot_nonce?: string;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface StockCountTrackingEntry {
  identifier: string;
  quantity: string;
  expiration_date?: string | null;
}

export interface StockCountPendingIssue {
  direction?: 'receipt' | 'dispatch';
  arrival_date?: string | null;
  reference: string;
  quantity: string;
  approved_by: string | null;
  approved_at: string | null;
  recipient: string | null;
  notes: string | null;
  expiration_date: string | null;
  recorded_by: string | null;
  tracking_entries: StockCountTrackingEntry[];
}

export interface StockCountLine {
  id: number;
  item_code: string;
  item_name: string;
  item_notes?: string | null;
  unit: string;
  tracking_type: TrackingType;
  expiration_required?: boolean | null;
  expiration_entries?: Array<{ expiration_date: string; quantity: string }>;
  expected_qty: string | null;
  counted_qty: string | null;
  variance: string | null;
  proposed_dispatch_qty?: string;
  proposed_receipt_qty?: string;
  legacy_dispatch_evidence?: Array<{ reference: string; quantity: string; approved_by: string; approved_at: string }>;
  proposed_reconciled_qty?: string | null;
  quantity_status?: 'matched' | 'reconciled_by_dispatch' | 'fully_dispatched' | 'shortage' | 'surplus' | 'missing_count' | 'accepted' | null;
  /** The final result accepted through Session Replacement, while the line is unchanged since. */
  accepted_result?: StockCountAcceptedResult | null;
  tracking_entries: StockCountTrackingEntry[];
  pending_issues: StockCountPendingIssue[];
}

export interface StockCountAcceptedResult {
  quantity: string;
  status: 'SESUAI';
  keterangan: string | null;
  revision: number;
  actor: string | null;
  accepted_at: string | null;
  /** Accepted quantity minus Snapshot, kept for audit; null in Blind Mode. */
  snapshot_difference: string | null;
}

export interface StockCountSessionDetail extends StockCountSessionHeader {
  lines: StockCountLine[];
}

export interface StockCountScanEvent {
  line_id: number;
  scanned_code: string;
  delta_qty: string;
  actor: string;
  created_at: string;
}

export interface StockCountItem {
  item_code: string;
  item_name: string;
  unit: string | null;
}

export type StockCountCatalogItem = StockCountItem;

export interface StockCountSessionListResponse {
  items: StockCountSessionHeader[];
  has_more: boolean;
}

export interface StockCountEventsResponse {
  items: StockCountScanEvent[];
}

export interface StockCountImportResponse {
  session: StockCountSessionHeader;
  lock_token: string;
}

export interface StockCountSessionMutationResponse {
  session: StockCountSessionDetail;
  lock_token: string;
}

export interface StockCountExportRowsResponse {
  filename: string;
  rows: StockExportRow[];
}

export interface StockReconciliationReportRow {
  item_code: string;
  item_name: string;
  unit: string;
  expected_qty: string | null;
  physical_qty: string | null;
  physical_quantity_state: 'missing' | 'recorded_zero' | 'recorded' | 'replaced';
  dispatch_qty: string;
  dispatch_quantity_state: 'none' | 'recorded';
  reconciled_qty: string | null;
  variance: string | null;
  quantity_status: string;
  tracking_type: TrackingType;
  physical_tracking: string;
  dispatch_tracking: string;
  accounting_allocations: string;
  allocation_provenance: string;
  reference_sources: string;
  receipts: string;
  expiration_dates: string;
  expiration_flags: string;
  blockers: string;
  warnings: string;
}

export interface StockReconciliationReportResponse {
  filename: string;
  revision: number;
  snapshot_nonce: string;
  metadata: {
    warehouse_name: string;
    cutoff: string;
    source_filename: string;
    revision: number;
    verified_by: string | null;
    verified_at: string | null;
    /** Set when any line's result was accepted through Session Replacement. */
    result_source: string | null;
  };
  rows: StockReconciliationReportRow[];
}
