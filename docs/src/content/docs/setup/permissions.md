---
title: "Add a permission"
description: "Protect a new page, action or API call with a role permission, from the permission list to the server check, the screen and the Role Management matrix."
---

Users get permissions only through their role. A permission is a `resource:verb` pair, such as `opname:review` or `role:update`, and the server checks it on every call. To protect something new, follow the steps below in order. Hiding a button is not enough on its own, because anyone can still call the server.

## 1. Add it to the permission list

All permissions are listed in `PERMISSION_RESOURCES` in `src/domain.ts`. Add a verb to an existing resource, or add a new resource with a label and its verbs:

```ts
export const PERMISSION_RESOURCES = {
  // ...
  report: { label: 'Reports', verbs: ['read', 'export'] },
} as const;
```

The `Permission` type is built from this list. After this step, TypeScript accepts `'report:read'` and rejects a misspelt permission everywhere in the code. The server also refuses to save a role with a permission that isn't in the list.

If the permission belongs to a page in the app, add the resource to that page in `PERMISSION_PAGES` (in the same file), so Role Management shows it under the page's name. Resources that aren't on any page appear in their own group, under their `label`.

## 2. Check it on the server

Every server function that reads or changes protected data runs through `executeAuthorizedCall` (`src/server/request.ts`). Pass the permission in its options:

```ts
export async function exportReport(id: number) {
  'use server';
  return executeAuthorizedCall('exportReport', { mutation: true, permission: 'report:export' }, async ({ bindings, user }) => {
    // Only runs for a signed-in user whose role has report:export.
  });
}
```

- `permission` accepts one permission or a list. With a list, any one of them is enough, for example `['opname:read', 'opname:read-all']`.
- Without the permission, the call returns 403 "Insufficient permissions" and the function body never runs.
- Set `mutation: true` for anything that changes data. The call is then also refused from another site.
- For a decision inside the function, such as "own sessions only" versus "all sessions", use `hasPermission(user, 'opname:read-all')` from the same file.

The superadmin role and the local sign-in bypass pass every check.

## 3. Show it in the app

In a component, use `<PermissionGuard>` or `useAuth()` from `src/auth.tsx`. These only decide what the user sees; the server check from step 2 is what actually protects the data.

```tsx
<PermissionGuard permission="report:export" fallback={<DisabledExportButton />}>
  <ExportButton />
</PermissionGuard>
```

```tsx
const auth = useAuth();
const canExport = createMemo(() => auth.hasPermission('report:export'));
const canSeeReports = createMemo(() => auth.hasAnyPermission('report:read', 'report:export'));
```

- Hide or disable a button with `<PermissionGuard>`. Without a `fallback`, it shows nothing.
- Show a sidebar item only when the user can open the page, as `src/components/app-sidebar.tsx` does.
- Block a whole page by route the way `src/components/barcode/LabelPrintRouteGuard.tsx` does for the Barcode Printer.

## 4. Grant it to roles

A new permission is granted to no role. Superadmin still passes because it passes every check. Give it to the built-in roles that should have it in a new migration. Give it the next free number in `migrations/`, for example `migrations/0015_report_permissions.sql` if the last one is `0014_remove_audit_sheet.sql`:

```sql
INSERT OR IGNORE INTO role_permissions (role_id, permission)
SELECT id, 'report:read' FROM roles WHERE name IN ('user', 'admin') AND is_system = 1;

INSERT OR IGNORE INTO role_permissions (role_id, permission)
SELECT id, 'report:export' FROM roles WHERE name = 'admin' AND is_system = 1;
```

`INSERT OR IGNORE` makes the migration safe to apply to a database that already has the grant. Apply it locally with `pnpm db:migrate:local`; deployments apply it automatically (see [D1 migrations](../migrations/)). Leave guest and superadmin out: their permissions can't be changed.

Administrators can then change who has the permission under **Role Management**. Create, read, update and delete get their own columns there. Any other verb becomes its own row with an **Active** switch, labelled with the verb. To give rows clearer names, as Stock Opname does (**Own Runs**, **All Runs**, **Self Approve**), add the resource to `RESOURCE_ROWS` in `src/pages/RoleManagement.tsx`, and add each label to `roleManagement` in both `src/i18n/en.ts` and `src/i18n/id.ts`.

## 5. Test it

1. Run `pnpm test`.
2. Sign in as a test user whose role does **not** have the permission. Check that the button or page is hidden and the server call is refused. The local sign-in bypass can't show this, because it signs you in as superadmin.
3. Turn the permission on for that role, save, refresh, and check that it works.
4. Describe the new permission for administrators in [Users & roles](../../access/), in both languages.
