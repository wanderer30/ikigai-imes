"use client";

import { useState } from "react";
import { UserRole, UserStatus } from "@prisma/client";
import { MoreHorizontal, Pencil, UserCheck, UserPlus, UserX, Users } from "lucide-react";
import { toggleUserStatusAction } from "@/lib/actions/user.actions";
import { userRoleLabels, userStatusLabels } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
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
};

function RoleBadge({ role }: { role: UserRole }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
        role === UserRole.ADMIN
          ? "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-400"
          : "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300",
      )}
    >
      {userRoleLabels[role]}
    </span>
  );
}

function UserStatusBadge({ status }: { status: UserStatus }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
        status === UserStatus.ACTIVE
          ? "bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-400"
          : "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-400",
      )}
    >
      {userStatusLabels[status]}
    </span>
  );
}

export function UsersTable({ users }: UsersTableProps) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<UserRow | null>(null);
  const [, setRefreshKey] = useState(0);

  function handleEdit(user: UserRow) {
    setSelectedUser(user);
    setDialogOpen(true);
  }

  function handleCreate() {
    setSelectedUser(null);
    setDialogOpen(true);
  }

  async function handleToggleStatus(user: UserRow) {
    await toggleUserStatusAction(user.id);
    setRefreshKey((k) => k + 1);
    window.location.reload();
  }

  return (
    <>
      <div className="mb-4 flex justify-end">
        <Button
          onClick={handleCreate}
          className="bg-blue-600 text-white transition-colors duration-200 hover:bg-blue-700"
        >
          <UserPlus className="mr-2 h-4 w-4" />
          Add User
        </Button>
      </div>

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
        <Table>
          <TableHeader>
            <TableRow className="border-gray-200 bg-gray-50 hover:bg-gray-50 dark:border-gray-800 dark:bg-gray-900/50">
              <TableHead className="text-gray-700 dark:text-gray-300">Full Name</TableHead>
              <TableHead className="text-gray-700 dark:text-gray-300">Username</TableHead>
              <TableHead className="text-gray-700 dark:text-gray-300">Role</TableHead>
              <TableHead className="text-gray-700 dark:text-gray-300">Status</TableHead>
              <TableHead className="w-[80px] text-gray-700 dark:text-gray-300">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="h-32 text-center">
                  <div className="flex flex-col items-center gap-2 text-gray-500 dark:text-gray-400">
                    <Users className="h-8 w-8 opacity-50" />
                    <p>No users found.</p>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              users.map((user) => (
                <TableRow
                  key={user.id}
                  className="transition-colors duration-200 hover:bg-gray-50 dark:hover:bg-gray-800"
                >
                  <TableCell className="font-medium text-gray-900 dark:text-gray-100">
                    {user.fullName}
                  </TableCell>
                  <TableCell className="text-gray-600 dark:text-gray-400">{user.username}</TableCell>
                  <TableCell>
                    <RoleBadge role={user.role} />
                  </TableCell>
                  <TableCell>
                    <UserStatusBadge status={user.status} />
                  </TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={<Button variant="ghost" size="icon" />}
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => handleEdit(user)}>
                          <Pencil className="mr-2 h-4 w-4" />
                          Edit
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => handleToggleStatus(user)}>
                          {user.status === UserStatus.ACTIVE ? (
                            <>
                              <UserX className="mr-2 h-4 w-4" />
                              Deactivate
                            </>
                          ) : (
                            <>
                              <UserCheck className="mr-2 h-4 w-4" />
                              Activate
                            </>
                          )}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <UserFormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        user={selectedUser}
        onSuccess={() => window.location.reload()}
      />
    </>
  );
}
