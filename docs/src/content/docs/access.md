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

In **Role Management** (`/admin/roles`), select a role or choose **Create Role**. Enter a name and description, then save. The permission matrix has **Create**, **Read**, **Update**, **Delete**, and **Active** columns. Turn on only the available permissions the role needs; unavailable cells have no toggle.

| To let users… | Turn on |
| --- | --- |
| Open the label printing workspace | Barcode Printer → Active (page access) |
| See sessions you created | Stock Opname → Own Runs → Read |
| See all sessions, including your own | Stock Opname → All Runs → Read |
| Import files and count stock | Stock Opname → Import & Count → Active, plus visibility |
| Submit a session for review | Stock Opname → Import & Count → Active, plus the Counting Lock |
| Verify another contributor's session | Stock Opname → Review → Active, plus visibility |
| Verify your own contributed session | Stock Opname → Self Approve → Active, plus visibility |
| Return a session for correction | Review or Self Approve, depending on contribution, plus visibility |
| Return and edit a session | Review/Self Approve, Import & Count and the released Counting Lock |
| Download Accurate Import or Reconciliation Report | Stock Opname → Export → Active, plus visibility |
| Delete your own visible session | No additional permission |
| Delete another user's visible session | Stock Opname → All Runs → Delete, plus All Runs → Read |

These permissions are independent. Review does not grant Self Approve, and Self Approve does not grant review of unrelated sessions. Override Lock is still required to take over an already-held active lock; acquiring a lock released by Return for correction does not require Override Lock.

**Check permissions with a regular user.** Local sign-in bypass grants superadmin access regardless of role settings. To check restrictions, use a signed-in test user with the intended role and try both an allowed action and one that should be denied.

**Barcode Printer → Active** controls access to the workspace. **Page Designs** and **Label Presets** have separate permissions for saved designs and presets. Turning off page access does not change those permissions; they remain saved and are effective only while the page is active. You can edit them while page access is inactive.

**RBAC Template** (`/admin/rbac-template`) is an example page for developers. You can't change permissions there.

Choose **Save Permissions**, then refresh the page and check the permissions. A change applies to everyone who has that role. You can't change the permissions of the guest and superadmin roles. Before you delete a role, move its users to another role.
