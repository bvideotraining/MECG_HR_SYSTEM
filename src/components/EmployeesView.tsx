import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import * as XLSX from 'xlsx';
import {
  Plus,
  Search,
  Download,
  Upload,
  X,
  FileText,
  Trash2,
  ShieldAlert,
  ChevronLeft,
  ChevronRight,
  Save,
} from 'lucide-react';
import type {
  Department,
  Employee,
  EmployeeDoc,
  EmployeePrivate,
  EmployeeStatus,
  JobLevel,
  JobTitle,
  JobType,
} from '../types.ts';
import { t, type Lang } from '../i18n.ts';
import { apiFetch } from '../lib/api.ts';

interface EmployeesViewProps {
  lang: Lang;
  canCreate: boolean;
  canEdit: boolean;
  canExport: boolean;
  canPrivate: boolean;
  initialSearch?: string;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

const PAGE_SIZE = 10;

export function EmployeesView({
  lang,
  canCreate,
  canEdit,
  canExport,
  canPrivate,
  initialSearch = '',
  onError,
  onNotice,
}: EmployeesViewProps) {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [jobTitles, setJobTitles] = useState<JobTitle[]>([]);
  const [jobLevels, setJobLevels] = useState<JobLevel[]>([]);
  const [jobTypes, setJobTypes] = useState<JobType[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters & Pagination
  const [search, setSearch] = useState(initialSearch);
  const [deptFilter, setDeptFilter] = useState('');
  const [titleFilter, setTitleFilter] = useState('');
  const [levelFilter, setLevelFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);

  // Drawer / Modal state
  const [editing, setEditing] = useState<Employee | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [activeTab, setActiveTab] = useState<'personal' | 'job' | 'contacts' | 'documents' | 'access'>('personal');
  const [form, setForm] = useState<Partial<Employee>>({ status: 'ACTIVE', gender: '' });
  const [priv, setPriv] = useState<Partial<EmployeePrivate>>({});
  const [docs, setDocs] = useState<EmployeeDoc[]>([]);
  const [newDocTitle, setNewDocTitle] = useState('');
  const [newDocCategory, setNewDocCategory] = useState('Contract');
  const [newDocUrl, setNewDocUrl] = useState('');
  const [saving, setSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setSearch(initialSearch);
  }, [initialSearch]);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [eRes, oRes] = await Promise.all([
        apiFetch<{ employees: Employee[] }>('/api/employees'),
        apiFetch<{
          departments: Department[];
          jobTitles: JobTitle[];
          jobLevels: JobLevel[];
          jobTypes: JobType[];
        }>('/api/org'),
      ]);
      setEmployees(eRes.employees || []);
      setDepartments(oRes.departments || []);
      setJobTitles(oRes.jobTitles || []);
      setJobLevels(oRes.jobLevels || []);
      setJobTypes(oRes.jobTypes || []);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load employees.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((e) => {
      if (deptFilter && e.deptId !== deptFilter) return false;
      if (titleFilter && e.titleId !== titleFilter) return false;
      if (levelFilter && e.levelId !== levelFilter) return false;
      if (typeFilter && e.typeId !== typeFilter) return false;
      if (statusFilter && e.status !== statusFilter) return false;
      if (!q) return true;
      return (
        e.empNo?.toLowerCase().includes(q) ||
        e.nameEn?.toLowerCase().includes(q) ||
        e.nameAr?.toLowerCase().includes(q) ||
        e.workEmail?.toLowerCase().includes(q)
      );
    });
  }, [employees, search, deptFilter, titleFilter, levelFilter, typeFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [search, deptFilter, titleFilter, levelFilter, typeFilter, statusFilter]);

  const deptMap = useMemo(() => Object.fromEntries(departments.map((d) => [d.id, d])), [departments]);
  const titleMap = useMemo(() => Object.fromEntries(jobTitles.map((d) => [d.id, d])), [jobTitles]);
  const levelMap = useMemo(() => Object.fromEntries(jobLevels.map((d) => [d.id, d])), [jobLevels]);
  const typeMap = useMemo(() => Object.fromEntries(jobTypes.map((d) => [d.id, d])), [jobTypes]);

  const openNew = () => {
    setIsNew(true);
    setEditing({} as Employee);
    setForm({ status: 'ACTIVE', gender: '', hireDate: new Date().toISOString().slice(0, 10) });
    setPriv({});
    setDocs([]);
    setActiveTab('personal');
  };

  const openEdit = async (emp: Employee) => {
    setIsNew(false);
    setEditing(emp);
    setForm({ ...emp });
    setActiveTab('personal');
    setPriv({ empId: emp.id });
    setDocs([]);

    try {
      const docRes = await apiFetch<{ docs: EmployeeDoc[] }>(`/api/employees/${emp.id}/docs`);
      setDocs(docRes.docs || []);
    } catch {
      // Non-fatal
    }

    if (canPrivate) {
      try {
        const privRes = await apiFetch<{ data: EmployeePrivate }>(`/api/employees/${emp.id}/private`);
        setPriv(privRes.data || { empId: emp.id });
      } catch {
        // Non-fatal
      }
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.nameEn?.trim() || !form.nameAr?.trim() || !form.workEmail?.trim()) {
      onError(lang === 'ar' ? 'يرجى تعبئة الاسم والبريد الوظيفي.' : 'English name, Arabic name, and work email are required.');
      return;
    }

    setSaving(true);
    try {
      if (isNew) {
        const created = await apiFetch<Employee>('/api/employees', {
          method: 'POST',
          body: JSON.stringify(form),
        });
        if (canPrivate && (priv.nationalId || priv.bankAccount || priv.iban || priv.address)) {
          await apiFetch(`/api/employees/${created.id}/private`, {
            method: 'PUT',
            body: JSON.stringify(priv),
          });
        }
        setEmployees((prev) => [...prev, created]);
        onNotice(lang === 'ar' ? `تم إضافة الموظف ${created.empNo}` : `Employee ${created.empNo} created.`);
        setEditing(null);
      } else if (editing) {
        const updated = await apiFetch<Employee>(`/api/employees/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(form),
        });
        if (canPrivate) {
          await apiFetch(`/api/employees/${editing.id}/private`, {
            method: 'PUT',
            body: JSON.stringify(priv),
          });
        }
        setEmployees((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
        onNotice(lang === 'ar' ? 'تم تحديث بيانات الموظف.' : 'Employee updated successfully.');
        setEditing(null);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save employee.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddDoc = async () => {
    if (!editing || isNew || !newDocTitle.trim() || !newDocUrl.trim()) return;
    try {
      const created = await apiFetch<EmployeeDoc>(`/api/employees/${editing.id}/docs`, {
        method: 'POST',
        body: JSON.stringify({
          title: newDocTitle.trim(),
          category: newDocCategory,
          fileUrl: newDocUrl.trim(),
        }),
      });
      setDocs((prev) => [...prev, created]);
      setNewDocTitle('');
      setNewDocUrl('');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to attach document.');
    }
  };

  const handleDeleteDoc = async (docId: string) => {
    if (!editing) return;
    try {
      await apiFetch(`/api/employees/${editing.id}/docs/${docId}`, { method: 'DELETE' });
      setDocs((prev) => prev.filter((d) => d.id !== docId));
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to remove document.');
    }
  };

  const handleExportXlsx = () => {
    const rows = filtered.map((e) => ({
      empNo: e.empNo,
      nameEn: e.nameEn,
      nameAr: e.nameAr,
      workEmail: e.workEmail,
      phone: e.phone || '',
      department: e.deptId ? deptMap[e.deptId]?.nameEn || '' : '',
      jobTitle: e.titleId ? titleMap[e.titleId]?.nameEn || '' : '',
      jobLevel: e.levelId ? levelMap[e.levelId]?.gradeName || '' : '',
      jobType: e.typeId ? typeMap[e.typeId]?.code || '' : '',
      status: e.status,
      hireDate: e.hireDate || '',
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Employees');
    XLSX.writeFile(wb, `hr-main-employees-${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const handleImportXlsx = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf);
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rawRows = XLSX.utils.sheet_to_json<Record<string, string>>(sheet);
      const mapped = rawRows
        .filter((r) => r.nameEn && r.workEmail)
        .map((r) => ({
          nameEn: String(r.nameEn),
          nameAr: String(r.nameAr || r.nameEn),
          workEmail: String(r.workEmail),
          phone: r.phone ? String(r.phone) : '',
          hireDate: r.hireDate ? String(r.hireDate) : '',
          status: (['ACTIVE', 'ON_LEAVE', 'TERMINATED', 'DRAFT'].includes(String(r.status))
            ? r.status
            : 'ACTIVE') as EmployeeStatus,
        }));
      if (mapped.length === 0) {
        onError('No valid rows found (requires nameEn and workEmail columns).');
        return;
      }
      const res = await apiFetch<{ count: number }>('/api/employees/import', {
        method: 'POST',
        body: JSON.stringify({ rows: mapped }),
      });
      await loadAll();
      onNotice(`Imported ${res.count} employees.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'XLSX import failed.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const renderStatus = (status: EmployeeStatus) => {
    const map: Record<EmployeeStatus, { label: string; color: string }> = {
      ACTIVE: { label: t(lang, 'statusActive'), color: 'text-[#16A34A]' },
      ON_LEAVE: { label: t(lang, 'statusOnLeave'), color: 'text-[#D97706]' },
      TERMINATED: { label: t(lang, 'statusTerminated'), color: 'text-[#DC2626]' },
      DRAFT: { label: t(lang, 'statusDraft'), color: 'text-[#64748B]' },
    };
    const item = map[status] || map.ACTIVE;
    return <span className={`text-xs font-medium ${item.color}`}>{item.label}</span>;
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[#0F172A] tracking-tight">
            {t(lang, 'navEmployees')}
          </h1>
          <p className="text-sm text-[#64748B] mt-0.5 tabular-nums">
            {filtered.length} {lang === 'ar' ? 'موظف' : 'records'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canCreate && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleImportXlsx}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-[#E2E8F0] rounded-lg hover:bg-[#F8FAFC] whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                {t(lang, 'importXlsx')}
              </button>
            </>
          )}
          {canExport && (
            <button
              type="button"
              onClick={handleExportXlsx}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-[#E2E8F0] rounded-lg hover:bg-[#F8FAFC] whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              {t(lang, 'exportXlsx')}
            </button>
          )}
          {canCreate && (
            <button
              type="button"
              onClick={openNew}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg hover:bg-[#0D9488] transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              {t(lang, 'newEmployee')}
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="relative sm:col-span-2 lg:col-span-1">
          <Search className="w-4 h-4 text-[#64748B] absolute start-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={lang === 'ar' ? 'بحث...' : 'Search...'}
            className="w-full ps-9 pe-3 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white"
          />
        </div>
        <select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)} className="px-2.5 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white">
          <option value="">{t(lang, 'allDepartments')}</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>{lang === 'ar' ? d.nameAr : d.nameEn}</option>
          ))}
        </select>
        <select value={titleFilter} onChange={(e) => setTitleFilter(e.target.value)} className="px-2.5 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white">
          <option value="">{t(lang, 'allTitles')}</option>
          {jobTitles.map((d) => (
            <option key={d.id} value={d.id}>{lang === 'ar' ? d.nameAr : d.nameEn}</option>
          ))}
        </select>
        <select value={levelFilter} onChange={(e) => setLevelFilter(e.target.value)} className="px-2.5 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white">
          <option value="">{t(lang, 'allLevels')}</option>
          {jobLevels.map((d) => (
            <option key={d.id} value={d.id}>{d.gradeName} · {lang === 'ar' ? d.nameAr : d.nameEn}</option>
          ))}
        </select>
        <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="px-2.5 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white">
          <option value="">{t(lang, 'allTypes')}</option>
          {jobTypes.map((d) => (
            <option key={d.id} value={d.id}>{lang === 'ar' ? d.nameAr : d.nameEn}</option>
          ))}
        </select>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-2.5 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white">
          <option value="">{t(lang, 'allStatuses')}</option>
          <option value="ACTIVE">{t(lang, 'statusActive')}</option>
          <option value="ON_LEAVE">{t(lang, 'statusOnLeave')}</option>
          <option value="TERMINATED">{t(lang, 'statusTerminated')}</option>
          <option value="DRAFT">{t(lang, 'statusDraft')}</option>
        </select>
      </div>

      {/* Directory Content */}
      {loading ? (
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 space-y-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-11 bg-slate-100 rounded-lg animate-pulse" />
          ))}
        </div>
      ) : paginated.length === 0 ? (
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-10 text-center space-y-3">
          <p className="text-sm text-[#64748B]">{t(lang, 'noResults')}</p>
          {canCreate && (
            <button
              type="button"
              onClick={openNew}
              className="px-4 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg"
            >
              {t(lang, 'newEmployee')}
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Desktop/Tablet Table */}
          <div className="hidden md:block bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-start">
                <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs font-medium text-[#64748B]">
                  <tr>
                    <th className="py-3 px-4 text-start">{t(lang, 'empNo')}</th>
                    <th className="py-3 px-4 text-start">{lang === 'ar' ? 'الموظف' : 'Employee'}</th>
                    <th className="py-3 px-4 text-start">{t(lang, 'department')}</th>
                    <th className="py-3 px-4 text-start">{t(lang, 'jobTitle')}</th>
                    <th className="py-3 px-4 text-start">{t(lang, 'jobLevel')}</th>
                    <th className="py-3 px-4 text-start">{t(lang, 'status')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {paginated.map((emp) => (
                    <tr
                      key={emp.id}
                      onClick={() => openEdit(emp)}
                      className="hover:bg-[#F8FAFC] transition-colors cursor-pointer"
                    >
                      <td className="py-3 px-4 font-mono text-xs tabular-nums text-[#0F766E] font-medium whitespace-nowrap">
                        {emp.empNo}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#0F172A]">
                          {lang === 'ar' ? emp.nameAr : emp.nameEn}
                        </div>
                        <div className="text-xs text-[#64748B]">{emp.workEmail}</div>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#0F172A]">
                        {emp.deptId ? (lang === 'ar' ? deptMap[emp.deptId]?.nameAr : deptMap[emp.deptId]?.nameEn) || '—' : '—'}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#0F172A]">
                        {emp.titleId ? (lang === 'ar' ? titleMap[emp.titleId]?.nameAr : titleMap[emp.titleId]?.nameEn) || '—' : '—'}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#64748B] font-mono tabular-nums">
                        {emp.levelId ? levelMap[emp.levelId]?.gradeName || '—' : '—'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">{renderStatus(emp.status)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Phone Card List */}
          <div className="md:hidden space-y-3">
            {paginated.map((emp) => (
              <button
                key={emp.id}
                type="button"
                onClick={() => openEdit(emp)}
                className="w-full text-start bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-2 hover:border-[#0F766E]/40"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs tabular-nums font-medium text-[#0F766E]">
                    {emp.empNo}
                  </span>
                  {renderStatus(emp.status)}
                </div>
                <div className="font-semibold text-sm text-[#0F172A]">
                  {lang === 'ar' ? emp.nameAr : emp.nameEn}
                </div>
                <div className="text-xs text-[#64748B] truncate">{emp.workEmail}</div>
                <div className="text-xs text-[#64748B] flex flex-wrap gap-1.5 pt-1">
                  <span>{emp.deptId ? (lang === 'ar' ? deptMap[emp.deptId]?.nameAr : deptMap[emp.deptId]?.nameEn) || '—' : '—'}</span>
                  <span aria-hidden="true">·</span>
                  <span>{emp.titleId ? (lang === 'ar' ? titleMap[emp.titleId]?.nameAr : titleMap[emp.titleId]?.nameEn) || '—' : '—'}</span>
                </div>
              </button>
            ))}
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between text-xs text-[#64748B]">
            <span className="tabular-nums">
              {t(lang, 'pageOf')} {page} / {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-[#E2E8F0] rounded-lg disabled:opacity-50"
              >
                <ChevronLeft className="w-3.5 h-3.5 rtl:rotate-180" />
                {t(lang, 'previous')}
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-[#E2E8F0] rounded-lg disabled:opacity-50"
              >
                {t(lang, 'next')}
                <ChevronRight className="w-3.5 h-3.5 rtl:rotate-180" />
              </button>
            </div>
          </div>
        </>
      )}

      {/* Employee 5-Tab Form Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-2 sm:p-4">
          <form
            onSubmit={handleSave}
            className="bg-white border border-[#E2E8F0] rounded-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#0F172A]">
                  {isNew ? t(lang, 'newEmployee') : `${t(lang, 'editEmployee')} · ${editing.empNo}`}
                </h2>
              </div>
              <button type="button" onClick={() => setEditing(null)} className="p-1 text-[#64748B] hover:text-[#0F172A]">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Tabs */}
            <div className="px-5 pt-2 border-b border-[#E2E8F0] flex flex-wrap items-center gap-x-4 gap-y-1">
              {(['personal', 'job', 'contacts', 'documents', 'access'] as const).map((tab) => {
                const labelKey = {
                  personal: 'tabPersonal',
                  job: 'tabJob',
                  contacts: 'tabContacts',
                  documents: 'tabDocuments',
                  access: 'tabAccess',
                }[tab] as Parameters<typeof t>[1];
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setActiveTab(tab)}
                    className={`py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                      activeTab === tab
                        ? 'border-[#0F766E] text-[#0F766E]'
                        : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
                    }`}
                  >
                    {t(lang, labelKey)}
                  </button>
                );
              })}
            </div>

            {/* Tab Body */}
            <div className="p-5 overflow-y-auto flex-1 space-y-4">
              {activeTab === 'personal' && (
                <div className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-[#0F172A]">{t(lang, 'nameEn')} *</label>
                      <input type="text" required value={form.nameEn || ''} onChange={(e) => setForm({ ...form, nameEn: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg" />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-[#0F172A]">{t(lang, 'nameAr')} *</label>
                      <input type="text" required dir="rtl" value={form.nameAr || ''} onChange={(e) => setForm({ ...form, nameAr: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg" />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-[#0F172A]">{t(lang, 'gender')}</label>
                      <select value={form.gender || ''} onChange={(e) => setForm({ ...form, gender: e.target.value as Employee['gender'] })} className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white">
                        <option value="">—</option>
                        <option value="MALE">{lang === 'ar' ? 'ذكر' : 'Male'}</option>
                        <option value="FEMALE">{lang === 'ar' ? 'أنثى' : 'Female'}</option>
                        <option value="OTHER">{lang === 'ar' ? 'أخرى' : 'Other'}</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-[#0F172A]">{t(lang, 'birthDate')}</label>
                      <input type="date" value={form.birthDate || ''} onChange={(e) => setForm({ ...form, birthDate: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg" />
                    </div>
                  </div>

                  {/* Sensitive Data (employeesPrivate) */}
                  <div className="pt-4 border-t border-[#E2E8F0] space-y-3">
                    <h3 className="text-xs font-semibold text-[#0F172A] flex items-center gap-2">
                      <ShieldAlert className="w-4 h-4 text-[#0F766E]" />
                      {t(lang, 'privateSectionTitle')}
                    </h3>
                    {canPrivate ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1">
                          <label className="text-xs font-medium text-[#64748B]">{t(lang, 'nationalId')}</label>
                          <input type="text" value={priv.nationalId || ''} onChange={(e) => setPriv({ ...priv, nationalId: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg font-mono" />
                        </div>
                        <div className="space-y-1">
                          <label className="text-xs font-medium text-[#64748B]">{t(lang, 'passportNo')}</label>
                          <input type="text" value={priv.passportNo || ''} onChange={(e) => setPriv({ ...priv, passportNo: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg font-mono" />
                        </div>
                        <div className="space-y-1">
                          <label className="text-xs font-medium text-[#64748B]">{t(lang, 'bankName')}</label>
                          <input type="text" value={priv.bankName || ''} onChange={(e) => setPriv({ ...priv, bankName: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg" />
                        </div>
                        <div className="space-y-1">
                          <label className="text-xs font-medium text-[#64748B]">{t(lang, 'iban')}</label>
                          <input type="text" value={priv.iban || ''} onChange={(e) => setPriv({ ...priv, iban: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg font-mono" />
                        </div>
                        <div className="space-y-1 sm:col-span-2">
                          <label className="text-xs font-medium text-[#64748B]">{t(lang, 'address')}</label>
                          <input type="text" value={priv.address || ''} onChange={(e) => setPriv({ ...priv, address: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg" />
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-[#64748B] bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg p-3">
                        {t(lang, 'privateDenied')}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {activeTab === 'job' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#0F172A]">{t(lang, 'department')}</label>
                    <select value={form.deptId || ''} onChange={(e) => setForm({ ...form, deptId: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white">
                      <option value="">—</option>
                      {departments.map((d) => <option key={d.id} value={d.id}>{lang === 'ar' ? d.nameAr : d.nameEn}</option>)}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#0F172A]">{t(lang, 'jobTitle')}</label>
                    <select value={form.titleId || ''} onChange={(e) => setForm({ ...form, titleId: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white">
                      <option value="">—</option>
                      {jobTitles.map((d) => <option key={d.id} value={d.id}>{lang === 'ar' ? d.nameAr : d.nameEn}</option>)}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#0F172A]">{t(lang, 'jobLevel')}</label>
                    <select value={form.levelId || ''} onChange={(e) => setForm({ ...form, levelId: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white">
                      <option value="">—</option>
                      {jobLevels.map((d) => <option key={d.id} value={d.id}>{d.gradeName} — {lang === 'ar' ? d.nameAr : d.nameEn}</option>)}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#0F172A]">{t(lang, 'jobType')}</label>
                    <select value={form.typeId || ''} onChange={(e) => setForm({ ...form, typeId: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white">
                      <option value="">—</option>
                      {jobTypes.map((d) => <option key={d.id} value={d.id}>{lang === 'ar' ? d.nameAr : d.nameEn}</option>)}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#0F172A]">{t(lang, 'manager')}</label>
                    <select value={form.managerId || ''} onChange={(e) => setForm({ ...form, managerId: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white">
                      <option value="">—</option>
                      {employees
                        .filter((e) => isNew || e.id !== editing.id)
                        .map((e) => (
                          <option key={e.id} value={e.id}>
                            {e.empNo} — {lang === 'ar' ? e.nameAr : e.nameEn}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#0F172A]">{t(lang, 'status')}</label>
                    <select value={form.status || 'ACTIVE'} onChange={(e) => setForm({ ...form, status: e.target.value as EmployeeStatus })} className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white">
                      <option value="ACTIVE">{t(lang, 'statusActive')}</option>
                      <option value="ON_LEAVE">{t(lang, 'statusOnLeave')}</option>
                      <option value="TERMINATED">{t(lang, 'statusTerminated')}</option>
                      <option value="DRAFT">{t(lang, 'statusDraft')}</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#0F172A]">{t(lang, 'hireDate')}</label>
                    <input type="date" value={form.hireDate || ''} onChange={(e) => setForm({ ...form, hireDate: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#0F172A]">{t(lang, 'probationEnd')}</label>
                    <input type="date" value={form.probationEnd || ''} onChange={(e) => setForm({ ...form, probationEnd: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg" />
                  </div>
                  {form.status === 'TERMINATED' && (
                    <>
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-[#DC2626]">{t(lang, 'terminationDate')}</label>
                        <input type="date" value={form.terminationDate || ''} onChange={(e) => setForm({ ...form, terminationDate: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg" />
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-[#DC2626]">{t(lang, 'terminationReason')}</label>
                        <input type="text" value={form.terminationReason || ''} onChange={(e) => setForm({ ...form, terminationReason: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg" />
                      </div>
                    </>
                  )}
                </div>
              )}

              {activeTab === 'contacts' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#0F172A]">{t(lang, 'workEmail')} *</label>
                    <input type="email" required value={form.workEmail || ''} onChange={(e) => setForm({ ...form, workEmail: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-[#0F172A]">{t(lang, 'phone')}</label>
                    <input type="text" value={form.phone || ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg font-mono" />
                  </div>
                  {canPrivate && (
                    <>
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-[#64748B]">{t(lang, 'emergencyContactName')}</label>
                        <input type="text" value={priv.emergencyContactName || ''} onChange={(e) => setPriv({ ...priv, emergencyContactName: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg" />
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-[#64748B]">{t(lang, 'emergencyContactPhone')}</label>
                        <input type="text" value={priv.emergencyContactPhone || ''} onChange={(e) => setPriv({ ...priv, emergencyContactPhone: e.target.value })} className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg font-mono" />
                      </div>
                    </>
                  )}
                </div>
              )}

              {activeTab === 'documents' && (
                <div className="space-y-4">
                  {isNew ? (
                    <p className="text-xs text-[#64748B]">
                      {lang === 'ar' ? 'احفظ سجل الموظف أولاً لإرفاق الوثائق.' : 'Save the employee record first to attach documents.'}
                    </p>
                  ) : (
                    <>
                      {canEdit && (
                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-3">
                          <input type="text" placeholder={lang === 'ar' ? 'عنوان الوثيقة' : 'Document title'} value={newDocTitle} onChange={(e) => setNewDocTitle(e.target.value)} className="px-2.5 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white" />
                          <select value={newDocCategory} onChange={(e) => setNewDocCategory(e.target.value)} className="px-2.5 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white">
                            <option value="Contract">Contract</option>
                            <option value="ID">ID Copy</option>
                            <option value="Certificate">Certificate</option>
                            <option value="Other">Other</option>
                          </select>
                          <input type="url" placeholder="https://..." value={newDocUrl} onChange={(e) => setNewDocUrl(e.target.value)} className="px-2.5 py-2 text-xs border border-[#E2E8F0] rounded-lg bg-white" />
                          <button type="button" onClick={handleAddDoc} className="px-3 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg">
                            {t(lang, 'add')}
                          </button>
                        </div>
                      )}
                      {docs.length === 0 ? (
                        <p className="text-xs text-[#64748B]">{t(lang, 'noResults')}</p>
                      ) : (
                        <div className="divide-y divide-[#E2E8F0] border border-[#E2E8F0] rounded-xl">
                          {docs.map((d) => (
                            <div key={d.id} className="p-3 flex items-center justify-between gap-2 text-xs">
                              <div className="flex items-center gap-2 min-w-0">
                                <FileText className="w-4 h-4 text-[#0F766E] shrink-0" />
                                <a href={d.fileUrl} target="_blank" rel="noreferrer" className="font-medium text-[#0F172A] hover:text-[#0F766E] truncate">
                                  {d.title}
                                </a>
                                <span className="text-[#64748B]">· {d.category}</span>
                              </div>
                              {canEdit && (
                                <button type="button" onClick={() => handleDeleteDoc(d.id)} className="p-1 text-[#DC2626] hover:bg-red-50 rounded">
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {activeTab === 'access' && (
                <div className="space-y-3 text-sm text-[#64748B]">
                  <p>
                    {lang === 'ar'
                      ? 'يتم ربط الحسابات وإدارة الأدوار ومصفوفة الصلاحيات من صفحة المستخدمين والصلاحيات.'
                      : 'Linked user accounts, role assignments, and session revocation are managed centrally in Users & Roles.'}
                  </p>
                  {!isNew && editing.userId && (
                    <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg text-xs font-mono text-[#0F172A]">
                      Linked UID: {editing.userId}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-[#E2E8F0] flex items-center justify-end gap-2 bg-[#F8FAFC]">
              <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 text-xs font-medium bg-white border border-[#E2E8F0] rounded-lg">
                {t(lang, 'cancel')}
              </button>
              {(canEdit || (isNew && canCreate)) && (
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg hover:bg-[#0D9488] disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" />
                  {saving ? t(lang, 'saving') : t(lang, 'save')}
                </button>
              )}
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
