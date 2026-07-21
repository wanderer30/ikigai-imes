"use client";

import { useState } from "react";
import { UserRole, UserStatus } from "@prisma/client";
import {
  MoreHorizontal,
  Pencil,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import {
  deleteUserAction,
  toggleUserStatusAction,
} from "@/lib/actions/user.actions";
import { userRoleLabels, userStatusLabels } from "@/lib/constants";
import { statusBadge } from "@/lib/ui/theme";
import { DataPanel, NestedTable } from "@/components/layout/app-header";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { UserFormDialog } from "@/components/users/user-form-dialog";

export type UserRow = {
  id: string;
  fullName: string;
  username: string;
  role: UserRole;
  status: UserStatus;
  createdAt: Date;
};

type UsersTableProps = {
  users: UserRow[];
  currentUserId: string;
};

function RoleBadge({ role }: { role: UserRole }) {
  return (
    <span className={statusBadge(role === UserRole.ADMIN ? "primary" : "muted")}>
      {userRoleLabels[role]}
    </span>
  );
}

function UserStatusBadge({ status }: { status: UserStatus }) {
  return (
    <span className={statusBadge(status === UserStatus.ACTIVE ? "primary" : "muted")}>
      {userStatusLabels[status]}
    </span>
  );
}

export function UsersTable({ users, currentUserId }: UsersTableProps) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<UserRow | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);

  function handleEdit(user: UserRow) {
    setSelectedUser(user);
    setDialogOpen(true);
  }

  function handleCreate() {
    setSelectedUser(null);
    setDialogOpen(true);
  }

  async function handleToggleStatus(user: UserRow) {
    setPendingId(user.id);
    const result = await toggleUserStatusAction(user.id);
    setPendingId(null);
    if (!result.success) {
      toast.error(result.error ?? "Failed to update status");
      return;
    }
    toast.success(
      user.status === UserStatus.ACTIVE ? "User deactivated" : "User activated",
    );
    window.location.reload();
  }

  async function handleDelete(user: UserRow) {
    if (user.id === currentUserId) {
      toast.error("You cannot delete your own account");
      return;
    }

    const confirmed = window.confirm(
      `Permanently delete "${user.fullName}" (${user.username})?\n\nThis cannot be undone. Users with forms or submissions cannot be deleted — deactivate them instead.`,
    );
    if (!confirmed) return;

    setPendingId(user.id);
    const result = await deleteUserAction(user.id);
    setPendingId(null);

    if (!result.success) {
      toast.error(result.error ?? "Failed to delete user");
      return;
    }

    toast.success("User deleted");
    window.location.reload();
  }

  return (
    <>
      <DataPanel>
        <div className="flex justify-end">
          <Button onClick={handleCreate} className="h-10">
            <UserPlus className="mr-2 size-4" />
            Add User
          </Button>
        </div>

        <NestedTable>
          <Table>
            <TableHeader>
              <TableRow className="border-b border-slate-200 bg-white hover:bg-white dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-900">
                <TableHead className="h-9 px-3 text-xs font-normal text-slate-500 dark:text-slate-400">
                  Full Name
                </TableHead>
                <TableHead className="h-9 px-3 text-xs font-normal text-slate-500 dark:text-slate-400">
                  Username
                </TableHead>
                <TableHead className="h-9 px-3 text-xs font-normal text-slate-500 dark:text-slate-400">
                  Role
                </TableHead>
                <TableHead className="h-9 px-3 text-xs font-normal text-slate-500 dark:text-slate-400">
                  Status
                </TableHead>
                <TableHead className="h-9 w-[80px] px-3 text-right text-xs font-normal text-slate-500 dark:text-slate-400">
                  Actions
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="h-24 text-center">
                    <div className="flex flex-col items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                      <Users className="size-8 opacity-50" />
                      <p>No users found.</p>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                users.map((user) => (
                  <TableRow
                    key={user.id}
                    className="border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800/50"
                  >
                    <TableCell className="px-3 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                      {user.fullName}
                    </TableCell>
                    <TableCell className="px-3 py-2.5 text-slate-600 dark:text-slate-400">
                      {user.username}
                    </TableCell>
                    <TableCell className="px-3 py-2.5">
                      <RoleBadge role={user.role} />
                    </TableCell>
                    <TableCell className="px-3 py-2.5">
                      <UserStatusBadge status={user.status} />
                    </TableCell>
                    <TableCell className="px-3 py-2.5 text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-8"
                              disabled={pendingId === user.id}
                            />
                          }
                        >
                          <MoreHorizontal className="size-4" />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => handleEdit(user)}>
                            <Pencil className="mr-2 size-4" />
                            Edit
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => handleToggleStatus(user)}>
                            {user.status === UserStatus.ACTIVE ? (
                              <>
                                <UserX className="mr-2 size-4" />
                                Deactivate
                              </>
                            ) : (
                              <>
                                <UserCheck className="mr-2 size-4" />
                                Activate
                              </>
                            )}
                          </DropdownMenuItem>
                          {user.id !== currentUserId ? (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                variant="destructive"
                                onClick={() => handleDelete(user)}
                              >
                                <Trash2 className="mr-2 size-4" />
                                Delete permanently
                              </DropdownMenuItem>
                            </>
                          ) : null}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </NestedTable>
      </DataPanel>

      <UserFormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        user={selectedUser}
        onSuccess={() => window.location.reload()}
      />
    </>
  );
}
