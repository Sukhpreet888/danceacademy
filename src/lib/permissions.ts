// Permission catalogue & system role templates. Shared by server (checks) and client (UI gating).
export const PERMISSIONS = {
  "org.settings": { group: "Organisation", label: "Manage organisation profile & settings" },
  "services.view": { group: "Catalogue", label: "View services" },
  "services.manage": { group: "Catalogue", label: "Create & edit services" },
  "batches.view_all": { group: "Catalogue", label: "View all batches (not only assigned)" },
  "batches.manage": { group: "Catalogue", label: "Create & edit batches and schedules" },
  "students.view_all": { group: "Students", label: "View all students (not only own batches)" },
  "students.manage": { group: "Students", label: "Register & edit students, enrolments" },
  "students.logins": { group: "Students", label: "Create student portal logins & set passwords" },
  "staff.view": { group: "Staff", label: "View staff directory & workload" },
  "staff.manage": { group: "Staff", label: "Invite staff, assign roles & permissions" },
  "sessions.manage_all": { group: "Classes", label: "Cancel / reschedule any class" },
  "sessions.manage_own": { group: "Classes", label: "Cancel / reschedule own classes" },
  "attendance.mark": { group: "Classes", label: "Mark attendance for own classes" },
  "attendance.view_all": { group: "Classes", label: "View & mark attendance for all classes" },
  "calendar.manage": { group: "Classes", label: "Manage holidays & organisation events" },
  "demos.view_all": { group: "Demos", label: "View all demo bookings" },
  "demos.manage": { group: "Demos", label: "Confirm, reschedule & convert demos" },
  "fees.view": { group: "Finance", label: "View fees, invoices & payments" },
  "fees.manage": { group: "Finance", label: "Record payments & edit fee plans" },
  "fees.refund": { group: "Finance", label: "Issue refunds & void payments" },
  "notifications.send": { group: "Communication", label: "Send notifications & announcements" },
  "notifications.templates": { group: "Communication", label: "Edit reminder templates & rules" },
  "reports.view": { group: "Insights", label: "View reports & export data" },
  "audit.view": { group: "Insights", label: "View audit log" },
} as const;

export type PermissionKey = keyof typeof PERMISSIONS;
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as PermissionKey[];

export const SYSTEM_ROLES: Record<string, { name: string; description: string; permissions: PermissionKey[] }> = {
  ORG_ADMIN: { name: "Organisation Admin", description: "Full access to the organisation", permissions: ALL_PERMISSIONS },
  MANAGER: {
    name: "Manager",
    description: "Day-to-day operations",
    permissions: [
      "services.view", "services.manage", "batches.view_all", "batches.manage", "students.view_all", "students.manage", "students.logins",
      "staff.view", "sessions.manage_all", "attendance.mark", "attendance.view_all", "calendar.manage",
      "demos.view_all", "demos.manage", "fees.view", "notifications.send", "reports.view",
    ],
  },
  INSTRUCTOR: {
    name: "Instructor",
    description: "Teaches assigned batches",
    permissions: ["services.view", "sessions.manage_own", "attendance.mark", "students.logins"],
  },
  ACCOUNTANT: {
    name: "Accountant",
    description: "Fees & payments",
    permissions: ["services.view", "batches.view_all", "students.view_all", "fees.view", "fees.manage", "fees.refund", "reports.view"],
  },
  RECEPTIONIST: {
    name: "Receptionist",
    description: "Front desk: demos & registrations",
    permissions: ["services.view", "batches.view_all", "students.view_all", "students.manage", "students.logins", "demos.view_all", "demos.manage", "fees.view"],
  },
};
