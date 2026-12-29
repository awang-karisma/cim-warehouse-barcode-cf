import {
  affects,
  createEffect,
  createMemo,
  createSignal,
  Errored,
  For,
  Loading,
  refresh,
  Show,
  type Component,
} from 'solid-js';
import {
  createRole,
  deleteRole,
  getRoles,
  setRolePermissions,
  updateRole,
} from '~/api';
import { PermissionGuard, useAuth } from '~/auth';
import {
  IconAlertCircle,
  IconCheck,
  IconLock,
  IconPencil,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconShield,
  IconTrash,
} from '~/components/icons';
import { Alert, AlertDescription, AlertTitle } from '~/components/ui/alert';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from '~/components/ui/alert-dialog';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '~/components/ui/card';
import { Checkbox, CheckboxControl, CheckboxLabel } from '~/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '~/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '~/components/ui/table';
import {
  TextField,
  TextFieldInput,
  TextFieldLabel,
} from '~/components/ui/text-field';
import * as v from 'valibot';
import { CreateRolePayloadSchema, PermissionsSchema, UpdateRolePayloadSchema, validationMessage } from '~/lib/input-validation';
import { ALL_PERMISSIONS, PERMISSION_PAGES, PERMISSION_RESOURCES, type Permission } from '~/domain';
import { useI18n } from '~/i18n';
import { ApiError, unwrapWarehouseResult } from '~/lib/warehouse-result';
import type { Role } from '~/types';

type MatrixColumn = 'create' | 'read' | 'update' | 'delete' | 'active';
const MATRIX_COLUMNS: MatrixColumn[] = ['create', 'read', 'update', 'delete', 'active'];
type MatrixRow = {
  labelKey?: 'ownRuns' | 'allRuns' | 'importCount' | 'review' | 'selfApprove' | 'export' | 'replace' | 'overrideLock';
  fallbackLabel?: string;
  grants: Partial<Record<MatrixColumn, Permission>>;
};
type MatrixGroup = { labelKey?: (typeof PERMISSION_PAGES)[number]['labelKey']; fallbackLabel: string; rows: MatrixRow[]; grouped: boolean; activation?: Permission };
type ScopedRows = { [K in keyof typeof PERMISSION_RESOURCES]?: { labelKey: NonNullable<MatrixRow['labelKey']>; grants: Partial<Record<MatrixColumn, Extract<Permission, `${K}:${string}`>>> }[] };

// Scoped permissions have domain-specific meanings that do not fit generic CRUD columns.
const RESOURCE_ROWS: Record<string, MatrixRow[]> = {
  opname: [
    { labelKey: 'ownRuns', grants: { read: 'opname:read' } },
    { labelKey: 'allRuns', grants: { read: 'opname:read-all', delete: 'opname:delete-all' } },
    { labelKey: 'importCount', grants: { active: 'opname:write' } },
    { labelKey: 'review', grants: { active: 'opname:review' } },
    { labelKey: 'selfApprove', grants: { active: 'opname:self-approve' } },
    { labelKey: 'export', grants: { active: 'opname:export' } },
    { labelKey: 'replace', grants: { active: 'opname:replace' } },
    { labelKey: 'overrideLock', grants: { active: 'opname:override-lock' } },
  ],
} satisfies ScopedRows;

function buildMatrixGroups(): MatrixGroup[] {
  const represented = new Set<string>(PERMISSION_PAGES.flatMap((page) => 'activation' in page ? [page.activation] : []));
  function resourceRows(key: string, resource: { label: string; verbs: readonly string[] }): MatrixRow[] {
    const rows = RESOURCE_ROWS[key] ?? [];
    for (const row of rows) for (const grant of Object.values(row.grants)) represented.add(grant);
    const grants: MatrixRow['grants'] = {};
    const extraRows: MatrixRow[] = [];
    for (const verb of resource.verbs) {
      // Entries come from the catalog; TypeScript cannot preserve the key/verb relationship here.
      const permission = `${key}:${verb}` as Permission;
      if (represented.has(permission)) continue;
      represented.add(permission);
      if (verb === 'create' || verb === 'read' || verb === 'update' || verb === 'delete') {
        grants[verb] = permission;
      } else {
        extraRows.push({ fallbackLabel: verb, grants: { active: permission } });
      }
    }
    return [...rows, ...(Object.keys(grants).length ? [{ fallbackLabel: resource.label, grants }] : []), ...extraRows];
  }

  const groups: MatrixGroup[] = PERMISSION_PAGES.map((page) => {
    const activation = 'activation' in page ? page.activation : undefined;
    const rows = page.resources.flatMap((key) => resourceRows(key, PERMISSION_RESOURCES[key]));
    return { labelKey: page.labelKey, fallbackLabel: '', rows, activation, grouped: !!activation || rows.length !== 1 || page.resources.length !== 1 || !!rows[0]?.grants.active };
  });
  for (const [key, resource] of Object.entries(PERMISSION_RESOURCES)) {
    if (resource.verbs.every((verb) => represented.has(`${key}:${verb}`))) continue;
    const rows = resourceRows(key, resource);
    groups.push({ fallbackLabel: resource.label, rows, grouped: rows.length !== 1 || !!rows[0]?.grants.active });
  }
  return groups;
}
const MATRIX_GROUPS = buildMatrixGroups();

function getErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return 'An unexpected error occurred.';
}

function getErrorStatus(err: unknown): number | undefined {
  if (err instanceof ApiError) return err.status;
  return undefined;
}

export const RoleManagement: Component = () => {
  const { t } = useI18n();
  const auth = useAuth();

  const rolesData = createMemo(async () =>
    unwrapWarehouseResult(await getRoles()),
  );

  const [search, setSearch] = createSignal('');
  const [selectedRoleId, setSelectedRoleId] = createSignal<number | null>(null);
  const [actionError, setActionError] = createSignal<string | null>(null);
  const [actionSuccess, setActionSuccess] = createSignal<string | null>(null);

  const [localPermissions, setLocalPermissions] = createSignal<string[]>([]);
  const [isSavingPermissions, setIsSavingPermissions] = createSignal(false);

  const [isCreateOpen, setIsCreateOpen] = createSignal(false);
  const [createName, setCreateName] = createSignal('');
  const [createDescription, setCreateDescription] = createSignal('');
  const [createError, setCreateError] = createSignal<string | null>(null);
  const [isCreating, setIsCreating] = createSignal(false);

  const [isEditOpen, setIsEditOpen] = createSignal(false);
  const [roleToEdit, setRoleToEdit] = createSignal<Role | null>(null);
  const [editName, setEditName] = createSignal('');
  const [editDescription, setEditDescription] = createSignal('');
  const [editError, setEditError] = createSignal<string | null>(null);
  const [isEditing, setIsEditing] = createSignal(false);

  const [roleToDelete, setRoleToDelete] = createSignal<Role | null>(null);
  const [isDeleting, setIsDeleting] = createSignal(false);
  const createFormValid = () => v.safeParse(CreateRolePayloadSchema, { name: createName(), description: createDescription(), permissions: [] }).success;
  const editFormValid = () => {
    const role = roleToEdit();
    return !!role && v.safeParse(UpdateRolePayloadSchema, { name: role.is_system ? role.name : editName(), description: editDescription() }).success;
  };

  const clearNotifications = () => {
    setActionError(null);
    setActionSuccess(null);
  };

  const refetchRoles = () => {
    affects(rolesData);
    refresh(rolesData);
  };

  const roles = createMemo(() => rolesData().roles || []);

  const filteredRoles = createMemo(() => {
    const list = roles();
    const q = search().toLowerCase().trim();
    if (!q) return list;
    return list.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        (r.description && r.description.toLowerCase().includes(q)),
    );
  });

  createEffect(
    () => roles(),
    (list) => {
      if (list.length > 0) {
        const current = selectedRoleId();
        if (current === null || !list.some((r) => r.id === current)) {
          setSelectedRoleId(list[0].id);
        }
      }
    },
  );

  const selectedRole = createMemo(() => {
    const id = selectedRoleId();
    if (id === null) return null;
    return roles().find((r) => r.id === id) || null;
  });

  createEffect(
    () => selectedRole(),
    (role) => {
      if (role) {
        setLocalPermissions([...(role.permissions || [])]);
      } else {
        setLocalPermissions([]);
      }
    },
  );

  const isDirty = createMemo(() => {
    const role = selectedRole();
    if (!role) return false;
    const current = [...localPermissions()].sort();
    const original = [...(role.permissions || [])].sort();
    if (current.length !== original.length) return true;
    return current.some((p, i) => p !== original[i]);
  });

  const isRoleProtected = createMemo(() => {
    const r = selectedRole();
    if (!r) return true;
    return r.name === 'superadmin' || r.name === 'guest';
  });

  const hasWildcardPermissions = createMemo(() =>
    localPermissions().includes('*'),
  );

  const canEditPermissions = createMemo(() => {
    if (isRoleProtected()) return false;
    return auth.hasPermission('role:update');
  });

  const togglePermission = (perm: string) => {
    if (!canEditPermissions()) return;
    setLocalPermissions((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm],
    );
  };

  const handleSelectAll = () => {
    if (!canEditPermissions()) return;
    setLocalPermissions([...ALL_PERMISSIONS]);
  };

  const handleDeselectAll = () => {
    if (!canEditPermissions()) return;
    setLocalPermissions([]);
  };

  const handleSavePermissions = async () => {
    const role = selectedRole();
    if (!role || !canEditPermissions()) return;
    const permissionsError = validationMessage(v.safeParse(PermissionsSchema, localPermissions()));
    if (permissionsError) {
      setActionError(permissionsError);
      return;
    }
    clearNotifications();
    setIsSavingPermissions(true);
    try {
      unwrapWarehouseResult(await setRolePermissions(role.id, localPermissions()));
      setActionSuccess(`Permissions for role "${role.name}" updated successfully.`);
      refetchRoles();
      await auth.refetch();
    } catch (err: unknown) {
      setActionError(getErrorMessage(err) || 'Failed to update role permissions.');
    } finally {
      setIsSavingPermissions(false);
    }
  };

  const handleResetPermissions = () => {
    const role = selectedRole();
    if (role) setLocalPermissions([...(role.permissions || [])]);
  };

  const openCreateDialog = () => {
    setCreateName('');
    setCreateDescription('');
    setCreateError(null);
    setIsCreateOpen(true);
  };

  const handleCreateSubmit = async (e: Event) => {
    e.preventDefault();
    const payload = { name: createName(), description: createDescription(), permissions: [] as string[] };
    const validationError = validationMessage(v.safeParse(CreateRolePayloadSchema, payload));
    if (validationError) {
      setCreateError(validationError);
      return;
    }
    setCreateError(null);
    setIsCreating(true);
    try {
      const created = unwrapWarehouseResult(await createRole({ name: payload.name, description: payload.description, permissions: [] }));
      setIsCreateOpen(false);
      setActionSuccess(`Role "${created.name}" created successfully.`);
      refetchRoles();
      setSelectedRoleId(created.id);
    } catch (err: unknown) {
      setCreateError(getErrorMessage(err) || 'Failed to create role.');
    } finally {
      setIsCreating(false);
    }
  };

  const openEditDialog = (role: Role) => {
    setRoleToEdit(role);
    setEditName(role.name);
    setEditDescription(role.description || '');
    setEditError(null);
    setIsEditOpen(true);
  };

  const handleEditSubmit = async (e: Event) => {
    e.preventDefault();
    const role = roleToEdit();
    if (!role) return;
    const payload = { name: role.is_system ? role.name : editName(), description: editDescription() };
    const validationError = validationMessage(v.safeParse(UpdateRolePayloadSchema, payload));
    if (validationError) {
      setEditError(validationError);
      return;
    }
    setEditError(null);
    setIsEditing(true);
    try {
      const updated = unwrapWarehouseResult(await updateRole(role.id, payload));
      setIsEditOpen(false);
      setActionSuccess(`Role "${updated.name}" updated successfully.`);
      refetchRoles();
    } catch (err: unknown) {
      setEditError(getErrorMessage(err) || 'Failed to update role.');
    } finally {
      setIsEditing(false);
    }
  };

  const confirmDelete = async () => {
    const target = roleToDelete();
    if (!target) return;
    clearNotifications();
    setIsDeleting(true);
    try {
      unwrapWarehouseResult(await deleteRole(target.id));
      setActionSuccess(`Role "${target.name}" deleted successfully.`);
      setRoleToDelete(null);
      if (selectedRoleId() === target.id) {
        setSelectedRoleId(null);
      }
      refetchRoles();
    } catch (err: unknown) {
      setActionError(
        getErrorStatus(err) === 409
          ? t('roleManagement.roleInUse')
          : getErrorMessage(err) || 'Failed to delete role.',
      );
      setRoleToDelete(null);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div class="space-y-6">
      <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 class="text-2xl font-bold tracking-tight text-foreground">
            {t('roleManagement.title')}
          </h1>
          <p class="text-sm text-muted-foreground mt-1">
            {t('roleManagement.subtitle')}
          </p>
        </div>
        <div class="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            class="gap-1.5"
            onClick={refetchRoles}
          >
            <IconRefresh class="h-4 w-4" />
            {t('common.refresh')}
          </Button>
          <PermissionGuard permission="role:create">
            <Button size="sm" class="gap-1.5" onClick={openCreateDialog}>
              <IconPlus class="h-4 w-4" />
              {t('roleManagement.createRole')}
            </Button>
          </PermissionGuard>
        </div>
      </div>

      <Show when={actionSuccess()}>
        <div class="flex items-center gap-2 p-3 text-sm rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
          <IconCheck class="h-4 w-4 shrink-0" />
          <span>{actionSuccess()}</span>
        </div>
      </Show>

      <Show when={actionError()}>
        <div class="flex items-center gap-2 p-3 text-sm rounded-lg bg-destructive/15 text-destructive border border-destructive/20">
          <IconAlertCircle class="h-4 w-4 shrink-0" />
          <span>{actionError()}</span>
        </div>
      </Show>

      <Errored
        fallback={(err, reset) => {
          const e = err();
          return (
            <Alert variant="destructive">
              <AlertTitle>{t('common.error')}</AlertTitle>
              <AlertDescription class="flex items-center justify-between gap-2">
                <span>
                  {e instanceof Error ? e.message : 'Failed to load roles'}
                </span>
                <Button variant="outline" size="sm" onClick={reset}>
                  {t('common.retry')}
                </Button>
              </AlertDescription>
            </Alert>
          );
        }}
      >
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div class="lg:col-span-5 space-y-4">
            <Card class="border-border shadow-sm">
              <CardHeader class="pb-3 border-b border-border/60">
                <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div>
                    <CardTitle class="text-base font-semibold">
                      {t('roleManagement.rolesCard')}
                    </CardTitle>
                    <CardDescription class="text-xs">
                      <Loading fallback={<span>{t('common.loading')}</span>}>
                        <span>
                          {filteredRoles().length} role
                          {filteredRoles().length === 1 ? '' : 's'} total
                        </span>
                      </Loading>
                    </CardDescription>
                  </div>
                  <div class="w-full sm:w-48">
                    <TextField value={search()} onChange={setSearch}>
                      <div class="relative">
                        <IconSearch class="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                        <TextFieldInput
                          placeholder={t('roleManagement.filterPlaceholder')}
                          class="h-9 pl-8 text-xs bg-background"
                        />
                      </div>
                    </TextField>
                  </div>
                </div>
              </CardHeader>
              <CardContent class="p-0">
                <Table>
                  <TableHeader>
                    <TableRow class="hover:bg-transparent">
                      <TableHead class="w-[120px]">
                        {t('roleManagement.roleName')}
                      </TableHead>
                      <TableHead class="w-[80px]">Type</TableHead>
                      <TableHead class="w-[70px] text-center">Perms</TableHead>
                      <TableHead class="text-right w-[90px]">
                        {t('common.action')}
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    <Loading
                      fallback={
                        <TableRow>
                          <TableCell
                            colspan={4}
                            class="h-24 text-center text-sm text-muted-foreground"
                          >
                            {t('common.loading')}
                          </TableCell>
                        </TableRow>
                      }
                    >
                      <Show
                        when={filteredRoles().length > 0}
                        fallback={
                          <TableRow>
                            <TableCell
                              colspan={4}
                              class="h-24 text-center text-sm text-muted-foreground"
                            >
                              {t('roleManagement.noRoles')}
                            </TableCell>
                          </TableRow>
                        }
                      >
                        <For each={filteredRoles()}>
                          {(role) => {
                            const isSelected = () =>
                              selectedRoleId() === role.id;
                            return (
                              <TableRow
                                data-role-name={role.name}
                                class={[
                                  'cursor-pointer transition-colors',
                                  {
                                    'bg-primary/10 hover:bg-primary/15 font-medium':
                                      isSelected(),
                                    'hover:bg-muted/50': !isSelected(),
                                  },
                                ]}
                                onClick={() => setSelectedRoleId(role.id)}
                              >
                                <TableCell class="py-3">
                                  <div class="flex items-center gap-2">
                                    <span class="text-sm text-foreground">
                                      {role.name}
                                    </span>
                                  </div>
                                  <Show when={role.description}>
                                    <p class="text-xs text-muted-foreground line-clamp-1">
                                      {role.description}
                                    </p>
                                  </Show>
                                </TableCell>
                                <TableCell class="py-3">
                                  <Badge
                                    variant={
                                      role.is_system ? 'secondary' : 'outline'
                                    }
                                    class="text-[10px] px-1.5 py-0"
                                  >
                                    {role.is_system
                                      ? t('roleManagement.systemRole')
                                      : t('roleManagement.customRole')}
                                  </Badge>
                                </TableCell>
                                <TableCell class="py-3 text-center">
                                  <Badge
                                    variant="outline"
                                    class="text-xs font-mono"
                                  >
                                    {role.permissions?.length || 0}
                                  </Badge>
                                </TableCell>
                                <TableCell
                                  class="py-3 text-right"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <div class="flex items-center justify-end gap-1">
                                    <PermissionGuard permission="role:update">
                                      <Show
                                        when={
                                          role.name !== 'superadmin' &&
                                          role.name !== 'guest'
                                        }
                                      >
                                        <Button
                                          variant="ghost"
                                          size="icon"
                                          class="h-8 w-8 text-muted-foreground hover:text-foreground"
                                          title={t('roleManagement.editRole')}
                                          onClick={() => openEditDialog(role)}
                                        >
                                          <IconPencil class="h-4 w-4" />
                                        </Button>
                                      </Show>
                                    </PermissionGuard>
                                    <Show when={!role.is_system}>
                                      <PermissionGuard permission="role:delete">
                                        <Button
                                          variant="ghost"
                                          size="icon"
                                          class="h-8 w-8 text-destructive hover:bg-destructive/10"
                                          title={t('roleManagement.deleteRole')}
                                          onClick={() => setRoleToDelete(role)}
                                        >
                                          <IconTrash class="h-4 w-4" />
                                        </Button>
                                      </PermissionGuard>
                                    </Show>
                                  </div>
                                </TableCell>
                              </TableRow>
                            );
                          }}
                        </For>
                      </Show>
                    </Loading>
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </div>

          <div class="min-w-0 lg:col-span-7">
            <Loading
              fallback={
                <Card class="border-border shadow-sm p-8 text-center text-muted-foreground">
                  <p class="text-sm">{t('common.loading')}</p>
                </Card>
              }
            >
              <Show
                when={selectedRole()}
                fallback={
                  <Card class="border-border shadow-sm p-8 text-center text-muted-foreground">
                    <IconShield class="h-10 w-10 mx-auto mb-2 opacity-40" />
                    <p class="text-sm">
                      Select a role to configure permissions.
                    </p>
                  </Card>
                }
              >
                {(role) => (
                  <Card id="role-permission-editor" class="border-border shadow-sm">
                    <CardHeader class="pb-3 border-b border-border/60">
                      <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                        <div>
                          <div class="flex items-center gap-2">
                            <CardTitle class="text-base font-semibold">
                              {role().name}
                            </CardTitle>
                            <Badge
                              variant={
                                role().is_system ? 'secondary' : 'outline'
                              }
                              class="text-[10px] px-1.5 py-0"
                            >
                              {role().is_system
                                ? t('roleManagement.systemRole')
                                : t('roleManagement.customRole')}
                            </Badge>
                            <Show when={isDirty()}>
                              <Badge
                                variant="warning"
                                class="text-[10px] px-1.5 py-0"
                              >
                                Unsaved Changes
                              </Badge>
                            </Show>
                          </div>
                          <CardDescription class="text-xs mt-0.5">
                            {role().description || 'No description provided.'}
                          </CardDescription>
                        </div>

                        <Show when={canEditPermissions()}>
                          <div class="flex items-center gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              class="h-7 text-xs px-2"
                              onClick={handleSelectAll}
                            >
                              {t('roleManagement.selectAll')}
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              class="h-7 text-xs px-2"
                              onClick={handleDeselectAll}
                            >
                              {t('roleManagement.deselectAll')}
                            </Button>
                          </div>
                        </Show>
                      </div>
                    </CardHeader>

                    <CardContent class="p-4 space-y-4">
                      <Show when={isRoleProtected()}>
                        <Alert class="bg-muted/50 border-muted-foreground/20">
                          <IconLock class="h-4 w-4" />
                          <AlertTitle class="text-xs font-semibold">
                            Protected Role
                          </AlertTitle>
                          <AlertDescription class="text-xs text-muted-foreground">
                            {t('roleManagement.cannotModifySystemPerms')}
                          </AlertDescription>
                        </Alert>
                      </Show>

                      <Show
                        when={
                          !isRoleProtected() &&
                          !auth.hasPermission('role:update')
                        }
                      >
                        <Alert class="bg-muted/50 border-muted-foreground/20">
                          <IconLock class="h-4 w-4" />
                          <AlertTitle class="text-xs font-semibold">
                            Read Only
                          </AlertTitle>
                          <AlertDescription class="text-xs text-muted-foreground">
                            You do not have permission to modify role
                            permissions.
                          </AlertDescription>
                        </Alert>
                      </Show>
                      <div class="min-w-0 overflow-x-auto">
                        <table class="w-full min-w-[300px] table-fixed text-sm">
                          <caption class="sr-only">{t('roleManagement.permissionMatrix')}</caption>
                          <colgroup>
                            <col class="w-[29%]" />
                            <For each={MATRIX_COLUMNS}>{() => <col class="w-[14.2%]" />}</For>
                          </colgroup>
                          <thead>
                            <tr class="border-b border-border text-muted-foreground">
                              <th scope="col" class="px-1 py-2 text-left text-xs font-medium">{t('roleManagement.resource')}</th>
                              <For each={MATRIX_COLUMNS}>
                                {(column) => <th scope="col" class="px-0 py-2 text-center text-[11px] font-medium leading-tight break-words">{t(`roleManagement.${column}`)}</th>}
                              </For>
                            </tr>
                          </thead>
                          <For each={MATRIX_GROUPS}>
                            {(resource) => {
                              const resourceLabel = () => resource.labelKey ? t(resource.labelKey) : resource.fallbackLabel;
                              return (
                                <tbody>
                                  <Show when={resource.grouped}>
                                    <tr class="border-b border-border/60">
                                      <th scope="rowgroup" colspan={resource.activation ? undefined : 6} class="px-1 pt-3 pb-1 text-left font-semibold">
                                        {resourceLabel()}
                                      </th>
                                      <Show when={resource.activation}>
                                        {(activation) => (
                                          <For each={MATRIX_COLUMNS}>
                                            {(column) => (
                                              <td class="p-0 text-center">
                                                <Show when={column === 'active'}>
                                                  <Checkbox checked={hasWildcardPermissions() || localPermissions().includes(activation())} onChange={() => togglePermission(activation())} disabled={!canEditPermissions()} class="relative min-h-11 justify-center items-center space-x-0">
                                                    <CheckboxControl />
                                                    <CheckboxLabel class="absolute inset-0 cursor-pointer data-[disabled]:cursor-not-allowed">
                                                      <span class="sr-only">{resourceLabel()} — {t('roleManagement.pageAccess')} — {t('roleManagement.active')}</span>
                                                    </CheckboxLabel>
                                                  </Checkbox>
                                                </Show>
                                              </td>
                                            )}
                                          </For>
                                        )}
                                      </Show>
                                    </tr>
                                  </Show>
                                  <For each={resource.rows}>
                                    {(row) => {
                                      const rowLabel = () => row.labelKey
                                        ? t(`roleManagement.${row.labelKey}`)
                                        : resource.grouped ? row.fallbackLabel || resourceLabel() : resourceLabel();
                                      return (
                                        <tr class="border-b border-border/60">
                                          <th scope="row" class={['px-1 py-2 text-left text-xs font-medium leading-snug break-words', { 'pl-3': resource.grouped }]}>
                                            {rowLabel()}
                                          </th>
                                          <For each={MATRIX_COLUMNS}>
                                            {(column) => {
                                              const permission = row.grants[column];
                                              return (
                                                <td class="p-0 text-center">
                                                  {permission && (
                                                    <Checkbox
                                                      checked={hasWildcardPermissions() || localPermissions().includes(permission)}
                                                      onChange={() => togglePermission(permission)}
                                                      disabled={!canEditPermissions()}
                                                      class="relative min-h-11 justify-center items-center space-x-0"
                                                    >
                                                      <CheckboxControl />
                                                      <CheckboxLabel class="absolute inset-0 cursor-pointer data-[disabled]:cursor-not-allowed">
                                                        <span class="sr-only">
                                                          {resource.grouped ? `${resourceLabel()} — ${rowLabel()} — ` : `${rowLabel()} — `}
                                                          {t(`roleManagement.${column}`)}
                                                        </span>
                                                      </CheckboxLabel>
                                                    </Checkbox>
                                                  )}
                                                </td>
                                              );
                                            }}
                                          </For>
                                        </tr>
                                      );
                                    }}
                                  </For>
                                </tbody>
                              );
                            }}
                          </For>
                        </table>
                      </div>
                      <p class="text-xs leading-relaxed text-muted-foreground">{t('roleManagement.pageAccessDescription')}</p>
                      <p class="text-xs leading-relaxed text-muted-foreground">{t('roleManagement.opnamePermissionsDescription')}</p>
                    </CardContent>

                    <Show when={canEditPermissions()}>
                      <CardFooter class="pt-2 pb-4 border-t border-border/60 flex items-center justify-between">
                        <span class="text-xs text-muted-foreground">
                          {localPermissions().length} permission
                          {localPermissions().length === 1 ? '' : 's'} assigned
                        </span>
                        <div class="flex items-center gap-2">
                          <Show when={isDirty()}>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={handleResetPermissions}
                              disabled={isSavingPermissions()}
                            >
                              {t('common.reset')}
                            </Button>
                          </Show>
                          <Button
                            size="sm"
                            disabled={!isDirty() || isSavingPermissions()}
                            onClick={() => void handleSavePermissions()}
                            class="gap-1.5"
                          >
                            <Show
                              when={isSavingPermissions()}
                              fallback={<IconCheck class="h-4 w-4" />}
                            >
                              <IconRefresh class="h-4 w-4 animate-spin" />
                            </Show>
                            {isSavingPermissions()
                              ? t('common.saving')
                              : t('roleManagement.savePermissions')}
                          </Button>
                        </div>
                      </CardFooter>
                    </Show>
                  </Card>
                )}
              </Show>
            </Loading>
          </div>
        </div>
      </Errored>

      <Dialog open={isCreateOpen()} onOpenChange={setIsCreateOpen}>
        <DialogContent class="sm:max-w-[425px]">
          <form onSubmit={(e) => void handleCreateSubmit(e)}>
            <DialogHeader>
              <DialogTitle>{t('roleManagement.createRole')}</DialogTitle>
              <DialogDescription>
                Create a new custom role. You can assign permissions once the
                role is created.
              </DialogDescription>
            </DialogHeader>

            <div class="space-y-4 py-4">
              <Show when={createError()}>
                <div class="p-2.5 text-xs rounded-md bg-destructive/15 text-destructive border border-destructive/20 flex items-center gap-2">
                  <IconAlertCircle class="h-4 w-4 shrink-0" />
                  <span>{createError()}</span>
                </div>
              </Show>

              <TextField value={createName()} onChange={setCreateName}>
                <TextFieldLabel class="text-xs font-semibold">
                  {t('roleManagement.roleName')}
                </TextFieldLabel>
                <TextFieldInput
                  placeholder="e.g. warehouse-operator"
                  class="h-9 text-sm mt-1"
                  disabled={isCreating()}
                />
              </TextField>

              <TextField
                value={createDescription()}
                onChange={setCreateDescription}
              >
                <TextFieldLabel class="text-xs font-semibold">
                  {t('roleManagement.roleDescription')}
                </TextFieldLabel>
                <TextFieldInput
                  placeholder="e.g. Floor operator with label print capabilities"
                  class="h-9 text-sm mt-1"
                  disabled={isCreating()}
                />
              </TextField>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsCreateOpen(false)}
                disabled={isCreating()}
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="submit"
                disabled={isCreating() || !createFormValid()}
              >
                {isCreating() ? t('common.saving') : t('common.save')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={isEditOpen()} onOpenChange={setIsEditOpen}>
        <DialogContent class="sm:max-w-[425px]">
          <form onSubmit={(e) => void handleEditSubmit(e)}>
            <DialogHeader>
              <DialogTitle>{t('roleManagement.editRole')}</DialogTitle>
              <DialogDescription>
                Update the role details. System role names cannot be renamed.
              </DialogDescription>
            </DialogHeader>

            <div class="space-y-4 py-4">
              <Show when={editError()}>
                <div class="p-2.5 text-xs rounded-md bg-destructive/15 text-destructive border border-destructive/20 flex items-center gap-2">
                  <IconAlertCircle class="h-4 w-4 shrink-0" />
                  <span>{editError()}</span>
                </div>
              </Show>

              <TextField value={editName()} onChange={setEditName}>
                <TextFieldLabel class="text-xs font-semibold">
                  {t('roleManagement.roleName')}
                </TextFieldLabel>
                <TextFieldInput
                  class="h-9 text-sm mt-1"
                  disabled={Boolean(isEditing() || roleToEdit()?.is_system)}
                />
                <Show when={roleToEdit()?.is_system}>
                  <p class="text-[11px] text-muted-foreground mt-1">
                    System role names are immutable.
                  </p>
                </Show>
              </TextField>

              <TextField
                value={editDescription()}
                onChange={setEditDescription}
              >
                <TextFieldLabel class="text-xs font-semibold">
                  {t('roleManagement.roleDescription')}
                </TextFieldLabel>
                <TextFieldInput
                  class="h-9 text-sm mt-1"
                  disabled={isEditing()}
                />
              </TextField>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsEditOpen(false)}
                disabled={isEditing()}
              >
                {t('common.cancel')}
              </Button>
              <Button type="submit" disabled={isEditing() || !editFormValid()}>
                {isEditing() ? t('common.saving') : t('common.save')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={Boolean(roleToDelete())}
        onOpenChange={(open) => !open && setRoleToDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogTitle class="flex items-center gap-2">
            <IconAlertCircle class="h-5 w-5 text-destructive" />
            <span>{t('roleManagement.deleteRole')}</span>
          </AlertDialogTitle>
          <AlertDialogDescription class="py-2 text-sm">
            {t('roleManagement.confirmDeleteRole')}{' '}
            <strong>&ldquo;{roleToDelete()?.name}&rdquo;</strong>? This action
            cannot be undone.
          </AlertDialogDescription>
          <AlertDialogFooter>
            <Button
              variant="outline"
              onClick={() => setRoleToDelete(null)}
              disabled={isDeleting()}
            >
              {t('common.cancel')}
            </Button>
            <Button
              variant="destructive"
              onClick={() => void confirmDelete()}
              disabled={isDeleting()}
            >
              {isDeleting() ? t('common.deleting') : t('common.delete')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};
