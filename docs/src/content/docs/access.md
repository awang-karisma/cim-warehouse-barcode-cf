---
title: "Users & roles"
description: "Approve a verified account and grant only the permissions needed for the job."
---

Approval admits a user to the app. Their role determines which workspaces and actions they can use.

## Approve an account

1. Open **User Management** (`/admin/users`). Verify the pending email and requested work with the person responsible for access.
2. Select **Approve**. Refresh and check that the role is `user`. If another role is required, select it only after checking its permissions. The change takes effect immediately.
3. Ask the operator to choose **Check Status Again** and confirm they can open the required workspace.

Approving requires User Management **Create** or **Update**. Changing a role requires **Update** and Role Management **Read** to list the choices. You cannot change your own role or the protected superadmin account here.

## Configure a role

In **Role Management** (`/admin/roles`), select a role or choose **Create Role**, enter a name and description, then save. Use the permission matrix to grant the smallest set needed.

| Task | Permission |
| --- | --- |
| Open the print workspace | Barcode Printer → Read |
| Browse stock sessions | Stock Opname → Read |
| Import, count and complete | Add Write |
| Reopen a completed session | Add Review |
| Download stock results | Add Export |

Page Designs and Label Presets have separate permissions. **RBAC Template** (`/admin/rbac-template`) is a reference, not the editor.

Choose **Save Permissions**, refresh and check the matrix. Changes affect everyone assigned to that role. Guest and superadmin permissions are protected. Reassign users before deleting a role.
