import * as v from 'valibot';
import { BARCODE_PAGE_GRANT, MEDIA_TRACKING } from './domain';
import { BUILD_INFO } from './lib/version';
import {
  createRole as repoCreateRole,
  deleteRole as repoDeleteRole,
  deleteUserByEmail,
  DomainError,
  getAllPermissionsList,
  getRolePermissions as repoGetRolePermissions,
  getTableStats,
  listRoles,
  listUsers,
  setRolePermissions as repoSetRolePermissions,
  setUserRoleByEmail,
  updateRole as repoUpdateRole,
  updateUserLocale,
  upsertGoogleUser,
} from './server/auth-repository';
import {
  createDesign,
  createPreset,
  deleteDesign,
  deletePreset,
  listDesigns,
  listPresets,
  updateDesign,
  updatePreset,
} from './server/design-repository';
import {
  isAuthBypassEnabled,
  isGoogleAuthConfigured,
  verifyGoogleCredential,
} from './server/google-auth';
import {
  assertSameOriginMutation,
  executeAuthorizedCall,
  executeWarehouseCall,
  hasPermission,
  requirePositiveInt,
  requireString,
} from './server/request';
import { searchStockCountItems } from './server/stock/repository';
import { sessionCookie } from './server/warehouse-session';
import type {
  AuthConfigResponse,
  AuthUser,
  LabelLayoutPreset,
  LabelLayoutPresetsResponse,
  PageDesign,
  PageDesignsResponse,
  PermissionsResponse,
  RoleRecord,
  RolesResponse,
  StockCountItem,
  SystemResponse,
  UsersResponse,
  WarehouseResult,
} from './types';

const CreateRoleSchema = v.object({
  name: v.string(),
  description: v.optional(v.string(), ''),
  permissions: v.optional(v.array(v.string()), []),
});

const UpdateRoleSchema = v.object({
  name: v.string(),
  description: v.optional(v.string(), ''),
});

const SetRolePermissionsSchema = v.array(v.string());

const PresetSchema = v.object({
  name: v.string(),
  label_layout: v.string(),
});

const DesignSettingsSchema = v.object({
  symbology: v.string(),
  barcode_height: v.string(),
  font_size: v.string(),
  qty_mode: v.string(),
  media_tracking: v.optional(v.picklist([MEDIA_TRACKING.CONTINUOUS, MEDIA_TRACKING.WEB, MEDIA_TRACKING.MARK]), MEDIA_TRACKING.CONTINUOUS),
  skip_count: v.number(),
  show_screen_border: v.boolean(),
  zoom: v.number(),
});

const PageDesignSchema = v.object({
  name: v.string(),
  paper: v.optional(v.string()),
  paper_width_mm: v.optional(v.number()),
  paper_height_mm: v.optional(v.number()),
  label_width_mm: v.number(),
  label_height_mm: v.number(),
  cols: v.number(),
  rows: v.number(),
  gap_x_mm: v.optional(v.number()),
  gap_y_mm: v.optional(v.number()),
  margin_top_mm: v.optional(v.number()),
  margin_left_mm: v.optional(v.number()),
  is_audit_sheet: v.optional(v.boolean()),
  label_layout: v.optional(v.nullable(v.string())),
  settings: v.optional(DesignSettingsSchema),
});

export async function getAuthConfig(): Promise<
  WarehouseResult<AuthConfigResponse>
> {
  'use server';
  return executeWarehouseCall('getAuthConfig', async ({ bindings }) => {
    if (isAuthBypassEnabled(bindings)) {
      return { auth_enabled: false };
    }
    if (!isGoogleAuthConfigured(bindings)) {
      throw new DomainError(503, 'Authentication is not configured');
    }
    return {
      auth_enabled: true,
      google_client_id: bindings.GOOGLE_CLIENT_ID!.trim(),
    };
  });
}

export async function getMe(): Promise<WarehouseResult<{ user: AuthUser }>> {
  'use server';
  return executeAuthorizedCall(
    'getMe',
    { mutation: false },
    async ({ user }) => ({ user }),
  );
}

export async function login(
  credential: string,
): Promise<WarehouseResult<{ user: AuthUser }>> {
  'use server';
  return executeWarehouseCall(
    'login',
    async ({ request, bindings, responseHeaders }) => {
      assertSameOriginMutation(request);
      if (!isGoogleAuthConfigured(bindings)) {
        throw new DomainError(503, 'Authentication is not configured');
      }
      const token = requireString(credential, 'credential', 400).trim();
      if (!token) {
        throw new DomainError(400, 'credential is required');
      }

      let identity;
      try {
        identity = await verifyGoogleCredential(
          token,
          bindings.GOOGLE_CLIENT_ID!.trim(),
        );
      } catch {
        throw new DomainError(401, 'Invalid Google credential');
      }

      const user = await upsertGoogleUser(
        bindings.DB,
        identity,
        bindings.SUPERADMIN_EMAILS,
      );
      responseHeaders.append(
        'set-cookie',
        await sessionCookie(request, bindings.JWT_SECRET, user.email),
      );
      return { user };
    },
  );
}

export async function logout(): Promise<WarehouseResult<{ status: string }>> {
  'use server';
  return executeWarehouseCall(
    'logout',
    async ({ request, bindings, responseHeaders }) => {
      assertSameOriginMutation(request);
      if (bindings.JWT_SECRET) {
        responseHeaders.append(
          'set-cookie',
          await sessionCookie(request, bindings.JWT_SECRET, null),
        );
      } else {
        responseHeaders.append(
          'set-cookie',
          'warehouse_session=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax',
        );
      }
      return { status: 'ok' };
    },
  );
}

export async function setUserLocale(
  locale: string,
): Promise<WarehouseResult<{ locale: string }>> {
  'use server';
  return executeAuthorizedCall(
    'setUserLocale',
    { mutation: true },
    async ({ bindings, user }) => {
      const normalized = requireString(locale, 'locale', 400)
        .trim()
        .toLowerCase();
      if (normalized !== 'en' && normalized !== 'id') {
        throw new DomainError(400, `invalid locale "${locale}": must be en or id`);
      }
      if (isAuthBypassEnabled(bindings)) {
        return { locale: normalized };
      }
      if (user.role.toLowerCase() === 'guest') {
        throw new DomainError(403, 'Guests cannot update locale');
      }
      await updateUserLocale(bindings.DB, user.email, normalized);
      return { locale: normalized };
    },
  );
}

export async function getSystemInfo(): Promise<
  WarehouseResult<SystemResponse>
> {
  'use server';
  return executeAuthorizedCall(
    'getSystemInfo',
    { mutation: false, permission: 'system:read' },
    async ({ bindings }) => {
      const tables = await getTableStats(bindings.DB);
      return {
        runtime: BUILD_INFO.deployTarget === 'docker' ? 'workerd-selfhosted' : 'cloudflare-workers',
        database: 'd1',
        version: BUILD_INFO.version,
        commit: BUILD_INFO.commit,
        buildDate: BUILD_INFO.buildDate,
        tables,
      };
    },
  );
}

export async function searchLocalItems(
  q: string,
  page = 1,
): Promise<WarehouseResult<{ items: StockCountItem[]; has_more: boolean }>> {
  'use server';
  return executeAuthorizedCall(
    'searchLocalItems',
    { mutation: false, permission: 'label_print_manual:read' },
    async ({ bindings }) => {
      const query = requireString(q, 'q', 400);
      const safePage = requirePositiveInt(page, 'page');
      return searchStockCountItems(bindings.DB, query, safePage);
    },
  );
}

export async function getUsers(): Promise<WarehouseResult<UsersResponse>> {
  'use server';
  return executeAuthorizedCall(
    'getUsers',
    { mutation: false, permission: 'user:read' },
    async ({ bindings }) => {
      const users = await listUsers(bindings.DB, bindings.SUPERADMIN_EMAILS);
      return { users };
    },
  );
}

export async function setUserRole(
  email: string,
  role: string,
): Promise<WarehouseResult<{ status: string }>> {
  'use server';
  return executeAuthorizedCall(
    'setUserRole',
    { mutation: true, permission: ['user:update', 'user:create'] },
    async ({ bindings, user }) => {
      const targetEmail = requireString(email, 'email', 400);
      const targetRole = requireString(role, 'role', 400);
      await setUserRoleByEmail(bindings.DB, targetEmail, targetRole, {
        canUpdate: hasPermission(user, 'user:update'),
        canCreate: hasPermission(user, 'user:create'),
        superadminEmailsRaw: bindings.SUPERADMIN_EMAILS,
      });
      return { status: 'ok' };
    },
  );
}

export async function deleteUser(
  email: string,
): Promise<WarehouseResult<{ status: string }>> {
  'use server';
  return executeAuthorizedCall(
    'deleteUser',
    { mutation: true, permission: 'user:delete' },
    async ({ bindings, user }) => {
      const targetEmail = requireString(email, 'email', 400);
      await deleteUserByEmail(
        bindings.DB,
        targetEmail,
        user.email,
        bindings.SUPERADMIN_EMAILS,
      );
      return { status: 'ok' };
    },
  );
}

export async function getRoles(): Promise<WarehouseResult<RolesResponse>> {
  'use server';
  return executeAuthorizedCall(
    'getRoles',
    { mutation: false, permission: 'role:read' },
    async ({ bindings }) => {
      const roles = await listRoles(bindings.DB);
      return { roles };
    },
  );
}

export async function createRole(payload: {
  name: string;
  description: string;
  permissions: string[];
}): Promise<WarehouseResult<RoleRecord>> {
  'use server';
  return executeAuthorizedCall(
    'createRole',
    { mutation: true, permission: 'role:create' },
    async ({ bindings }) => {
      const parsed = v.safeParse(CreateRoleSchema, payload);
      if (!parsed.success) {
        throw new DomainError(400, 'invalid request body');
      }
      return repoCreateRole(bindings.DB, parsed.output);
    },
  );
}

export async function updateRole(
  id: number,
  payload: { name: string; description: string },
): Promise<WarehouseResult<RoleRecord>> {
  'use server';
  return executeAuthorizedCall(
    'updateRole',
    { mutation: true, permission: 'role:update' },
    async ({ bindings }) => {
      const roleId = requirePositiveInt(id, 'id');
      const parsed = v.safeParse(UpdateRoleSchema, payload);
      if (!parsed.success) {
        throw new DomainError(400, 'invalid request body');
      }
      return repoUpdateRole(bindings.DB, roleId, parsed.output);
    },
  );
}

export async function deleteRole(
  id: number,
): Promise<WarehouseResult<{ status: string }>> {
  'use server';
  return executeAuthorizedCall(
    'deleteRole',
    { mutation: true, permission: 'role:delete' },
    async ({ bindings }) => {
      const roleId = requirePositiveInt(id, 'id');
      await repoDeleteRole(bindings.DB, roleId);
      return { status: 'ok' };
    },
  );
}

export async function getRolePermissions(
  id: number,
): Promise<WarehouseResult<PermissionsResponse>> {
  'use server';
  return executeAuthorizedCall(
    'getRolePermissions',
    { mutation: false, permission: 'role:read' },
    async ({ bindings }) => {
      const roleId = requirePositiveInt(id, 'id');
      const permissions = await repoGetRolePermissions(bindings.DB, roleId);
      return { permissions };
    },
  );
}

export async function setRolePermissions(
  id: number,
  permissions: string[],
): Promise<WarehouseResult<{ status: string; permissions: string[] }>> {
  'use server';
  return executeAuthorizedCall(
    'setRolePermissions',
    { mutation: true, permission: 'role:update' },
    async ({ bindings }) => {
      const roleId = requirePositiveInt(id, 'id');
      const parsed = v.safeParse(SetRolePermissionsSchema, permissions);
      if (!parsed.success) {
        throw new DomainError(400, 'invalid request body');
      }
      const updated = await repoSetRolePermissions(
        bindings.DB,
        roleId,
        parsed.output,
      );
      return { status: 'ok', permissions: updated };
    },
  );
}

export async function getAllPermissions(): Promise<
  WarehouseResult<PermissionsResponse>
> {
  'use server';
  return executeAuthorizedCall(
    'getAllPermissions',
    { mutation: false, permission: 'role:read' },
    async () => ({ permissions: [...getAllPermissionsList()] }),
  );
}

export async function getPageDesigns(): Promise<
  WarehouseResult<PageDesignsResponse>
> {
  'use server';
  return executeAuthorizedCall(
    'getPageDesigns',
    { mutation: false, permission: 'design:read', pagePermission: BARCODE_PAGE_GRANT },
    async ({ bindings }) => {
      const designs = await listDesigns(bindings.DB);
      return { designs };
    },
  );
}

export async function createPageDesign(
  design: Omit<PageDesign, 'id' | 'created_at' | 'updated_at'>,
): Promise<WarehouseResult<{ status: string; id: number }>> {
  'use server';
  return executeAuthorizedCall(
    'createPageDesign',
    { mutation: true, permission: 'design:create', pagePermission: BARCODE_PAGE_GRANT },
    async ({ bindings }) => {
      const parsed = v.safeParse(PageDesignSchema, design);
      if (!parsed.success) {
        throw new DomainError(400, 'invalid page design payload');
      }
      const id = await createDesign(
        bindings.DB,
        parsed.output as Parameters<typeof createDesign>[1],
      );
      return { status: 'ok', id };
    },
  );
}

export async function updatePageDesign(
  id: number,
  design: Omit<PageDesign, 'id' | 'created_at' | 'updated_at'>,
): Promise<WarehouseResult<{ status: string }>> {
  'use server';
  return executeAuthorizedCall(
    'updatePageDesign',
    { mutation: true, permission: 'design:update', pagePermission: BARCODE_PAGE_GRANT },
    async ({ bindings }) => {
      const designId = requirePositiveInt(id, 'id');
      const parsed = v.safeParse(PageDesignSchema, design);
      if (!parsed.success) {
        throw new DomainError(400, 'invalid page design payload');
      }
      await updateDesign(
        bindings.DB,
        designId,
        parsed.output as Parameters<typeof updateDesign>[2],
      );
      return { status: 'ok' };
    },
  );
}

export async function deletePageDesign(
  id: number,
): Promise<WarehouseResult<{ status: string }>> {
  'use server';
  return executeAuthorizedCall(
    'deletePageDesign',
    { mutation: true, permission: 'design:delete', pagePermission: BARCODE_PAGE_GRANT },
    async ({ bindings }) => {
      const designId = requirePositiveInt(id, 'id');
      await deleteDesign(bindings.DB, designId);
      return { status: 'ok' };
    },
  );
}

export async function getLabelLayoutPresets(): Promise<
  WarehouseResult<LabelLayoutPresetsResponse>
> {
  'use server';
  return executeAuthorizedCall(
    'getLabelLayoutPresets',
    { mutation: false, permission: 'preset:read', pagePermission: BARCODE_PAGE_GRANT },
    async ({ bindings }) => {
      const presets = await listPresets(bindings.DB);
      return { presets };
    },
  );
}

export async function createLabelLayoutPreset(
  preset: Pick<LabelLayoutPreset, 'name' | 'label_layout'>,
): Promise<WarehouseResult<{ status: string; id: number }>> {
  'use server';
  return executeAuthorizedCall(
    'createLabelLayoutPreset',
    { mutation: true, permission: 'preset:create', pagePermission: BARCODE_PAGE_GRANT },
    async ({ bindings }) => {
      const parsed = v.safeParse(PresetSchema, preset);
      if (!parsed.success) {
        throw new DomainError(400, 'invalid preset payload');
      }
      const id = await createPreset(bindings.DB, parsed.output);
      return { status: 'ok', id };
    },
  );
}

export async function updateLabelLayoutPreset(
  id: number,
  preset: Pick<LabelLayoutPreset, 'name' | 'label_layout'>,
): Promise<WarehouseResult<{ status: string }>> {
  'use server';
  return executeAuthorizedCall(
    'updateLabelLayoutPreset',
    { mutation: true, permission: 'preset:update', pagePermission: BARCODE_PAGE_GRANT },
    async ({ bindings }) => {
      const presetId = requirePositiveInt(id, 'id');
      const parsed = v.safeParse(PresetSchema, preset);
      if (!parsed.success) {
        throw new DomainError(400, 'invalid preset payload');
      }
      await updatePreset(bindings.DB, presetId, parsed.output);
      return { status: 'ok' };
    },
  );
}

export async function deleteLabelLayoutPreset(
  id: number,
): Promise<WarehouseResult<{ status: string }>> {
  'use server';
  return executeAuthorizedCall(
    'deleteLabelLayoutPreset',
    { mutation: true, permission: 'preset:delete', pagePermission: BARCODE_PAGE_GRANT },
    async ({ bindings }) => {
      const presetId = requirePositiveInt(id, 'id');
      await deletePreset(bindings.DB, presetId);
      return { status: 'ok' };
    },
  );
}
