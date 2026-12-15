import { useState, useEffect, useCallback, type FormEvent } from 'react';
import { Plus, Trash2, ShieldAlert, X } from 'lucide-react';
import type { Lang } from '../../i18n.ts';
import type { OnboardingTemplate, OnboardingTemplateTask, OnboardingDocType, OnboardingLocation } from '../../types.ts';
import { apiFetch } from '../../lib/api.ts';

interface TemplateWithTasks extends OnboardingTemplate {
  tasks: OnboardingTemplateTask[];
}

interface OnboardingTemplatesProps {
  lang: Lang;
  canEdit: boolean;
  docTypes: OnboardingDocType[];
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

export function OnboardingTemplates({ lang, canEdit, docTypes, onError, onNotice }: OnboardingTemplatesProps) {
  const [templates, setTemplates] = useState<TemplateWithTasks[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string>('');
  const [showNewTpl, setShowNewTpl] = useState(false);
  const [tplForm, setTplForm] = useState({
    nameEn: '',
    nameAr: '',
    descriptionEn: '',
    descriptionAr: '',
    location: '' as '' | OnboardingLocation,
    isDefault: false,
  });
  const [taskForm, setTaskForm] = useState({
    titleEn: '',
    titleAr: '',
    section: 'Documents',
    ownerRole: 'HR',
    dueOffsetDays: 0,
    blocksStart: false,
    docTypeId: '',
    targetModule: '',
    instructions: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ templates: TemplateWithTasks[] }>('/api/onboarding/templates');
      setTemplates(res.templates || []);
      if (!selectedId && res.templates?.length) {
        setSelectedId(res.templates[0].id);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to load templates.');
    } finally {
      setLoading(false);
    }
  }, [selectedId, onError]);

  useEffect(() => {
    void load();
  }, [load]);

  const selected = templates.find((t) => t.id === selectedId) || templates[0] || null;

  const handleCreateTemplate = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const created = await apiFetch<TemplateWithTasks>('/api/onboarding/templates', {
        method: 'POST',
        body: JSON.stringify(tplForm),
      });
      setShowNewTpl(false);
      setTplForm({ nameEn: '', nameAr: '', descriptionEn: '', descriptionAr: '', location: '', isDefault: false });
      setSelectedId(created.id);
      onNotice(lang === 'ar' ? 'تم إنشاء القالب.' : 'Template created.');
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to create template.');
    }
  };

  const handleDeleteTemplate = async (id: string) => {
    try {
      await apiFetch(`/api/onboarding/templates/${id}`, { method: 'DELETE' });
      onNotice(lang === 'ar' ? 'تم حذف القالب.' : 'Template deleted.');
      setSelectedId('');
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to delete template.');
    }
  };

  const handleAddTask = async (e: FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    try {
      await apiFetch(`/api/onboarding/templates/${selected.id}/tasks`, {
        method: 'POST',
        body: JSON.stringify({
          ...taskForm,
          dueOffsetDays: Number(taskForm.dueOffsetDays),
          order: (selected.tasks?.length || 0) + 1,
        }),
      });
      setTaskForm({
        titleEn: '',
        titleAr: '',
        section: 'Documents',
        ownerRole: 'HR',
        dueOffsetDays: 0,
        blocksStart: false,
        docTypeId: '',
        targetModule: '',
        instructions: '',
      });
      onNotice(lang === 'ar' ? 'تمت إضافة المهمة للقالب.' : 'Task added to template.');
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to add task.');
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    if (!selected) return;
    try {
      await apiFetch(`/api/onboarding/templates/${selected.id}/tasks/${taskId}`, { method: 'DELETE' });
      await load();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to delete task.');
    }
  };

  if (loading && templates.length === 0) {
    return <div className="h-64 bg-white border border-[#E2E8F0] rounded-2xl animate-pulse" />;
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
      {/* Template List */}
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#0F172A]">
            {lang === 'ar' ? 'قوالب التهيئة' : 'Templates'}
          </h3>
          {canEdit && (
            <button
              type="button"
              onClick={() => setShowNewTpl(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-[#0F766E] text-white rounded-lg min-h-[36px]"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{lang === 'ar' ? 'جديد' : 'New'}</span>
            </button>
          )}
        </div>
        <div className="space-y-2">
          {templates.map((tpl) => {
            const active = selected?.id === tpl.id;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => setSelectedId(tpl.id)}
                className={`w-full text-start p-3 rounded-xl border transition-colors ${
                  active ? 'bg-teal-50/70 border-[#0F766E]/40' : 'bg-white border-[#E2E8F0] hover:bg-[#F8FAFC]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-[#0F172A]">
                    {lang === 'ar' ? tpl.nameAr : tpl.nameEn}
                  </span>
                  <span className="text-[11px] text-[#64748B] tabular-nums">
                    {tpl.tasks?.length || 0} {lang === 'ar' ? 'مهام' : 'tasks'}
                  </span>
                </div>
                <div className="text-[11px] text-[#64748B] mt-1 flex flex-wrap gap-2">
                  {tpl.location && <span>{tpl.location}</span>}
                  {tpl.isDefault && <span className="text-[#0F766E] font-medium">{lang === 'ar' ? 'افتراضي' : 'Default'}</span>}
                </div>
              </button>
            );
          })}
          {templates.length === 0 && (
            <p className="text-xs text-[#64748B] py-4 text-center">
              {lang === 'ar' ? 'لا توجد قوالب. استخدم زر التهيئة في الإعدادات.' : 'No templates yet. Run Onboarding Seed in Settings.'}
            </p>
          )}
        </div>
      </div>

      {/* Task Editor */}
      <div className="lg:col-span-2 bg-white border border-[#E2E8F0] rounded-2xl p-5 space-y-5">
        {selected ? (
          <>
            <div className="flex items-start justify-between gap-3 border-b border-[#E2E8F0] pb-4">
              <div>
                <h3 className="text-base font-semibold text-[#0F172A]">
                  {lang === 'ar' ? selected.nameAr : selected.nameEn}
                </h3>
                <p className="text-xs text-[#64748B] mt-0.5">
                  {lang === 'ar'
                    ? 'تعديل القالب لا يغير الحالات الحالية (يتم نسخ المهام عند الإنشاء).'
                    : 'Editing a template never changes existing cases (cases copy tasks on creation).'}
                </p>
              </div>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => handleDeleteTemplate(selected.id)}
                  className="p-2 text-[#64748B] hover:text-[#DC2626] rounded-lg hover:bg-red-50 min-w-[40px] min-h-[40px] flex items-center justify-center"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="space-y-2.5">
              {(selected.tasks || []).map((tk) => (
                <div key={tk.id} className="border border-[#E2E8F0] rounded-xl p-3.5 flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-[#0F172A]">
                        {lang === 'ar' ? tk.titleAr : tk.titleEn}
                      </span>
                      {tk.blocksStart && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-md bg-red-50 text-[#DC2626] border border-red-200">
                          <ShieldAlert className="w-3 h-3" />
                          {lang === 'ar' ? 'شرط للمباشرة' : 'Blocks start'}
                        </span>
                      )}
                      {tk.targetModule && (
                        <span className="text-[11px] px-2 py-0.5 rounded-md bg-sky-50 text-sky-700 border border-sky-200">
                          → {tk.targetModule}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[#64748B] flex flex-wrap gap-3">
                      <span>{tk.section}</span>
                      <span>{tk.ownerRole}</span>
                      <span className="tabular-nums">
                        {tk.dueOffsetDays >= 0 ? `+${tk.dueOffsetDays}d` : `${tk.dueOffsetDays}d`}
                      </span>
                    </div>
                    {tk.instructions && <p className="text-xs text-[#64748B]">{tk.instructions}</p>}
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => handleDeleteTask(tk.id)}
                      className="p-2 text-[#64748B] hover:text-[#DC2626] rounded-lg"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            {canEdit && (
              <form onSubmit={handleAddTask} className="border-t border-[#E2E8F0] pt-4 space-y-3">
                <h4 className="text-xs font-semibold text-[#0F172A]">
                  {lang === 'ar' ? 'إضافة مهمة جديدة للقالب' : 'Add task to template'}
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    required
                    value={taskForm.titleEn}
                    onChange={(e) => setTaskForm((p) => ({ ...p, titleEn: e.target.value }))}
                    placeholder="Title (English)"
                    className="px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg min-h-[44px]"
                  />
                  <input
                    required
                    value={taskForm.titleAr}
                    onChange={(e) => setTaskForm((p) => ({ ...p, titleAr: e.target.value }))}
                    placeholder="العنوان (عربي)"
                    className="px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg min-h-[44px]"
                  />
                  <input
                    value={taskForm.section}
                    onChange={(e) => setTaskForm((p) => ({ ...p, section: e.target.value }))}
                    placeholder="Section"
                    className="px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg min-h-[44px]"
                  />
                  <select
                    value={taskForm.ownerRole}
                    onChange={(e) => setTaskForm((p) => ({ ...p, ownerRole: e.target.value }))}
                    className="px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white min-h-[44px]"
                  >
                    <option value="HR">HR</option>
                    <option value="MANAGER">MANAGER</option>
                    <option value="IT">IT</option>
                    <option value="ADMIN">ADMIN</option>
                    <option value="NEW_HIRE">NEW_HIRE</option>
                  </select>
                  <input
                    type="number"
                    value={taskForm.dueOffsetDays}
                    onChange={(e) => setTaskForm((p) => ({ ...p, dueOffsetDays: Number(e.target.value) }))}
                    placeholder="Due offset days (-5 before start)"
                    className="px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg min-h-[44px]"
                  />
                  <select
                    value={taskForm.docTypeId}
                    onChange={(e) => setTaskForm((p) => ({ ...p, docTypeId: e.target.value }))}
                    className="px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white min-h-[44px]"
                  >
                    <option value="">{lang === 'ar' ? 'بدون مستند مرتبط' : 'No linked doc type'}</option>
                    {docTypes.map((dt) => (
                      <option key={dt.id} value={dt.id}>
                        {lang === 'ar' ? dt.nameAr : dt.nameEn}
                      </option>
                    ))}
                  </select>
                  <select
                    value={taskForm.targetModule}
                    onChange={(e) => setTaskForm((p) => ({ ...p, targetModule: e.target.value }))}
                    className="px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white min-h-[44px]"
                  >
                    <option value="">{lang === 'ar' ? 'بدون تسليم لوحدة' : 'No handoff module'}</option>
                    <option value="payroll">payroll</option>
                    <option value="benefits">benefits</option>
                    <option value="attendance">attendance</option>
                    <option value="shifts">shifts</option>
                  </select>
                  <label className="flex items-center gap-2 text-sm text-[#0F172A] px-2 min-h-[44px]">
                    <input
                      type="checkbox"
                      checked={taskForm.blocksStart}
                      onChange={(e) => setTaskForm((p) => ({ ...p, blocksStart: e.target.checked }))}
                      className="w-4 h-4 accent-[#0F766E]"
                    />
                    <span>{lang === 'ar' ? 'يمنع المباشرة قبل الإتمام' : 'Blocks start date'}</span>
                  </label>
                </div>
                <input
                  value={taskForm.instructions}
                  onChange={(e) => setTaskForm((p) => ({ ...p, instructions: e.target.value }))}
                  placeholder={lang === 'ar' ? 'تعليمات إضافية...' : 'Instructions...'}
                  className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg min-h-[44px]"
                />
                <button
                  type="submit"
                  className="px-4 py-2.5 text-sm font-medium bg-[#0F766E] text-white rounded-lg min-h-[44px]"
                >
                  {lang === 'ar' ? 'إضافة المهمة' : 'Add Task'}
                </button>
              </form>
            )}
          </>
        ) : (
          <p className="text-sm text-[#64748B] text-center py-12">
            {lang === 'ar' ? 'اختر قالباً لعرض وتعديل مهامه.' : 'Select a template to manage its checklist.'}
          </p>
        )}
      </div>

      {showNewTpl && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form onSubmit={handleCreateTemplate} className="bg-white border border-[#E2E8F0] rounded-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#0F172A]">
                {lang === 'ar' ? 'قالب تهيئة جديد' : 'New Onboarding Template'}
              </h3>
              <button type="button" onClick={() => setShowNewTpl(false)} className="p-1 text-[#64748B]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <input
              required
              value={tplForm.nameEn}
              onChange={(e) => setTplForm((p) => ({ ...p, nameEn: e.target.value }))}
              placeholder="Template Name (English)"
              className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg min-h-[44px]"
            />
            <input
              required
              value={tplForm.nameAr}
              onChange={(e) => setTplForm((p) => ({ ...p, nameAr: e.target.value }))}
              placeholder="اسم القالب (عربي)"
              className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg min-h-[44px]"
            />
            <select
              value={tplForm.location}
              onChange={(e) => setTplForm((p) => ({ ...p, location: e.target.value as '' | OnboardingLocation }))}
              className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-lg bg-white min-h-[44px]"
            >
              <option value="">{lang === 'ar' ? 'الكل (مكتب أو موقع)' : 'Any location'}</option>
              <option value="OFFICE">OFFICE</option>
              <option value="SITE">SITE</option>
            </select>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={tplForm.isDefault}
                onChange={(e) => setTplForm((p) => ({ ...p, isDefault: e.target.checked }))}
                className="w-4 h-4 accent-[#0F766E]"
              />
              <span>{lang === 'ar' ? 'استخدام كقالب افتراضي' : 'Use as fallback default'}</span>
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowNewTpl(false)} className="px-4 py-2 text-xs border border-[#E2E8F0] rounded-lg min-h-[40px]">
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button type="submit" className="px-4 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg min-h-[40px]">
                {lang === 'ar' ? 'حفظ' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
