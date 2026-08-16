"use client";

import { useState, type FormEvent } from "react";
import { Role } from "@prisma/client";
import { toast } from "sonner";
import { Copy, KeyRound } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { resetUserPasswordAction, updateUserRoleAction } from "@/app/actions/admin";
import { generateTemporaryPassword } from "@/lib/auth/password-policy";

type AdminUser = { id: string; email: string; name: string | null; role: Role };

export function UserAdmin({ users }: { users: AdminUser[] }) {
  const [resetUser, setResetUser] = useState<AdminUser | null>(null);

  async function onRole(userId: string, role: Role) {
    const result = await updateUserRoleAction(userId, role);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success("نقش به‌روز شد");
  }

  return (
    <>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>ایمیل</TableHead>
            <TableHead>نام</TableHead>
            <TableHead>نقش</TableHead>
            <TableHead className="w-40">رمز عبور</TableHead>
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
              <TableCell>
                <Button variant="outline" size="sm" onClick={() => setResetUser(user)}>
                  <KeyRound className="h-3.5 w-3.5" />
                  بازنشانی رمز
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <ResetPasswordDialog user={resetUser} onClose={() => setResetUser(null)} />
    </>
  );
}

function ResetPasswordDialog({ user, onClose }: { user: AdminUser | null; onClose: () => void }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [generated, setGenerated] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, setPending] = useState(false);

  function resetForm() {
    setPassword("");
    setConfirm("");
    setGenerated(null);
    setDone(false);
    setPending(false);
  }

  function handleOpenChange(open: boolean) {
    if (!open) {
      resetForm();
      onClose();
    }
  }

  function fillGenerated() {
    const next = generateTemporaryPassword();
    setPassword(next);
    setConfirm(next);
    setGenerated(next);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!user) {
      return;
    }
    if (password !== confirm) {
      toast.error("رمز عبور و تکرار آن یکسان نیستند.");
      return;
    }
    setPending(true);
    const result = await resetUserPasswordAction(user.id, password);
    setPending(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setDone(true);
    toast.success("رمز عبور بازنشانی شد");
  }

  async function copyPassword() {
    const value = generated ?? password;
    try {
      await navigator.clipboard.writeText(value);
      toast.success("رمز کپی شد");
    } catch {
      toast.error("کپی انجام نشد");
    }
  }

  return (
    <Dialog open={Boolean(user)} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>بازنشانی رمز عبور</DialogTitle>
          <DialogDescription>
            {user
              ? `رمز جدید برای ${user.email} تنظیم می‌شود. این مقدار در سرور ذخیرهٔ هش‌شده می‌شود و بعداً قابل مشاهده نیست.`
              : null}
          </DialogDescription>
        </DialogHeader>
        {done ? (
          <div className="space-y-3">
            <p className="text-sm">رمز عبور به‌روز شد. این مقدار را یک‌بار به کاربر منتقل کنید.</p>
            <div className="flex items-center gap-2">
              <Input dir="ltr" readOnly value={generated ?? password} className="font-mono" />
              <Button type="button" variant="outline" size="icon" onClick={copyPassword} aria-label="کپی رمز">
                <Copy className="h-4 w-4" />
              </Button>
            </div>
            <DialogFooter>
              <Button type="button" onClick={() => handleOpenChange(false)}>
                بستن
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form onSubmit={onSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="new-password">رمز عبور جدید</Label>
              <Input
                id="new-password"
                dir="ltr"
                type={generated ? "text" : "password"}
                autoComplete="new-password"
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  setGenerated(null);
                }}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirm-password">تکرار رمز عبور</Label>
              <Input
                id="confirm-password"
                dir="ltr"
                type={generated ? "text" : "password"}
                autoComplete="new-password"
                value={confirm}
                onChange={(event) => {
                  setConfirm(event.target.value);
                  setGenerated(null);
                }}
                required
              />
            </div>
            <p className="text-xs text-muted-foreground">حداقل ۱۰ کاراکتر، شامل حرف لاتین و عدد.</p>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
                انصراف
              </Button>
              <Button type="button" variant="secondary" onClick={fillGenerated}>
                تولید رمز موقت
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? "در حال ذخیره..." : "بازنشانی"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
