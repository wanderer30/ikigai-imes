"use client";

import { useState } from "react";
import { UserRole, UserStatus } from "@prisma/client";
import { MoreHorizontal, Pencil, UserCheck, UserX } from "lucide-react";
import { toggleUserStatusAction } from "@/lib/actions/user.actions";
import { userRoleLabels, userStatusLabels } from "@/lib/constants";
import { Badge } from "@/components/ui/badge";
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
        <Button onClick={handleCreate}>Add User</Button>
      </div>
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Full Name</TableHead>
              <TableHead>Username</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="w-[80px]">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                  No users found.
                </TableCell>
              </TableRow>
            ) : (
              users.map((user) => (
                <TableRow key={user.id}>
                  <TableCell className="font-medium">{user.fullName}</TableCell>
                  <TableCell>{user.username}</TableCell>
                  <TableCell>{userRoleLabels[user.role]}</TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        user.status === UserStatus.ACTIVE ? "default" : "secondary"
                      }
                    >
                      {userStatusLabels[user.status]}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger>
                        <Button variant="ghost" size="icon">
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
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
