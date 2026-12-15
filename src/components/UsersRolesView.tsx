import { useEffect, useState, type FormEvent } from 'react';
import {
  UserPlus,
  Shield,
  History,
  KeyRound,
  LogOut,
  Ban,
  CheckCircle2,
  Plus,
  Save,
  Trash2,
  Pencil,
  X,
} from 'lucide-react';
import {
  PERMISSION_MODULES,
  type Employee,
  type ModulePermission,
  type PermissionMap,
  type Role,
  type Scope,
  type UserAccount,
} from '../types.ts';
import { t, type Lang } from '../i18n.ts';
import { apiFetch } from '../lib/api.ts';

interface UsersRolesViewProps {
  lang: Lang;
  canEdit: boolean;
  canCreate: boolean;
  onClaimsMayHaveChanged: () => Promise<void>;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

const emptyPerm = (): ModulePermission => ({
  view: false,
  create: false,
  edit: false,
  approve: false,
  export: false,
  scope: 'own',
});

export function UsersRolesView({
  lang,
  canEdit,
  canCreate,
  onClaimsMayHaveChanged,
  onError,
  onNotice,
}: UsersRolesViewProps) {
  const [subTab, setSubTab] = useState<'users' | 'roles'>('users');
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);

  // Invite modal
  const [showInvite, setShowInvite] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteEmpId, setInviteEmpId] = useState('');
  const [inviteRoles, setInviteRoles] = useState<string[]>(['employee']);
  const [saving, setSaving] = useState(false);

  // Login history modal
  const [historyUser, setHistoryUser] = useState<UserAccount | null>(null);

  // Edit user modal
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);
  const [editUserName, setEditUserName] = useState('');
  const [editUserEmpId, setEditUserEmpId] = useState('');
  const [editUserRoles, setEditUserRoles] = useState<string[]>([]);

  // Delete user confirmation
  const [confirmDeleteUser, setConfirmDeleteUser] = useState<UserAccount | null>(null);

  // Role editor
  const [selectedRoleId, setSelectedRoleId] = useState<string>('');
  const [roleDraftNameEn, setRoleDraftNameEn] = useState('');
  const [roleDraftNameAr, setRoleDraftNameAr] = useState('');
  const [roleDraftDesc, setRoleDraftDesc] = useState('');
  const [roleDraftPerms, setRoleDraftPerms] = useState<PermissionMap>({});
  const [isNewRole, setIsNewRole] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [uRes, rRes, eRes] = await Promise.all([
        apiFetch<{ users: UserAccount[] }>('/api/users'),
        apiFetch<{ roles: Role[] }>('/api/roles'),
        apiFetch<{ employees: Employee[] }>('/api/employees').catch(() => ({ employees: [] })),
      ]);
      setUsers(uRes.users || []);
      setRoles(rRes.roles || []);
      setEmployees(eRes.employees || []);
      if (rRes.roles?.length && !selectedRoleId && !isNewRole) {
        selectRole(rRes.roles[0]);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load users and roles.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const selectRole = (r: Role) => {
    setIsNewRole(false);
    setSelectedRoleId(r.id);
    setRoleDraftNameEn(r.nameEn);
    setRoleDraftNameAr(r.nameAr);
    setRoleDraftDesc(r.description || '');
    setRoleDraftPerms(structuredClone(r.permissions || {}));
  };

  const startNewRole = () => {
    setIsNewRole(true);
    setSelectedRoleId('__new__');
    setRoleDraftNameEn('');
    setRoleDraftNameAr('');
    setRoleDraftDesc('');
    setRoleDraftPerms({});
  };

  const togglePermField = (
    modKey: string,
    field: 'view' | 'create' | 'edit' | 'approve' | 'export' | 'private'
  ) => {
    setRoleDraftPerms((prev) => {
      const current = prev[modKey] || emptyPerm();
      const next = { ...current, [field]: !current[field] };
      if (field !== 'view' && next[field]) {
        next.view = true;
      }
      return { ...prev, [modKey]: next };
    });
  };

  const setScopeField = (modKey: string, scope: Scope) => {
    setRoleDraftPerms((prev) => {
      const current = prev[modKey] || emptyPerm();
      return { ...prev, [modKey]: { ...current, scope, view: true } };
    });
  };

  const handleSaveRole = async () => {
    if (!roleDraftNameEn.trim() || !roleDraftNameAr.trim()) {
      onError(lang === 'ar' ? 'يرجى إدخال اسم الدور بالعربية والإنجليزية.' : 'Role name in English and Arabic is required.');
      return;
    }
    setSaving(true);
    try {
      if (isNewRole) {
        const created = await apiFetch<Role>('/api/roles', {
          method: 'POST',
          body: JSON.stringify({
            nameEn: roleDraftNameEn.trim(),
            nameAr: roleDraftNameAr.trim(),
            description: roleDraftDesc.trim(),
            permissions: roleDraftPerms,
          }),
        });
        setRoles((prev) => [...prev, created]);
        selectRole(created);
        onNotice(lang === 'ar' ? 'تم إنشاء الدور بنجاح.' : 'Role created successfully.');
      } else {
        const updated = await apiFetch<Role>(`/api/roles/${selectedRoleId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            nameEn: roleDraftNameEn.trim(),
            nameAr: roleDraftNameAr.trim(),
            description: roleDraftDesc.trim(),
            permissions: roleDraftPerms,
          }),
        });
        setRoles((prev) => prev.map((r) => (r.id === updated.id ? { ...r, ...updated } : r)));
        await onClaimsMayHaveChanged();
        onNotice(lang === 'ar' ? 'تم حفظ الصلاحيات وتحديث الجلسات.' : 'Role saved and user claims rebuilt.');
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save role.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRole = async (role: Role) => {
    if (role.isSystem) return;
    setSaving(true);
    try {
      await apiFetch(`/api/roles/${role.id}`, { method: 'DELETE' });
      const remaining = roles.filter((r) => r.id !== role.id);
      setRoles(remaining);
      if (remaining.length) selectRole(remaining[0]);
      onNotice(lang === 'ar' ? 'تم حذف الدور.' : 'Role deleted.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not delete role.');
    } finally {
      setSaving(false);
    }
  };

  const handleInviteSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/hr-users/create', {
        method: 'POST',
        body: JSON.stringify({
          email: inviteEmail.trim(),
          displayName: inviteName.trim(),
          empId: inviteEmpId,
          roleIds: inviteRoles,
        }),
      });
      setShowInvite(false);
      setInviteEmail('');
      setInviteName('');
      setInviteEmpId('');
      setInviteRoles(['employee']);
      await loadData();
      onNotice(
        lang === 'ar'
          ? 'تمت إضافة المستخدم بنجاح. سيُطلب منه إنشاء كلمة مرور عند أول تسجيل دخول.'
          : 'User added. They will be asked to create a password on first sign-in.'
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to invite user.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleUserRole = async (u: UserAccount, roleId: string) => {
    const has = u.roleIds.includes(roleId);
    const next = has ? u.roleIds.filter((r) => r !== roleId) : [...u.roleIds, roleId];
    try {
      await apiFetch(`/api/users/${u.uid}/roles`, {
        method: 'POST',
        body: JSON.stringify({ roleIds: next }),
      });
      setUsers((prev) =>
        prev.map((item) => (item.uid === u.uid ? { ...item, roleIds: next, claimsVersion: item.claimsVersion + 1 } : item))
      );
      await onClaimsMayHaveChanged();
      onNotice(lang === 'ar' ? 'تم تحديث أدوار المستخدم.' : 'User roles updated and claims rebuilt.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update roles.');
    }
  };

  const handleSuspendToggle = async (u: UserAccount) => {
    const suspend = u.status === 'ACTIVE';
    try {
      await apiFetch(`/api/users/${u.uid}/suspend`, {
        method: 'POST',
        body: JSON.stringify({ suspend }),
      });
      setUsers((prev) =>
        prev.map((item) => (item.uid === u.uid ? { ...item, status: suspend ? 'SUSPENDED' : 'ACTIVE' } : item))
      );
      onNotice(suspend ? 'User suspended.' : 'User reactivated.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Action failed.');
    }
  };

  const handleResetPassword = async (u: UserAccount) => {
    try {
      await apiFetch(`/api/users/${u.uid}/reset-password`, { method: 'POST' });
      onNotice(lang === 'ar' ? 'تم إنشاء رابط إعادة التعيين.' : 'Password reset link generated.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Reset password failed.');
    }
  };

  const openEditUser = (u: UserAccount) => {
    setEditingUser(u);
    setEditUserName(u.displayName || '');
    setEditUserEmpId(u.empId || '');
    setEditUserRoles([...(u.roleIds || [])]);
  };

  const handleSaveEditUser = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setSaving(true);
    try {
      await apiFetch(`/api/users/${editingUser.uid}/roles`, {
        method: 'POST',
        body: JSON.stringify({
          displayName: editUserName.trim(),
          empId: editUserEmpId,
          roleIds: editUserRoles,
        }),
      });
      setEditingUser(null);
      await loadData();
      await onClaimsMayHaveChanged();
      onNotice(lang === 'ar' ? 'تم تحديث بيانات وأدوار المستخدم.' : 'User updated successfully.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update user.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDeleteUser = async () => {
    if (!confirmDeleteUser) return;
    setSaving(true);
    try {
      await apiFetch(`/api/users/${confirmDeleteUser.uid}`, { method: 'DELETE' });
      setConfirmDeleteUser(null);
      await loadData();
      onNotice(lang === 'ar' ? 'تم حذف المستخدم ومزامنة قاعدة البيانات.' : 'User removed and synced with Firestore.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to remove user.');
    } finally {
      setSaving(false);
    }
  };

  const handleRevoke = async (u: UserAccount) => {
    try {
      await apiFetch(`/api/users/${u.uid}/revoke`, { method: 'POST' });
      onNotice(lang === 'ar' ? 'تم إنهاء جلسات المستخدم.' : 'Active sessions revoked.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Revoke sessions failed.');
    }
  };

  const selectedRole = roles.find((r) => r.id === selectedRoleId);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[#0F172A] tracking-tight">
            {t(lang, 'navUsersRoles')}
          </h1>
          <p className="text-sm text-[#64748B] mt-0.5">
            {lang === 'ar'
              ? 'إدارة حسابات المستخدمين ومصفوفة الصلاحيات'
              : 'Manage 1:1 user accounts and the merged RBAC permission matrix.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center p-1 bg-white border border-[#E2E8F0] rounded-lg">
            <button
              type="button"
              onClick={() => setSubTab('users')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                subTab === 'users' ? 'bg-[#0F766E] text-white' : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              {t(lang, 'usersTab')}
            </button>
            <button
              type="button"
              onClick={() => setSubTab('roles')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                subTab === 'roles' ? 'bg-[#0F766E] text-white' : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              {t(lang, 'rolesTab')}
            </button>
          </div>

          {subTab === 'users' && canCreate && (
            <button
              type="button"
              onClick={() => setShowInvite(true)}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#0F766E] text-white text-sm font-medium rounded-lg hover:bg-[#0D9488] transition-colors whitespace-nowrap"
            >
              <UserPlus className="w-4 h-4" />
              <span>{t(lang, 'inviteUser')}</span>
            </button>
          )}
          {subTab === 'roles' && canCreate && (
            <button
              type="button"
              onClick={startNewRole}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#0F766E] text-white text-sm font-medium rounded-lg hover:bg-[#0D9488] transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>{t(lang, 'newRole')}</span>
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-11 bg-slate-100 rounded-lg animate-pulse" />
          ))}
        </div>
      ) : subTab === 'users' ? (
        <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden">
          {users.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#64748B]">{t(lang, 'noResults')}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-start">
                <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs font-medium text-[#64748B]">
                  <tr>
                    <th className="py-3 px-4 text-start">{lang === 'ar' ? 'المستخدم' : 'User'}</th>
                    <th className="py-3 px-4 text-start">{lang === 'ar' ? 'الموظف المرتبط' : 'Linked Employee'}</th>
                    <th className="py-3 px-4 text-start">{lang === 'ar' ? 'الأدوار' : 'Roles'}</th>
                    <th className="py-3 px-4 text-start">{t(lang, 'status')}</th>
                    <th className="py-3 px-4 text-end">{lang === 'ar' ? 'إجراءات' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {users.map((u) => {
                    const linkedEmp = employees.find((e) => e.id === u.empId || e.userId === u.uid);
                    return (
                      <tr key={u.uid} className="hover:bg-[#F8FAFC] transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-medium text-[#0F172A]">{u.displayName}</div>
                          <div className="text-xs text-[#64748B]">{u.email}</div>
                        </td>
                        <td className="py-3 px-4 text-xs text-[#64748B]">
                          {linkedEmp ? (
                            <span className="font-mono tabular-nums text-[#0F172A]">
                              {linkedEmp.empNo} · {lang === 'ar' ? linkedEmp.nameAr : linkedEmp.nameEn}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-wrap gap-1.5">
                            {roles.map((r) => {
                              const active = u.roleIds.includes(r.id);
                              return (
                                <button
                                  key={r.id}
                                  type="button"
                                  disabled={!canEdit}
                                  onClick={() => handleToggleUserRole(u, r.id)}
                                  className={`px-2 py-1 text-xs rounded-md border transition-colors whitespace-nowrap ${
                                    active
                                      ? 'bg-[#CCFBF1] border-[#0F766E]/30 text-[#115E59] font-medium'
                                      : 'bg-white border-[#E2E8F0] text-[#64748B] hover:border-slate-300'
                                  }`}
                                >
                                  {lang === 'ar' ? r.nameAr : r.nameEn}
                                </button>
                              );
                            })}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="text-xs">
                            {u.mustSetPassword || u.uid.startsWith('pending_') ? (
                              <span className="text-[#D97706] font-medium">
                                {t(lang, 'pendingPassword')}
                              </span>
                            ) : (
                              <>
                                <span
                                  className={
                                    u.status === 'ACTIVE'
                                      ? 'text-[#16A34A] font-medium'
                                      : 'text-[#DC2626] font-medium'
                                  }
                                >
                                  {u.status === 'ACTIVE' ? t(lang, 'statusActive') : t(lang, 'statusSuspended')}
                                </span>
                                <span className="text-[#64748B] ms-2 font-mono tabular-nums">
                                  v{u.claimsVersion || 0}
                                </span>
                              </>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              title={t(lang, 'loginHistory')}
                              onClick={() => setHistoryUser(u)}
                              className="p-2 text-[#64748B] hover:text-[#0F766E] rounded-lg hover:bg-slate-100"
                            >
                              <History className="w-4 h-4" />
                            </button>
                            {canEdit && (
                              <>
                                <button
                                  type="button"
                                  title={lang === 'ar' ? 'تعديل المستخدم والأدوار' : 'Edit user & roles'}
                                  onClick={() => openEditUser(u)}
                                  className="p-2 text-[#64748B] hover:text-[#0F766E] rounded-lg hover:bg-slate-100"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  title={t(lang, 'resetPassword')}
                                  onClick={() => handleResetPassword(u)}
                                  className="p-2 text-[#64748B] hover:text-[#0F766E] rounded-lg hover:bg-slate-100"
                                >
                                  <KeyRound className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  title={t(lang, 'revokeSessions')}
                                  onClick={() => handleRevoke(u)}
                                  className="p-2 text-[#64748B] hover:text-[#D97706] rounded-lg hover:bg-slate-100"
                                >
                                  <LogOut className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  title={u.status === 'ACTIVE' ? t(lang, 'suspendUser') : t(lang, 'reactivateUser')}
                                  onClick={() => handleSuspendToggle(u)}
                                  className="p-2 text-[#64748B] hover:text-[#DC2626] rounded-lg hover:bg-slate-100"
                                >
                                  {u.status === 'ACTIVE' ? (
                                    <Ban className="w-4 h-4" />
                                  ) : (
                                    <CheckCircle2 className="w-4 h-4 text-[#16A34A]" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  title={lang === 'ar' ? 'حذف المستخدم' : 'Remove user'}
                                  onClick={() => setConfirmDeleteUser(u)}
                                  className="p-2 text-[#64748B] hover:text-[#DC2626] rounded-lg hover:bg-red-50"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Roles List */}
          <div className="lg:col-span-3 bg-white border border-[#E2E8F0] rounded-2xl p-3 space-y-1">
            {roles.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => selectRole(r)}
                className={`w-full text-start px-3 py-2.5 rounded-lg transition-colors flex items-center justify-between gap-2 ${
                  selectedRoleId === r.id && !isNewRole
                    ? 'bg-[#CCFBF1] text-[#115E59] font-medium'
                    : 'text-[#0F172A] hover:bg-[#F8FAFC]'
                }`}
              >
                <span className="truncate text-sm">{lang === 'ar' ? r.nameAr : r.nameEn}</span>
                <Shield className="w-3.5 h-3.5 shrink-0 opacity-60" />
              </button>
            ))}
          </div>

          {/* Permission Matrix Editor */}
          <div className="lg:col-span-9 bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden">
            <div className="p-5 border-b border-[#E2E8F0] space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#64748B]">{t(lang, 'nameEn')}</label>
                  <input
                    type="text"
                    value={roleDraftNameEn}
                    onChange={(e) => setRoleDraftNameEn(e.target.value)}
                    disabled={!canEdit}
                    className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#64748B]">{t(lang, 'nameAr')}</label>
                  <input
                    type="text"
                    dir="rtl"
                    value={roleDraftNameAr}
                    onChange={(e) => setRoleDraftNameAr(e.target.value)}
                    disabled={!canEdit}
                    className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg"
                  />
                </div>
              </div>

              {canEdit && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-[#64748B]">
                    {selectedRole?.isSystem && !isNewRole
                      ? lang === 'ar'
                        ? 'دور نظام أساسي (لا يمكن حذفه)'
                        : 'System role (cannot be deleted)'
                      : ''}
                  </span>
                  <div className="flex items-center gap-2">
                    {!isNewRole && selectedRole && !selectedRole.isSystem && (
                      <button
                        type="button"
                        onClick={() => handleDeleteRole(selectedRole)}
                        disabled={saving}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#DC2626] border border-red-200 rounded-lg hover:bg-red-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        {t(lang, 'delete')}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleSaveRole}
                      disabled={saving}
                      className="inline-flex items-center gap-2 px-4 py-2 bg-[#0F766E] text-white text-xs font-medium rounded-lg hover:bg-[#0D9488] disabled:opacity-60"
                    >
                      <Save className="w-3.5 h-3.5" />
                      {saving ? t(lang, 'saving') : t(lang, 'save')}
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
                  <tr>
                    <th className="py-2.5 px-4 text-start font-medium">{lang === 'ar' ? 'الوحدة' : 'Module'}</th>
                    <th className="py-2.5 px-2 text-center font-medium">View</th>
                    <th className="py-2.5 px-2 text-center font-medium">Create</th>
                    <th className="py-2.5 px-2 text-center font-medium">Edit</th>
                    <th className="py-2.5 px-2 text-center font-medium">Approve</th>
                    <th className="py-2.5 px-2 text-center font-medium">Export</th>
                    <th className="py-2.5 px-2 text-center font-medium">Private</th>
                    <th className="py-2.5 px-3 text-start font-medium">{t(lang, 'scope')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {PERMISSION_MODULES.map((mod) => {
                    const p = roleDraftPerms[mod.key] || emptyPerm();
                    return (
                      <tr key={mod.key} className="hover:bg-[#F8FAFC]">
                        <td className="py-2.5 px-4 font-medium text-[#0F172A] whitespace-nowrap">
                          {lang === 'ar' ? mod.nameAr : mod.nameEn}
                        </td>
                        {(['view', 'create', 'edit', 'approve', 'export'] as const).map((field) => (
                          <td key={field} className="py-2.5 px-2 text-center">
                            <input
                              type="checkbox"
                              checked={Boolean(p[field])}
                              disabled={!canEdit}
                              aria-label={`${mod.key} ${field}`}
                              onChange={() => togglePermField(mod.key, field)}
                              className="w-4 h-4 accent-[#0F766E] rounded cursor-pointer"
                            />
                          </td>
                        ))}
                        <td className="py-2.5 px-2 text-center">
                          {mod.key === 'employees' ? (
                            <input
                              type="checkbox"
                              checked={Boolean(p.private)}
                              disabled={!canEdit}
                              aria-label="employees private"
                              onChange={() => togglePermField(mod.key, 'private')}
                              className="w-4 h-4 accent-[#0F766E] rounded cursor-pointer"
                            />
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <select
                            value={p.scope || 'own'}
                            disabled={!canEdit}
                            onChange={(e) => setScopeField(mod.key, e.target.value as Scope)}
                            className="px-2 py-1 text-xs border border-[#E2E8F0] rounded bg-white"
                          >
                            <option value="own">own</option>
                            <option value="team">team</option>
                            <option value="dept">dept</option>
                            <option value="all">all</option>
                          </select>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Invite User Modal */}
      {showInvite && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl w-full max-w-md p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-[#0F172A]">{t(lang, 'inviteUser')}</h2>
              <button onClick={() => setShowInvite(false)} className="p-1 text-[#64748B] hover:text-[#0F172A]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleInviteSubmit} className="space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#0F172A]">{t(lang, 'email')}</label>
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#0F172A]">{t(lang, 'nameEn')}</label>
                <input
                  type="text"
                  required
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#0F172A]">
                  {lang === 'ar' ? 'ربط بموظف (اختياري)' : 'Link Employee (optional)'}
                </label>
                <select
                  value={inviteEmpId}
                  onChange={(e) => setInviteEmpId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white"
                >
                  <option value="">—</option>
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.empNo} — {lang === 'ar' ? e.nameAr : e.nameEn}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#0F172A]">
                  {lang === 'ar' ? 'الأدوار' : 'Roles'}
                </label>
                <div className="flex flex-wrap gap-2">
                  {roles.map((r) => {
                    const checked = inviteRoles.includes(r.id);
                    return (
                      <label
                        key={r.id}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-lg border cursor-pointer ${
                          checked ? 'bg-[#CCFBF1] border-[#0F766E]/40 text-[#115E59]' : 'border-[#E2E8F0]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setInviteRoles((prev) =>
                              checked ? prev.filter((id) => id !== r.id) : [...prev, r.id]
                            )
                          }
                          className="accent-[#0F766E]"
                        />
                        {lang === 'ar' ? r.nameAr : r.nameEn}
                      </label>
                    );
                  })}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowInvite(false)}
                  className="px-4 py-2 text-sm border border-[#E2E8F0] rounded-lg"
                >
                  {t(lang, 'cancel')}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-medium bg-[#0F766E] text-white rounded-lg hover:bg-[#0D9488] disabled:opacity-60"
                >
                  {saving ? t(lang, 'saving') : t(lang, 'inviteUser')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Login History Modal */}
      {historyUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-[#0F172A]">
                {t(lang, 'loginHistory')} — {historyUser.displayName}
              </h2>
              <button onClick={() => setHistoryUser(null)} className="p-1 text-[#64748B] hover:text-[#0F172A]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-[#E2E8F0]">
              {(historyUser.loginHistory || []).length === 0 ? (
                <p className="text-sm text-[#64748B] py-4">{t(lang, 'noResults')}</p>
              ) : (
                (historyUser.loginHistory || []).map((entry, idx) => (
                  <div key={idx} className="py-2.5 text-xs space-y-0.5">
                    <div className="font-mono tabular-nums text-[#0F172A]">
                      {new Date(entry.timestamp).toLocaleString()}
                    </div>
                    <div className="text-[#64748B] truncate">
                      {entry.provider || 'firebase'} · {entry.ip || '—'} · {entry.userAgent || ''}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
      {/* Edit User Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl w-full max-w-md p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-[#0F172A]">
                {lang === 'ar' ? 'تعديل المستخدم والأدوار' : 'Edit User & Roles'}
              </h2>
              <button onClick={() => setEditingUser(null)} className="p-1 text-[#64748B] hover:text-[#0F172A]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEditUser} className="space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#64748B]">{t(lang, 'email')}</label>
                <input
                  type="email"
                  value={editingUser.email}
                  readOnly
                  className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-[#F8FAFC] text-[#64748B]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#0F172A]">{t(lang, 'nameEn')}</label>
                <input
                  type="text"
                  required
                  value={editUserName}
                  onChange={(e) => setEditUserName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#0F172A]">
                  {lang === 'ar' ? 'ربط بموظف (اختياري)' : 'Linked Employee'}
                </label>
                <select
                  value={editUserEmpId}
                  onChange={(e) => setEditUserEmpId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white"
                >
                  <option value="">—</option>
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.empNo} — {lang === 'ar' ? e.nameAr : e.nameEn}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#0F172A]">
                  {lang === 'ar' ? 'الأدوار' : 'Roles'}
                </label>
                <div className="flex flex-wrap gap-2">
                  {roles.map((r) => {
                    const checked = editUserRoles.includes(r.id);
                    return (
                      <label
                        key={r.id}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-lg border cursor-pointer ${
                          checked ? 'bg-[#CCFBF1] border-[#0F766E]/40 text-[#115E59]' : 'border-[#E2E8F0]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setEditUserRoles((prev) =>
                              checked ? prev.filter((id) => id !== r.id) : [...prev, r.id]
                            )
                          }
                          className="accent-[#0F766E]"
                        />
                        {lang === 'ar' ? r.nameAr : r.nameEn}
                      </label>
                    );
                  })}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2 text-sm border border-[#E2E8F0] rounded-lg"
                >
                  {t(lang, 'cancel')}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-sm font-medium bg-[#0F766E] text-white rounded-lg hover:bg-[#0D9488] disabled:opacity-60"
                >
                  {saving ? t(lang, 'saving') : t(lang, 'save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Remove User Modal */}
      {confirmDeleteUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl w-full max-w-sm p-6 space-y-4">
            <h2 className="text-base font-semibold text-[#0F172A]">
              {lang === 'ar' ? 'تأكيد حذف المستخدم' : 'Remove user?'}
            </h2>
            <p className="text-sm text-[#64748B]">
              {lang === 'ar'
                ? `هل أنت متأكد من حذف الحساب ${confirmDeleteUser.email}؟ لن يتم حذف سجل الموظف.`
                : `Are you sure you want to remove ${confirmDeleteUser.email}? Their linked employee record will be kept.`}
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmDeleteUser(null)}
                className="px-4 py-2 text-sm border border-[#E2E8F0] rounded-lg"
              >
                {t(lang, 'cancel')}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleConfirmDeleteUser}
                className="px-4 py-2 text-sm font-medium bg-[#DC2626] text-white rounded-lg hover:bg-red-700 disabled:opacity-60"
              >
                {saving ? t(lang, 'saving') : lang === 'ar' ? 'حذف' : 'Remove'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
