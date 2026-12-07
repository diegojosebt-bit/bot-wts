"use client";

import { useState, useEffect, useCallback } from "react";
import { toast } from "sonner";
import { Plus, Pencil, Loader2, Shield, User as UserIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { ROLE_LABELS, type UserRole } from "@/lib/constants";
import { getInitials } from "@/lib/utils";

interface UserItem {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  active: boolean;
  avatarColor: string;
}

export function UsersView() {
  const [users, setUsers] = useState<UserItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<UserItem | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<UserRole>("EMPLOYEE");
  const [saving, setSaving] = useState(false);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/users");
      if (res.ok) {
        const d = await res.json();
        setUsers(d.users || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  function openCreate() {
    setEditing(null);
    setName("");
    setEmail("");
    setPassword("");
    setRole("EMPLOYEE");
    setModalOpen(true);
  }

  function openEdit(u: UserItem) {
    setEditing(u);
    setName(u.name);
    setEmail(u.email);
    setPassword("");
    setRole(u.role);
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const url = editing ? `/api/users/${editing.id}` : "/api/users";
      const method = editing ? "PATCH" : "POST";
      const payload = editing
        ? { name, role, ...(password ? { password } : {}) }
        : { name, email, password, role };

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const d = await res.json();
      if (!res.ok) {
        toast.error(d.error || "No se pudo guardar");
        return;
      }
      toast.success(editing ? "Usuario actualizado" : "Empleado creado");
      setModalOpen(false);
      loadUsers();
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(u: UserItem) {
    const res = await fetch(`/api/users/${u.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: !u.active }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || "No se pudo cambiar el estado");
      return;
    }
    toast.success(u.active ? "Usuario desactivado" : "Usuario activado");
    loadUsers();
  }

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Usuarios</h1>
          <p className="text-xs text-slate-500">
            Alta, edición y desactivación de empleados y administradores del negocio
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" />
          Nuevo empleado
        </Button>
      </div>

      <Card className="overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-16 text-slate-400 gap-2 text-sm">
            <Loader2 className="h-4 w-4 animate-spin" />
            Cargando usuarios...
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {users.map((u) => (
              <div
                key={u.id}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="h-9 w-9 rounded-full text-xs font-semibold text-white flex items-center justify-center shrink-0"
                    style={{ backgroundColor: u.avatarColor }}
                  >
                    {getInitials(u.name)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900 truncate">
                        {u.name}
                      </span>
                      <Badge variant={u.role === "ADMIN" ? "default" : "secondary"} className="text-[10px]">
                        {u.role === "ADMIN" ? (
                          <Shield className="h-2.5 w-2.5" />
                        ) : (
                          <UserIcon className="h-2.5 w-2.5" />
                        )}
                        {ROLE_LABELS[u.role]}
                      </Badge>
                      {!u.active && (
                        <Badge variant="destructive" className="text-[10px]">
                          Desactivado
                        </Badge>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 truncate">{u.email}</div>
                  </div>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  <div className="flex items-center gap-2 text-xs text-slate-600">
                    <span>Activo</span>
                    <Switch checked={u.active} onCheckedChange={() => handleToggleActive(u)} />
                  </div>
                  <Button variant="outline" size="sm" onClick={() => openEdit(u)}>
                    <Pencil className="h-3.5 w-3.5" />
                    Editar
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? "Editar usuario" : "Nuevo empleado"}</DialogTitle>
            <DialogDescription>
              {editing
                ? "Modifica el nombre, rol o restablece la contraseña."
                : "Crea una cuenta de acceso para un miembro del equipo."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-3.5">
            <div className="space-y-1">
              <Label>Nombre completo *</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
            {!editing && (
              <div className="space-y-1">
                <Label>Correo electrónico *</Label>
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
            )}
            <div className="space-y-1">
              <Label>Rol</Label>
              <select
                className="flex h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
              >
                <option value="EMPLOYEE">Empleado</option>
                <option value="ADMIN">Administrador</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label>
                {editing ? "Nueva contraseña (dejar vacío para no cambiar)" : "Contraseña *"}
              </Label>
              <Input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required={!editing}
                minLength={8}
                maxLength={100}
                placeholder="Mínimo 8 caracteres"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Guardando..." : "Guardar"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
