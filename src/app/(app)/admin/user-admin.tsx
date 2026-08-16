"use client";

import { Role } from "@prisma/client";
import { toast } from "sonner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { updateUserRoleAction } from "@/app/actions/admin";

export function UserAdmin({
  users,
}: {
  users: Array<{ id: string; email: string; name: string | null; role: Role }>;
}) {
  async function onRole(userId: string, role: Role) {
    const result = await updateUserRoleAction(userId, role);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success("نقش به‌روز شد");
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>ایمیل</TableHead>
          <TableHead>نام</TableHead>
          <TableHead>نقش</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {users.map((user) => (
          <TableRow key={user.id}>
            <TableCell>{user.email}</TableCell>
            <TableCell>{user.name}</TableCell>
            <TableCell>
              <Select defaultValue={user.role} onValueChange={(value) => onRole(user.id, value as Role)}>
                <SelectTrigger className="w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="VIEWER">مشاهده‌گر</SelectItem>
                  <SelectItem value="OPERATOR">اپراتور</SelectItem>
                  <SelectItem value="APPROVER">تصویب‌کننده</SelectItem>
                  <SelectItem value="ADMIN">مدیر</SelectItem>
                </SelectContent>
              </Select>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
