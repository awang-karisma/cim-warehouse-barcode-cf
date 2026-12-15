---
title: "Users & roles"
description: "Approve new users and give each person only the access they need for their job."
---

New users can't do anything until an administrator approves them. After approval, the user's role decides which workspaces they can open and what they can do there.

## Approve a new user

1. Open **User Management** (`/admin/users`). Before you approve anyone, check with the person in charge of access that the email address is correct and that the person really needs access.
2. Select **Approve**. The user gets the `user` role. Refresh the page to confirm. If the person needs a different role, check what that role allows first, then choose it from the role list. Changes take effect right away.
3. Ask the person to select **Check Status Again** and confirm that they can open the workspace they need.

To approve users, you need **Create** or **Update** permission for User Management. To change a user's role, you need **Update** for User Management and **Read** for Role Management, so that you can see the list of roles. You can't change your own role or the role of a superadmin account.

## Set up a role

In **Role Management** (`/admin/roles`), select a role or choose **Create Role**. Enter a name and description, then save. Use the permission table to turn on only what the role needs.

| To let users… | Turn on |
| --- | --- |
| Open the label printing workspace | Barcode Printer → Read |
| See stock sessions | Stock Opname → Read |
| Import files, count stock and complete sessions | Stock Opname → Write as well |
| Reopen a completed session | Stock Opname → Review as well |
| Download the stock results | Stock Opname → Export as well |

Saved label designs have their own permissions under **Page Designs** and **Label Presets**. **RBAC Template** (`/admin/rbac-template`) is an example page for developers. You can't change permissions there.

Choose **Save Permissions**, then refresh the page and check the table. A change applies to everyone who has that role. You can't change the permissions of the guest and superadmin roles. Before you delete a role, move its users to another role.
