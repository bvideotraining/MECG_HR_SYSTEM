import type { Firestore } from 'firebase-admin/firestore';

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDays(dateStr: string, offsetDays: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return todayIso();
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

export async function seedOnboardingSamplesInternal(
  db: Firestore,
  actor: { uid: string; email: string }
) {
  const now = new Date().toISOString();
  const today = todayIso();
  const startAhmed = addDays(today, 3);
  const startSara = today;
  const startYoussef = addDays(today, -28);

  const batch = db.batch();

  // 1. Sample Employees (public fields only; sensitive data goes to employeesPrivate)
  const sampleEmployees = [
    {
      id: 'emp_sample_ahmed',
      empNo: 'EMP-9001',
      nameEn: 'Ahmed Hassan',
      nameAr: 'أحمد حسن',
      workEmail: 'ahmed.hassan@mecg-sample.local',
      phone: '+20 100 111 2201',
      deptId: 'dept_eng',
      titleId: 'title_swe',
      levelId: 'lvl_3',
      typeId: 'full_time',
      managerId: '',
      hireDate: startAhmed,
      probationEnd: addDays(startAhmed, 90),
      status: 'DRAFT',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'emp_sample_sara',
      empNo: 'EMP-9002',
      nameEn: 'Sara Mahmoud',
      nameAr: 'سارة محمود',
      workEmail: 'sara.mahmoud@mecg-sample.local',
      phone: '+20 100 111 2202',
      deptId: 'dept_fin',
      titleId: 'title_fin_mgr',
      levelId: 'lvl_2',
      typeId: 'full_time',
      managerId: '',
      hireDate: startSara,
      probationEnd: addDays(startSara, 90),
      status: 'ACTIVE',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'emp_sample_youssef',
      empNo: 'EMP-9003',
      nameEn: 'Youssef Ali',
      nameAr: 'يوسف علي',
      workEmail: 'youssef.ali@mecg-sample.local',
      phone: '+20 100 111 2203',
      deptId: 'dept_eng',
      titleId: 'title_swe',
      levelId: 'lvl_2',
      typeId: 'project',
      managerId: '',
      hireDate: startYoussef,
      probationEnd: addDays(startYoussef, 90),
      status: 'ACTIVE',
      createdAt: now,
      updatedAt: now,
    },
  ];
  for (const emp of sampleEmployees) {
    const { id, ...rest } = emp;
    batch.set(db.collection('employees').doc(id), rest, { merge: true });
  }

  // 2. Onboarding Cases (3 active cases across stages)
  const sampleCases = [
    {
      id: 'case_sample_ahmed',
      empId: 'emp_sample_ahmed',
      empNo: 'EMP-9001',
      empNameEn: 'Ahmed Hassan',
      empNameAr: 'أحمد حسن',
      empEmail: 'ahmed.hassan@mecg-sample.local',
      jobTypeId: 'full_time',
      levelId: 'lvl_3',
      deptId: 'dept_eng',
      titleId: 'title_swe',
      templateId: 'tpl_site_staff',
      status: 'DOCS_PENDING',
      startDate: startAhmed,
      projectOrSite: 'New Capital Tower - Lot B',
      location: 'SITE',
      managerId: '',
      buddyId: 'emp_sample_sara',
      progressPct: 50,
      holdReason: '',
      createdFrom: 'SAMPLE',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'case_sample_sara',
      empId: 'emp_sample_sara',
      empNo: 'EMP-9002',
      empNameEn: 'Sara Mahmoud',
      empNameAr: 'سارة محمود',
      empEmail: 'sara.mahmoud@mecg-sample.local',
      jobTypeId: 'full_time',
      levelId: 'lvl_2',
      deptId: 'dept_fin',
      titleId: 'title_fin_mgr',
      templateId: 'tpl_office_staff',
      status: 'ORIENTATION',
      startDate: startSara,
      projectOrSite: 'Head Office',
      location: 'OFFICE',
      managerId: '',
      buddyId: '',
      progressPct: 75,
      holdReason: '',
      createdFrom: 'SAMPLE',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'case_sample_youssef',
      empId: 'emp_sample_youssef',
      empNo: 'EMP-9003',
      empNameEn: 'Youssef Ali',
      empNameAr: 'يوسف علي',
      empEmail: 'youssef.ali@mecg-sample.local',
      jobTypeId: 'project',
      levelId: 'lvl_2',
      deptId: 'dept_eng',
      titleId: 'title_swe',
      templateId: 'tpl_project_worker',
      status: 'PROBATION',
      startDate: startYoussef,
      projectOrSite: 'Alexandria Port Expansion',
      location: 'SITE',
      managerId: '',
      buddyId: 'emp_sample_ahmed',
      progressPct: 90,
      holdReason: '',
      createdFrom: 'RECRUITMENT',
      createdAt: now,
      updatedAt: now,
    },
  ];
  for (const c of sampleCases) {
    const { id, ...rest } = c;
    batch.set(db.collection('onboardingCases').doc(id), rest, { merge: true });
  }

  // 3. Tasks & Handoffs (mix of regular tasks, overdue task, blocking task, and module handoffs)
  const sampleTasks = [
    {
      id: 'task_sample_1',
      caseId: 'case_sample_ahmed',
      section: 'Documents',
      titleEn: 'Verify National ID & Professional Licence',
      titleAr: 'التحقق من الرقم القومي والرخصة المهنية',
      ownerRole: 'HR',
      assigneeUid: '',
      dueDate: addDays(today, -1), // Overdue
      status: 'PENDING',
      blocksStart: true,
      docTypeId: 'doc_license',
      targetModule: '',
      instructions: 'Verify engineering syndicate card expiry date.',
      completedBy: '',
      completedAt: '',
    },
    {
      id: 'task_sample_2',
      caseId: 'case_sample_ahmed',
      section: 'Contract',
      titleEn: 'Sign site employment contract',
      titleAr: 'توقيع عقد العمل للموقع',
      ownerRole: 'HR',
      assigneeUid: '',
      dueDate: startAhmed,
      status: 'DONE',
      blocksStart: true,
      docTypeId: '',
      targetModule: '',
      instructions: 'Include New Capital Tower - Lot B assignment.',
      completedBy: actor.uid,
      completedAt: now,
    },
    {
      id: 'task_sample_3',
      caseId: 'case_sample_ahmed',
      section: 'Handoffs',
      titleEn: 'Add engineer to Lot B shift roster',
      titleAr: 'إضافة المهندس لجدول ورديات موقع B',
      ownerRole: 'MANAGER',
      assigneeUid: '',
      dueDate: startAhmed,
      status: 'PENDING',
      blocksStart: false,
      docTypeId: '',
      targetModule: 'shifts',
      instructions: 'Assign morning shift (07:00–15:30).',
      completedBy: '',
      completedAt: '',
    },
    {
      id: 'task_sample_4',
      caseId: 'case_sample_sara',
      section: 'Assets',
      titleEn: 'Prepare laptop & email account',
      titleAr: 'تجهيز اللابتوب وحساب البريد',
      ownerRole: 'IT',
      assigneeUid: '',
      dueDate: startSara,
      status: 'DONE',
      blocksStart: false,
      docTypeId: '',
      targetModule: '',
      instructions: 'Serial number logged in Assets.',
      completedBy: actor.uid,
      completedAt: now,
    },
    {
      id: 'task_sample_5',
      caseId: 'case_sample_sara',
      section: 'Handoffs',
      titleEn: 'Register bank details in Payroll',
      titleAr: 'تسجيل الحساب البنكي في الرواتب',
      ownerRole: 'HR',
      assigneeUid: '',
      dueDate: addDays(today, 1),
      status: 'PENDING',
      blocksStart: false,
      docTypeId: 'doc_bank',
      targetModule: 'payroll',
      instructions: 'Confirm IBAN before first monthly payroll run.',
      completedBy: '',
      completedAt: '',
    },
    {
      id: 'task_sample_6',
      caseId: 'case_sample_sara',
      section: 'Handoffs',
      titleEn: 'Enroll employee in Attendance system',
      titleAr: 'تسجيل الموظف في الحضور والانصراف',
      ownerRole: 'HR',
      assigneeUid: '',
      dueDate: startSara,
      status: 'DONE',
      blocksStart: false,
      docTypeId: '',
      targetModule: 'attendance',
      instructions: 'Head Office biometric group assigned.',
      completedBy: actor.uid,
      completedAt: now,
    },
    {
      id: 'task_sample_7',
      caseId: 'case_sample_youssef',
      section: 'Handoffs',
      titleEn: 'Register social insurance & medical benefits',
      titleAr: 'التسجيل في التأمينات والمزايا الطبية',
      ownerRole: 'HR',
      assigneeUid: '',
      dueDate: addDays(startYoussef, 2),
      status: 'PENDING',
      blocksStart: false,
      docTypeId: 'doc_insurance',
      targetModule: 'benefits',
      instructions: 'Upload previous social insurance printout.',
      completedBy: '',
      completedAt: '',
    },
  ];
  for (const tk of sampleTasks) {
    const { id, ...rest } = tk;
    batch.set(db.collection('onboardingTasks').doc(id), rest, { merge: true });
  }

  // 4. Documents (UPLOADED waiting review, VERIFIED, REJECTED, MISSING, and expiring soon)
  const sampleDocs = [
    {
      id: 'doc_sample_ahmed_nid',
      caseId: 'case_sample_ahmed',
      docTypeId: 'doc_nid_front',
      fileUrl: 'https://example.com/sample-national-id.pdf',
      fileName: 'ahmed_national_id_front.pdf',
      status: 'UPLOADED',
      rejectReason: '',
      expiryDate: addDays(today, 365),
      submittedData: { nationalId: '29501011234567' },
      uploadedBy: actor.uid,
      uploadedAt: now,
      verifiedBy: '',
      verifiedAt: '',
    },
    {
      id: 'doc_sample_ahmed_lic',
      caseId: 'case_sample_ahmed',
      docTypeId: 'doc_license',
      fileUrl: 'https://example.com/sample-eng-licence.pdf',
      fileName: 'syndicate_licence_2026.pdf',
      status: 'UPLOADED',
      rejectReason: '',
      expiryDate: addDays(today, 18), // Expiring within 30 days
      submittedData: {},
      uploadedBy: actor.uid,
      uploadedAt: now,
      verifiedBy: '',
      verifiedAt: '',
    },
    {
      id: 'doc_sample_ahmed_crim',
      caseId: 'case_sample_ahmed',
      docTypeId: 'doc_criminal',
      fileUrl: 'https://example.com/sample-criminal-blurry.pdf',
      fileName: 'criminal_record_scan.pdf',
      status: 'REJECTED',
      rejectReason: 'Scan is blurry; please re-upload a clear photo.',
      expiryDate: '',
      submittedData: {},
      uploadedBy: actor.uid,
      uploadedAt: now,
      verifiedBy: actor.uid,
      verifiedAt: now,
    },
    {
      id: 'doc_sample_sara_nid',
      caseId: 'case_sample_sara',
      docTypeId: 'doc_nid_front',
      fileUrl: 'https://example.com/sara-id.pdf',
      fileName: 'sara_national_id.pdf',
      status: 'VERIFIED',
      rejectReason: '',
      expiryDate: addDays(today, 700),
      submittedData: { nationalId: '29705051234568' },
      uploadedBy: actor.uid,
      uploadedAt: now,
      verifiedBy: actor.uid,
      verifiedAt: now,
    },
    {
      id: 'doc_sample_sara_bank',
      caseId: 'case_sample_sara',
      docTypeId: 'doc_bank',
      fileUrl: 'https://example.com/sara-bank.pdf',
      fileName: 'sara_cib_iban.pdf',
      status: 'VERIFIED',
      rejectReason: '',
      expiryDate: '',
      submittedData: { bankName: 'CIB Egypt', iban: 'EG380010000100000012345678901' },
      uploadedBy: actor.uid,
      uploadedAt: now,
      verifiedBy: actor.uid,
      verifiedAt: now,
    },
    {
      id: 'doc_sample_youssef_edu',
      caseId: 'case_sample_youssef',
      docTypeId: 'doc_edu',
      fileUrl: '',
      fileName: '',
      status: 'MISSING',
      rejectReason: '',
      expiryDate: '',
      submittedData: {},
      uploadedBy: '',
      uploadedAt: '',
      verifiedBy: '',
      verifiedAt: '',
    },
  ];
  for (const d of sampleDocs) {
    const { id, ...rest } = d;
    batch.set(db.collection('onboardingDocs').doc(id), rest, { merge: true });
  }

  // 5. Contracts (one ACKNOWLEDGED, one SENT waiting signature)
  const sampleContracts = [
    {
      id: 'contract_sample_sara',
      caseId: 'case_sample_sara',
      templateId: 'ct_standard',
      titleEn: 'Standard Employment Contract',
      titleAr: 'عقد عمل قياسي',
      renderedEn: `This Employment Agreement is made for Sara Mahmoud (سارة محمود) in the role of Finance Specialist (Full Time), commencing on ${startSara}. The employee is subject to a probation period of 3 months in accordance with applicable labor law and company policies.`,
      renderedAr: `تم إبرام عقد العمل هذا مع سارة محمود (Sara Mahmoud) لوظيفة أخصائي مالية (دوام كامل) اعتباراً من تاريخ ${startSara}. يخضع الموظف لفترة تجربة مدتها 3 أشهر وفقاً لقانون العمل ولوائح الشركة.`,
      isFixedTerm: false,
      status: 'ACKNOWLEDGED',
      acknowledgedName: 'Sara Mahmoud',
      acknowledgedAt: now,
      acknowledgedBy: actor.uid,
      createdAt: now,
    },
    {
      id: 'contract_sample_youssef',
      caseId: 'case_sample_youssef',
      templateId: 'ct_project',
      titleEn: 'Project Fixed-Term Contract',
      titleAr: 'عقد عمل محدد المدة (مشروع)',
      renderedEn: `This Fixed-Term Project Agreement is made for Youssef Ali (يوسف علي) as Project Foreman (Project Based), starting on ${startYoussef}. The duration of this contract is tied to the Alexandria Port Expansion project completion milestone. Probation period: 3 months.`,
      renderedAr: `تم إبرام عقد العمل محدد المدة للمشروع مع يوسف علي (Youssef Ali) لوظيفة مشرف موقع (تعاقد بمشروع) بدءاً من ${startYoussef}. ترتبط مدة هذا العقد بإنجاز مشروع توسعة ميناء الإسكندرية. فترة التجربة: 3 أشهر.`,
      isFixedTerm: true,
      status: 'SENT',
      acknowledgedName: '',
      acknowledgedAt: '',
      acknowledgedBy: '',
      createdAt: now,
    },
  ];
  for (const ct of sampleContracts) {
    const { id, ...rest } = ct;
    batch.set(db.collection('onboardingContracts').doc(id), rest, { merge: true });
  }

  // 6. Policy Acknowledgments
  const sampleAcks = [
    {
      id: 'ack_sample_sara_conduct',
      caseId: 'case_sample_sara',
      policyId: 'pol_conduct',
      empId: 'emp_sample_sara',
      acknowledgedName: 'Sara Mahmoud',
      acknowledgedAt: now,
      acknowledgedBy: actor.uid,
    },
    {
      id: 'ack_sample_sara_nda',
      caseId: 'case_sample_sara',
      policyId: 'pol_confidentiality',
      empId: 'emp_sample_sara',
      acknowledgedName: 'Sara Mahmoud',
      acknowledgedAt: now,
      acknowledgedBy: actor.uid,
    },
    {
      id: 'ack_sample_youssef_safety',
      caseId: 'case_sample_youssef',
      policyId: 'pol_safety',
      empId: 'emp_sample_youssef',
      acknowledgedName: 'Youssef Ali',
      acknowledgedAt: now,
      acknowledgedBy: actor.uid,
    },
  ];
  for (const a of sampleAcks) {
    const { id, ...rest } = a;
    batch.set(db.collection('onboardingAcks').doc(id), rest, { merge: true });
  }

  // 7. Assets & Equipment (across all 4 statuses: REQUESTED, READY, HANDED_OVER, RETURNED)
  const sampleAssets = [
    {
      id: 'asset_sample_phone',
      caseId: 'case_sample_ahmed',
      categoryId: 'acat_phone',
      itemName: 'Site Mobile Phone (Samsung A55)',
      serialNo: 'IMEI-359821045678901',
      condition: 'New',
      size: '',
      status: 'READY',
      requestedAt: now,
      employeeConfirmed: false,
      notes: 'Includes protective case and charger.',
    },
    {
      id: 'asset_sample_tools',
      caseId: 'case_sample_ahmed',
      categoryId: 'acat_tools',
      itemName: 'Laser Distance Meter & Field Kit',
      serialNo: 'LDM-44201',
      condition: 'Good',
      size: 'L',
      status: 'REQUESTED',
      requestedAt: now,
      employeeConfirmed: false,
      notes: 'Assigned to New Capital Tower - Lot B.',
    },
    {
      id: 'asset_sample_laptop',
      caseId: 'case_sample_sara',
      categoryId: 'acat_laptop',
      itemName: 'Dell Latitude 5440 Laptop',
      serialNo: 'SN-DL5440-8821',
      condition: 'New',
      size: '',
      status: 'HANDED_OVER',
      requestedAt: now,
      handedOverAt: now,
      employeeConfirmed: true,
      confirmedAt: now,
      notes: 'Pre-installed with Office & ERP access.',
    },
    {
      id: 'asset_sample_fuel',
      caseId: 'case_sample_youssef',
      categoryId: 'acat_fuel',
      itemName: 'Fleet Fuel Card (Alex Port)',
      serialNo: 'FC-7712-9034',
      condition: 'Active',
      size: '',
      status: 'HANDED_OVER',
      requestedAt: now,
      handedOverAt: now,
      employeeConfirmed: true,
      confirmedAt: now,
      notes: 'Monthly limit 250L.',
    },
    {
      id: 'asset_sample_sim',
      caseId: 'case_sample_youssef',
      categoryId: 'acat_sim',
      itemName: 'Temp Site SIM Card',
      serialNo: 'SIM-20100998877',
      condition: 'Returned',
      size: '',
      status: 'RETURNED',
      requestedAt: now,
      handedOverAt: now,
      returnedAt: now,
      employeeConfirmed: true,
      notes: 'Replaced with permanent corporate SIM.',
    },
  ];
  for (const as of sampleAssets) {
    const { id, ...rest } = as;
    batch.set(db.collection('onboardingAssets').doc(id), rest, { merge: true });
  }

  // 8. Orientation Schedule (for List & Calendar views)
  const sampleSchedule = [
    {
      id: 'sched_sample_1',
      caseId: 'case_sample_sara',
      titleEn: 'HR Welcome & Policy Overview',
      titleAr: 'الترحيب وتعريف بسياسات الشركة',
      date: startSara,
      time: '09:30',
      placeOrSite: 'Head Office — Meeting Room A',
      host: 'HR Team',
      mandatory: true,
      notes: 'Bring original national ID for archive scan.',
      createdAt: now,
    },
    {
      id: 'sched_sample_2',
      caseId: 'case_sample_sara',
      titleEn: 'IT Account & Laptop Setup',
      titleAr: 'تجهيز الحسابات واللابتوب',
      date: startSara,
      time: '11:30',
      placeOrSite: 'Head Office — IT Desk',
      host: 'IT Support',
      mandatory: true,
      notes: '',
      createdAt: now,
    },
    {
      id: 'sched_sample_3',
      caseId: 'case_sample_ahmed',
      titleEn: 'Site Kickoff & Foreman Introduction',
      titleAr: 'جولة الموقع والتعارف مع المشرفين',
      date: startAhmed,
      time: '08:00',
      placeOrSite: 'New Capital Tower - Lot B',
      host: 'Site Manager',
      mandatory: true,
      notes: 'Report to Gate 2 trailer office.',
      createdAt: now,
    },
    {
      id: 'sched_sample_4',
      caseId: 'case_sample_ahmed',
      titleEn: 'Document Control & Reporting Tools',
      titleAr: 'نظام مراقبة المستندات والتقارير',
      date: addDays(startAhmed, 1),
      time: '10:00',
      placeOrSite: 'Site Office — Engineering Room',
      host: 'QA/QC Lead',
      mandatory: false,
      notes: '',
      createdAt: now,
    },
  ];
  for (const s of sampleSchedule) {
    const { id, ...rest } = s;
    batch.set(db.collection('onboardingSchedule').doc(id), rest, { merge: true });
  }

  // 9. Probation Check-ins (30, 60, 90 — one COMPLETED with ratings, others PENDING)
  const sampleCheckins = [
    {
      id: 'ck_sample_youssef_30',
      caseId: 'case_sample_youssef',
      dayNumber: 30,
      dueDate: addDays(today, 2),
      status: 'COMPLETED',
      ratings: { attendance: 5, quality: 4, teamwork: 5, learning: 4 },
      comments: 'Strong site coordination and proactive daily reporting.',
      completedBy: actor.uid,
      completedAt: now,
    },
    {
      id: 'ck_sample_youssef_60',
      caseId: 'case_sample_youssef',
      dayNumber: 60,
      dueDate: addDays(startYoussef, 60),
      status: 'PENDING',
      ratings: null,
      comments: '',
      completedBy: '',
      completedAt: '',
    },
    {
      id: 'ck_sample_youssef_90',
      caseId: 'case_sample_youssef',
      dayNumber: 90,
      dueDate: addDays(startYoussef, 90),
      status: 'PENDING',
      ratings: null,
      comments: '',
      completedBy: '',
      completedAt: '',
    },
    {
      id: 'ck_sample_sara_30',
      caseId: 'case_sample_sara',
      dayNumber: 30,
      dueDate: addDays(startSara, 30),
      status: 'PENDING',
      ratings: null,
      comments: '',
      completedBy: '',
      completedAt: '',
    },
    {
      id: 'ck_sample_ahmed_30',
      caseId: 'case_sample_ahmed',
      dayNumber: 30,
      dueDate: addDays(startAhmed, 30),
      status: 'PENDING',
      ratings: null,
      comments: '',
      completedBy: '',
      completedAt: '',
    },
  ];
  for (const ck of sampleCheckins) {
    const { id, ...rest } = ck;
    batch.set(db.collection('onboardingCheckins').doc(id), rest, { merge: true });
  }

  // 10. Notifications for current admin user bell
  const sampleNotifs = [
    {
      id: 'notif_sample_task',
      userId: actor.uid,
      type: 'TASK_DUE',
      titleEn: 'Overdue task: Verify National ID & Licence',
      titleAr: 'مهمة متأخرة: التحقق من الرقم القومي والرخصة',
      bodyEn: 'Ahmed Hassan · New Capital Tower - Lot B',
      bodyAr: 'أحمد حسن · برج العاصمة الإدارية - قطاع B',
      route: '/onboarding',
      read: false,
      createdAt: now,
    },
    {
      id: 'notif_sample_doc',
      userId: actor.uid,
      type: 'LICENCE_EXPIRING',
      titleEn: 'Professional licence expiring in 18 days',
      titleAr: 'رخصة مهنية تنتهي خلال 18 يوماً',
      bodyEn: 'Ahmed Hassan · syndicate_licence_2026.pdf',
      bodyAr: 'أحمد حسن · syndicate_licence_2026.pdf',
      route: '/onboarding',
      read: false,
      createdAt: now,
    },
    {
      id: 'notif_sample_ck',
      userId: actor.uid,
      type: 'CHECKIN_DUE',
      titleEn: 'Probation day 30 check-in completed',
      titleAr: 'تم إكمال متابعة فترة التجربة (يوم 30)',
      bodyEn: 'Youssef Ali · Alexandria Port Expansion',
      bodyAr: 'يوسف علي · توسعة ميناء الإسكندرية',
      route: '/onboarding',
      read: false,
      createdAt: now,
    },
  ];
  for (const n of sampleNotifs) {
    const { id, ...rest } = n;
    batch.set(db.collection('notifications').doc(id), rest, { merge: true });
  }

  await batch.commit();

  await db.collection('auditLogs').add({
    actorUid: actor.uid,
    actorEmail: actor.email,
    action: 'onboarding.seed_samples',
    entityType: 'onboardingCases',
    entityId: 'sample_suite',
    before: null,
    after: {
      employees: sampleEmployees.length,
      cases: sampleCases.length,
      tasks: sampleTasks.length,
      docs: sampleDocs.length,
      contracts: sampleContracts.length,
      acks: sampleAcks.length,
      assets: sampleAssets.length,
      schedule: sampleSchedule.length,
      checkins: sampleCheckins.length,
    },
    timestamp: now,
  });

  return {
    employees: sampleEmployees.length,
    cases: sampleCases.length,
    tasks: sampleTasks.length,
    docs: sampleDocs.length,
    contracts: sampleContracts.length,
    acks: sampleAcks.length,
    assets: sampleAssets.length,
    schedule: sampleSchedule.length,
    checkins: sampleCheckins.length,
    notifications: sampleNotifs.length,
  };
}
