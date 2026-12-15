import { useEffect, useState, type FormEvent } from 'react';
import { Plus, Trash2, Power, FolderTree, X } from 'lucide-react';
import type { Department, Employee, JobLevel, JobTitle, JobType } from '../types.ts';
import { t, type Lang } from '../i18n.ts';
import { apiFetch, ApiError } from '../lib/api.ts';

interface OrgViewProps {
  lang: Lang;
  canCreate: boolean;
  canEdit: boolean;
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

type OrgTab = 'departments' | 'jobTitles' | 'jobLevels' | 'jobTypes';

export function OrgView({ lang, canCreate, canEdit, onError, onNotice }: OrgViewProps) {
  const [tab, setTab] = useState<OrgTab>('departments');
  const [departments, setDepartments] = useState<Department[]>([]);
  const [jobTitles, setJobTitles] = useState<JobTitle[]>([]);
  const [jobLevels, setJobLevels] = useState<JobLevel[]>([]);
  const [jobTypes, setJobTypes] = useState<JobType[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);

  const [showAdd, setShowAdd] = useState(false);
  const [formCode, setFormCode] = useState('');
  const [formNameEn, setFormNameEn] = useState('');
  const [formNameAr, setFormNameAr] = useState('');
  const [formParentId, setFormParentId] = useState('');
  const [formHeadId, setFormHeadId] = useState('');
  const [formDeptId, setFormDeptId] = useState('');
  const [formLevelId, setFormLevelId] = useState('');
  const [formRank, setFormRank] = useState('1');
  const [formGrade, setFormGrade] = useState('');

  const loadAll = async () => {
    setLoading(true);
    try {
      const [oRes, eRes] = await Promise.all([
        apiFetch<{
          departments: Department[];
          jobTitles: JobTitle[];
          jobLevels: JobLevel[];
          jobTypes: JobType[];
        }>('/api/org'),
        apiFetch<{ employees: Employee[] }>('/api/employees').catch(() => ({ employees: [] })),
      ]);
      setDepartments(oRes.departments || []);
      setJobTitles(oRes.jobTitles || []);
      setJobLevels(oRes.jobLevels || []);
      setJobTypes(oRes.jobTypes || []);
      setEmployees(eRes.employees || []);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load organization data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const resetForm = () => {
    setFormCode('');
    setFormNameEn('');
    setFormNameAr('');
    setFormParentId('');
    setFormHeadId('');
    setFormDeptId('');
    setFormLevelId('');
    setFormRank('1');
    setFormGrade('');
  };

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    try {
      let body: Record<string, unknown> = {
        nameEn: formNameEn.trim(),
        nameAr: formNameAr.trim(),
        active: true,
      };
      if (tab === 'departments') {
        body = { ...body, code: formCode.trim().toUpperCase(), parentId: formParentId, headEmpId: formHeadId };
      } else if (tab === 'jobTitles') {
        body = { ...body, code: formCode.trim().toUpperCase(), deptId: formDeptId, levelId: formLevelId };
      } else if (tab === 'jobLevels') {
        body = { ...body, rank: Number(formRank) || 1, gradeName: formGrade.trim().toUpperCase() };
      } else {
        body = { ...body, code: formCode.trim().toUpperCase() };
      }
      await apiFetch(`/api/org/${tab}`, { method: 'POST', body: JSON.stringify(body) });
      setShowAdd(false);
      resetForm();
      await loadAll();
      onNotice(lang === 'ar' ? 'تمت الإضافة بنجاح.' : 'Record added.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to create record.');
    }
  };

  const handleToggleActive = async (col: OrgTab, id: string, currentActive: boolean) => {
    try {
      await apiFetch(`/api/org/${col}/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ active: !currentActive }),
      });
      await loadAll();
      onNotice(!currentActive ? 'Activated.' : 'Deactivated.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleDelete = async (col: OrgTab, id: string, currentActive: boolean) => {
    try {
      await apiFetch(`/api/org/${col}/${id}`, { method: 'DELETE' });
      await loadAll();
      onNotice('Deleted.');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'IN_USE') {
        onError(`${err.message} ${currentActive ? '' : ''}`);
      } else {
        onError(err instanceof Error ? err.message : 'Delete failed.');
      }
    }
  };

  const renderDeptTree = (parentId = '', depth = 0): React.ReactNode => {
    const children = departments.filter((d) => (d.parentId || '') === parentId);
    if (children.length === 0) return null;
    return children.map((d) => {
      const head = employees.find((e) => e.id === d.headEmpId);
      return (
        <div key={d.id}>
          <div
            className="flex flex-wrap items-center justify-between gap-2 py-3 px-4 border-b border-[#E2E8F0] hover:bg-[#F8FAFC]"
            style={{ paddingInlineStart: `${16 + depth * 24}px` }}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <FolderTree className="w-4 h-4 text-[#0F766E] shrink-0" />
              <div className="min-w-0">
                <div className="text-sm font-medium text-[#0F172A] truncate">
                  {lang === 'ar' ? d.nameAr : d.nameEn}{' '}
                  <span className="font-mono text-xs text-[#64748B] ms-1">{d.code}</span>
                </div>
                <div className="text-xs text-[#64748B]">
                  {head ? `${lang === 'ar' ? 'رئيس القسم' : 'Head'}: ${lang === 'ar' ? head.nameAr : head.nameEn}` : ''}
                  {!d.active && (
                    <span className="text-[#D97706] ms-2 font-medium">
                      ({lang === 'ar' ? 'معطل' : 'Inactive'})
                    </span>
                  )}
                </div>
              </div>
            </div>

            {canEdit && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleToggleActive('departments', d.id, d.active)}
                  title={d.active ? t(lang, 'deactivate') : t(lang, 'activate')}
                  className="p-1.5 text-[#64748B] hover:text-[#0F766E] rounded hover:bg-slate-100"
                >
                  <Power className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete('departments', d.id, d.active)}
                  title={t(lang, 'delete')}
                  className="p-1.5 text-[#64748B] hover:text-[#DC2626] rounded hover:bg-red-50"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
          {renderDeptTree(d.id, depth + 1)}
        </div>
      );
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[#0F172A] tracking-tight">
            {t(lang, 'navOrg')}
          </h1>
          <p className="text-sm text-[#64748B] mt-0.5">
            {lang === 'ar'
              ? 'الأقسام والمسميات الوظيفية والدرجات وأنواع التوظيف'
              : 'Departments tree, job titles, levels, and employment types.'}
          </p>
        </div>

        {canCreate && (
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#0F766E] text-white text-xs font-medium rounded-lg hover:bg-[#0D9488]"
          >
            <Plus className="w-4 h-4" />
            {t(lang, 'add')}
          </button>
        )}
      </div>

      {/* Sub-tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-white border border-[#E2E8F0] rounded-lg w-fit max-w-full">
        {(
          [
            ['departments', 'orgDepartments'],
            ['jobTitles', 'orgTitles'],
            ['jobLevels', 'orgLevels'],
            ['jobTypes', 'orgTypes'],
          ] as const
        ).map(([key, labelKey]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === key ? 'bg-[#0F766E] text-white' : 'text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            {t(lang, labelKey)}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-10 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : tab === 'departments' ? (
          departments.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#64748B]">{t(lang, 'noResults')}</div>
          ) : (
            <div>{renderDeptTree()}</div>
          )
        ) : tab === 'jobTitles' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-start">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs font-medium text-[#64748B]">
                <tr>
                  <th className="py-3 px-4 text-start">Code</th>
                  <th className="py-3 px-4 text-start">{lang === 'ar' ? 'المسمى' : 'Title'}</th>
                  <th className="py-3 px-4 text-start">{t(lang, 'department')}</th>
                  <th className="py-3 px-4 text-start">{t(lang, 'jobLevel')}</th>
                  <th className="py-3 px-4 text-end">{lang === 'ar' ? 'إجراءات' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {jobTitles.map((jt) => {
                  const dept = departments.find((d) => d.id === jt.deptId);
                  const lvl = jobLevels.find((l) => l.id === jt.levelId);
                  return (
                    <tr key={jt.id} className="hover:bg-[#F8FAFC]">
                      <td className="py-3 px-4 font-mono text-xs text-[#0F766E]">{jt.code}</td>
                      <td className="py-3 px-4 font-medium text-[#0F172A]">
                        {lang === 'ar' ? jt.nameAr : jt.nameEn}
                        {!jt.active && <span className="text-xs text-[#D97706] ms-2">(Inactive)</span>}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#64748B]">
                        {dept ? (lang === 'ar' ? dept.nameAr : dept.nameEn) : '—'}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-[#64748B]">{lvl?.gradeName || '—'}</td>
                      <td className="py-3 px-4 text-end">
                        {canEdit && (
                          <div className="inline-flex items-center gap-1">
                            <button onClick={() => handleToggleActive('jobTitles', jt.id, jt.active)} className="p-1.5 text-[#64748B] hover:text-[#0F766E] rounded">
                              <Power className="w-4 h-4" />
                            </button>
                            <button onClick={() => handleDelete('jobTitles', jt.id, jt.active)} className="p-1.5 text-[#64748B] hover:text-[#DC2626] rounded">
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : tab === 'jobLevels' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-start">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs font-medium text-[#64748B]">
                <tr>
                  <th className="py-3 px-4 text-start">Rank</th>
                  <th className="py-3 px-4 text-start">Grade</th>
                  <th className="py-3 px-4 text-start">{lang === 'ar' ? 'الاسم' : 'Name'}</th>
                  <th className="py-3 px-4 text-end">{lang === 'ar' ? 'إجراءات' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {jobLevels.map((l) => (
                  <tr key={l.id} className="hover:bg-[#F8FAFC]">
                    <td className="py-3 px-4 font-mono tabular-nums text-xs">{l.rank}</td>
                    <td className="py-3 px-4 font-mono text-xs text-[#0F766E] font-medium">{l.gradeName}</td>
                    <td className="py-3 px-4 font-medium text-[#0F172A]">
                      {lang === 'ar' ? l.nameAr : l.nameEn}
                      {!l.active && <span className="text-xs text-[#D97706] ms-2">(Inactive)</span>}
                    </td>
                    <td className="py-3 px-4 text-end">
                      {canEdit && (
                        <div className="inline-flex items-center gap-1">
                          <button onClick={() => handleToggleActive('jobLevels', l.id, l.active)} className="p-1.5 text-[#64748B] hover:text-[#0F766E] rounded">
                            <Power className="w-4 h-4" />
                          </button>
                          <button onClick={() => handleDelete('jobLevels', l.id, l.active)} className="p-1.5 text-[#64748B] hover:text-[#DC2626] rounded">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-start">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs font-medium text-[#64748B]">
                <tr>
                  <th className="py-3 px-4 text-start">Code</th>
                  <th className="py-3 px-4 text-start">{lang === 'ar' ? 'النوع' : 'Type'}</th>
                  <th className="py-3 px-4 text-start">{t(lang, 'status')}</th>
                  <th className="py-3 px-4 text-end">{lang === 'ar' ? 'إجراءات' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {jobTypes.map((jt) => (
                  <tr key={jt.id} className="hover:bg-[#F8FAFC]">
                    <td className="py-3 px-4 font-mono text-xs text-[#0F766E] font-medium">{jt.code}</td>
                    <td className="py-3 px-4 font-medium text-[#0F172A]">{lang === 'ar' ? jt.nameAr : jt.nameEn}</td>
                    <td className="py-3 px-4 text-xs">
                      <span className={jt.active ? 'text-[#16A34A]' : 'text-[#D97706]'}>
                        {jt.active ? t(lang, 'statusActive') : 'Inactive'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-end">
                      {canEdit && (
                        <div className="inline-flex items-center gap-1">
                          <button onClick={() => handleToggleActive('jobTypes', jt.id, jt.active)} className="p-1.5 text-[#64748B] hover:text-[#0F766E] rounded">
                            <Power className="w-4 h-4" />
                          </button>
                          <button onClick={() => handleDelete('jobTypes', jt.id, jt.active)} className="p-1.5 text-[#64748B] hover:text-[#DC2626] rounded">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form onSubmit={handleAdd} className="bg-white border border-[#E2E8F0] rounded-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#0F172A]">{t(lang, 'add')}</h2>
              <button type="button" onClick={() => setShowAdd(false)} className="p-1 text-[#64748B]">
                <X className="w-5 h-5" />
              </button>
            </div>

            {tab !== 'jobLevels' ? (
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#0F172A]">Code *</label>
                <input type="text" required value={formCode} onChange={(e) => setFormCode(e.target.value)} className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg font-mono" />
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#0F172A]">Rank *</label>
                  <input type="number" required value={formRank} onChange={(e) => setFormRank(e.target.value)} className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg font-mono" />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#0F172A]">Grade *</label>
                  <input type="text" required value={formGrade} onChange={(e) => setFormGrade(e.target.value)} className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg font-mono" />
                </div>
              </div>
            )}

            <div className="space-y-1">
              <label className="text-xs font-medium text-[#0F172A]">{t(lang, 'nameEn')} *</label>
              <input type="text" required value={formNameEn} onChange={(e) => setFormNameEn(e.target.value)} className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg" />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#0F172A]">{t(lang, 'nameAr')} *</label>
              <input type="text" required dir="rtl" value={formNameAr} onChange={(e) => setFormNameAr(e.target.value)} className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg" />
            </div>

            {tab === 'departments' && (
              <>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#0F172A]">{lang === 'ar' ? 'القسم الأب' : 'Parent Department'}</label>
                  <select value={formParentId} onChange={(e) => setFormParentId(e.target.value)} className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white">
                    <option value="">—</option>
                    {departments.map((d) => <option key={d.id} value={d.id}>{lang === 'ar' ? d.nameAr : d.nameEn}</option>)}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#0F172A]">{lang === 'ar' ? 'رئيس القسم' : 'Department Head'}</label>
                  <select value={formHeadId} onChange={(e) => setFormHeadId(e.target.value)} className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white">
                    <option value="">—</option>
                    {employees.map((e) => <option key={e.id} value={e.id}>{e.empNo} — {lang === 'ar' ? e.nameAr : e.nameEn}</option>)}
                  </select>
                </div>
              </>
            )}

            {tab === 'jobTitles' && (
              <>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#0F172A]">{t(lang, 'department')}</label>
                  <select value={formDeptId} onChange={(e) => setFormDeptId(e.target.value)} className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white">
                    <option value="">—</option>
                    {departments.map((d) => <option key={d.id} value={d.id}>{lang === 'ar' ? d.nameAr : d.nameEn}</option>)}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#0F172A]">{t(lang, 'jobLevel')}</label>
                  <select value={formLevelId} onChange={(e) => setFormLevelId(e.target.value)} className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white">
                    <option value="">—</option>
                    {jobLevels.map((l) => <option key={l.id} value={l.id}>{l.gradeName} — {lang === 'ar' ? l.nameAr : l.nameEn}</option>)}
                  </select>
                </div>
              </>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 text-xs border border-[#E2E8F0] rounded-lg">{t(lang, 'cancel')}</button>
              <button type="submit" className="px-4 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg">{t(lang, 'save')}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
