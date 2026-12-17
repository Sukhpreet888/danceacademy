# Original requirements: verbatim user messages

**Source:** extracted programmatically from the two Claude Code transcript files of this project (28 Nov – 16 Dec 2026). The full chat history was accessible, so nothing here is reconstructed or paraphrased.
- **Each block:** one message the user typed, with its timestamp (UTC), shown exactly as written, including typos.
- **Not included:** images the user attached (marked `[image attached]`), system-generated "session continued" summaries, and tool output.
- **Images, described from context:** the QR code image became `public/pay/batchwise-qr.jpg`, and the two logo images became `public/logo*.png` and the icons. The other images were screenshots of the app.

The first message is the **original product specification**, a multi-tenant organisation SaaS. Most of it was later **removed at the user's request** on 02 Dec ("remove the organisation system"). The product today is the teacher marketplace that grew out of the 01 Dec request. Read `IMPORTANT_DECISIONS.md` for how the requirements changed.

---

```text
--- 2026-11-28T13:06
Build a Multi-Tenant SaaS for Organisation, Batch, Student & Class Management
Act as a senior SaaS architect, product designer, full-stack developer and database engineer.
Build a production-ready, responsive SaaS platform that allows a Super Admin to manage a network of affiliate organisations. Each organisation can manage its own services, batches, students, staff, schedules, demo bookings, fees and notifications.
The application should be suitable for coaching institutes, tuition centres, skill development academies, language institutes, dance academies and other organisations that conduct classes in batches.
Do not build just a UI prototype. Build a functional application with a database, authentication, role-based access, CRUD operations, calendar management, payment tracking and notification workflows.
1. SaaS Hierarchy
The application must follow this hierarchy:
Platform
→ Super Admin
→ Affiliate Organisations
→ Organisation Staff
→ Services
→ Batches
→ Students
Each organisation operates independently within the platform.
Super Admin
The Super Admin has complete platform-level control.
Features:

* Dashboard showing total organisations, students, staff, services, batches and revenue.
* Add, edit, suspend, activate and delete organisations.
* Approve or reject affiliate organisation registrations.
* View organisation details and performance.
* Manage organisation subscription plans and platform access.
* View platform-wide demo bookings.
* View platform-wide payment statistics.
* Manage notification templates and platform settings.
* View audit logs and important system activities.
* Access an organisation's data in read-only or support mode, with proper audit logging.
* Manage platform-wide announcements.

The Super Admin should not need to manually manage every student or batch unless required for support.
Affiliate Organisation
Each organisation should have its own independent dashboard and workspace.
Organisation features:

* Manage organisation profile, logo, contact details and address.
* Manage its services.
* Create multiple batches under each service.
* Manage students enrolled in each batch.
* Manage staff and assign permissions.
* Assign staff to specific batches.
* Create class schedules and recurring classes.
* Track student attendance.
* Track fees, instalments and pending payments.
* Manage demo requests and convert demo students into enrolled students.
* Manage daily calendar and class cancellations.
* Send notifications to students.
* View organisation-level reports.

Every organisation must only be able to access its own data.
2. Organisation Services
An organisation can offer multiple services.
For example:

* Mathematics Coaching
* English Speaking
* French Language
* Python Programming
* IELTS Preparation
* Dance Classes

Each service should have:

* Service name
* Description
* Category
* Course duration
* Service image
* Pricing details
* Available batches
* Demo availability
* Active / inactive status

An organisation should be able to create, edit, archive and manage its services.
3. Batch Management
Each service can contain multiple batches.
Example:
French Language

* A1 Morning Batch
* A1 Evening Batch
* A2 Weekend Batch
* B1 Advanced Batch

Each batch should have:

* Batch name
* Associated service
* Batch description
* Start date
* End date
* Maximum student capacity
* Current student count
* Batch fee
* Fee payment structure
* Assigned staff
* Class days
* Class start and end time
* Batch location or online meeting link
* Demo availability
* Batch status

Batch status options:

* Upcoming
* Active
* Completed
* Cancelled
* Archived

The organisation should be able to create multiple batches under the same service.
A batch should support multiple staff members if required, but have a clearly designated primary instructor.
4. Staff Management
Each organisation can have multiple staff members.
Staff roles:

* Organisation Admin
* Manager
* Instructor
* Accountant
* Receptionist
* Custom role

Organisation Admin can:

* Invite staff by email or phone.
* Create and edit staff profiles.
* Assign permissions.
* Assign staff to services and batches.
* View staff schedules.
* View staff workload.
* Deactivate staff accounts.

Each staff member should have their own login and dashboard.
Staff Dashboard
When a staff member logs in, they should see:

* Their assigned batches.
* Their students.
* Their upcoming classes.
* Their daily and weekly calendar.
* Their attendance records.
* Their class cancellation options.
* Their assigned demo classes.
* Their personal schedule.

Staff should only be able to access the batches and information permitted by their role.
An instructor should not automatically have access to the fees or financial records of every student in the organisation.
5. Student Management
Each organisation should maintain its own student database.
Student profile fields:

* Student full name
* Profile photo
* Phone number
* Email
* Parent / guardian name
* Parent / guardian phone
* Address
* Date of birth
* Student ID
* Enrolment date
* Assigned service
* Assigned batch
* Assigned instructor
* Fee plan
* Total course fee
* Amount paid
* Outstanding balance
* Next payment due date
* Student status

Student status:

* Demo Requested
* Demo Scheduled
* Demo Attended
* Enrolled
* Active
* On Hold
* Completed
* Dropped

A student may enrol in more than one service or batch.
Design the database accordingly. Do not store a single batch ID directly on the student as the only enrolment relationship.
6. Demo Booking System
Create a public-facing demo booking page for every organisation.
Example URL:
`yourplatform.com/demo/organisation-name`
Visitors should be able to:

1. Select an organisation.
2. Browse available services.
3. Select a desired service.
4. View available batches.
5. Select a batch.
6. View available demo dates and time slots.
7. Enter their name, phone number and email.
8. Submit a demo booking request.

Demo booking fields:

* Student name
* Parent / guardian name, if applicable
* Phone number
* Email
* Selected service
* Selected batch
* Preferred date
* Preferred time
* Booking status
* Additional message

Booking statuses:

* Pending
* Confirmed
* Rescheduled
* Completed
* No Show
* Cancelled

After booking:

* Send a confirmation notification.
* Notify the organisation.
* Notify the assigned staff member.
* Add the demo to the organisation's calendar.
* Add it to the assigned staff member's calendar.
* Send a reminder before the demo.
* Allow organisation staff to confirm or reschedule the demo.
* Allow staff to mark the demo as attended or no-show.
* Provide an option to convert the demo booking into a student enrolment.

Prevent double-booking of staff and demo time slots.
7. Fee and Payment Management
Build a complete student fee management module.
Every student enrolment should have its own fee record.
The system should support:

* One-time course fees.
* Monthly fees.
* Quarterly fees.
* Custom instalments.
* Registration fees.
* Discounts.
* Scholarships.
* Late fees.
* Partial payments.
* Advance payments.

For every enrolment, maintain:

* Total course fee
* Discount
* Final payable amount
* Amount paid
* Outstanding balance
* Payment due dates
* Payment history

Payment status:

* Paid
* Partially Paid
* Pending
* Overdue
* Refunded

The system must calculate outstanding fees automatically.
For example:
Course fee: ₹12,000
Discount: ₹1,000
Final fee: ₹11,000
Amount paid: ₹5,000
Outstanding: ₹6,000
Create a payment ledger with:

* Payment date
* Amount
* Payment method
* Transaction reference
* Payment receipt number
* Recorded by
* Notes

Payment methods:

* Cash
* UPI
* Bank Transfer
* Card
* Other

Allow staff with appropriate permissions to record offline payments.
Generate downloadable and printable fee receipts.
Provide reports for:

* Total fees collected
* Total outstanding fees
* Overdue fees
* Collection by service
* Collection by batch
* Collection by staff
* Monthly revenue
* Student-wise payment history

Use proper financial transaction records. Do not simply overwrite the student's paid amount when a new payment is made.
8. Daily Calendar and Class Scheduling
Create a calendar system for:

* Super Admin
* Organisation
* Individual Staff
* Individual Batch

Calendar views:

* Day
* Week
* Month
* Agenda

Every batch should have a recurring class schedule.
Example:
French A1 Evening Batch
Monday, Wednesday, Friday
6:00 PM – 7:00 PM
The system should automatically generate scheduled class sessions based on the recurring schedule.
Each class session should include:

* Batch
* Service
* Assigned staff
* Date
* Start time
* End time
* Location or meeting link
* Class status

Class status:

* Scheduled
* Completed
* Cancelled
* Rescheduled

The calendar should display:

* Regular classes
* Demo classes
* Cancelled classes
* Rescheduled classes
* Staff availability
* Holidays
* Organisation events

Use different visual indicators for each event type.
9. Class Cancellation and Rescheduling
This is a critical feature.
Both organisation admins and authorised staff should be able to cancel a particular class session from their daily calendar.
For example:
An instructor has a French A1 class scheduled for 29 November 2026 at 6:00 PM.
The instructor opens the calendar and selects that class.
They should see actions:

* View Class
* Cancel This Class
* Reschedule This Class

When cancelling a class, ask for:

* Cancellation reason
* Optional message to students
* Whether a replacement class will be scheduled

Important:
Cancelling one class must NOT cancel the entire batch or its recurring schedule.
Only the selected class session should be cancelled.
The system should:

1. Update the selected class session status to Cancelled.
2. Store who cancelled it.
3. Store the cancellation date and time.
4. Store the reason.
5. Notify all enrolled students of the affected batch.
6. Notify parents or guardians if their contact details are available.
7. Notify the assigned staff member.
8. Update the organisation calendar.
9. Update the staff calendar.
10. Display the cancellation in the student dashboard.

Students should receive a notification such as:
"Dear Student, today's French A1 class scheduled for 6:00 PM on 29 November has been cancelled. Reason: Instructor unavailable. Your organisation will inform you about the replacement class."
Support notification delivery through:

* Email
* WhatsApp integration
* SMS integration
* In-app notifications

Use notification adapters so that providers can be configured later.
Do not hardcode a single messaging provider.
Rescheduling
When a class is rescheduled:

* Keep the original session record.
* Store the new session date and time.
* Notify affected students.
* Notify assigned staff.
* Update the calendar.
* Prevent schedule conflicts.

Maintain an audit trail of the original and updated schedule.
10. Automated Student Reminders
Build a reminder engine.
The organisation should be able to configure reminders for:
Class Reminders
Examples:

* 24 hours before class
* 2 hours before class
* 30 minutes before class

Send reminders only for valid scheduled classes.
Do not send class reminders for cancelled sessions.
Fee Reminders
Send automated reminders for:

* Upcoming fee due dates
* Fees due today
* Overdue fees
* Partial payments
* Instalment deadlines

Example:
"Dear Student, your monthly fee of ₹2,500 for the French A1 batch is due on 5 December. Please contact your organisation for payment details."
Allow the organisation to customise reminder templates.
Allow students to opt into or out of non-essential communication where legally required.
Support reminders through email, WhatsApp, SMS and in-app notifications.
Implement scheduled background jobs for reliable delivery.
Prevent duplicate reminders.
11. Organisation Dashboard
Create a modern dashboard with useful statistics.
Dashboard cards:

* Total Students
* Active Students
* Total Services
* Active Batches
* Total Staff
* Today's Classes
* Today's Demo Bookings
* Fees Collected This Month
* Outstanding Fees
* Upcoming Fee Due Dates

Dashboard sections:

* Today's schedule
* Upcoming classes
* Recent demo bookings
* Recent payments
* Pending fee collections
* Recently cancelled classes
* Staff activity

Allow dashboard filters by:

* Service
* Batch
* Staff
* Date range

12. Student Portal
Every student should have a login to access their own information.
Student portal features:

* View enrolled services and batches.
* View class schedule.
* View upcoming classes.
* View cancelled classes.
* View rescheduled classes.
* View fee details.
* View payment history.
* Download receipts.
* View notifications.
* View demo bookings.
* Update permitted profile information.

A student must never be able to access another student's financial or personal information.
13. Public Organisation Pages
Every affiliate organisation should have a public profile page.
Example:
`yourplatform.com/organisation/bright-academy`
Display:

* Organisation name
* Logo
* Description
* Services
* Available batches
* Batch schedules
* Demo booking button
* Contact details
* Location
* Online / offline class information

The public pages should be mobile-friendly and optimised for conversion.
14. Reports and Analytics
Provide reports for:

* Student enrolment trends
* Batch capacity and occupancy
* Service-wise student count
* Staff-wise classes
* Demo conversion rate
* Demo attendance rate
* Monthly fee collections
* Outstanding fee ageing
* Student attendance
* Cancelled classes
* Rescheduled classes

Allow export to CSV and Excel.
15. User Interface and Design
Build a premium, clean, modern SaaS interface.
Design inspiration:

* Linear
* Stripe Dashboard
* Notion
* Modern education management platforms

Use:

* Clean sidebar navigation
* Top navigation with organisation switcher
* Modern dashboard cards
* Data tables with search and filters
* Responsive calendar
* Professional typography
* Subtle shadows
* Consistent spacing
* Clear status badges
* Light theme as default
* Optional dark mode

The UI must be responsive on desktop, tablet and mobile.
Use a professional SaaS design rather than a generic admin template.
Organisation Sidebar

* Dashboard
* Services
* Batches
* Students
* Staff
* Demo Bookings
* Calendar
* Attendance
* Fees & Payments
* Notifications
* Reports
* Settings

Staff Sidebar

* My Dashboard
* My Batches
* My Students
* My Calendar
* Attendance
* Demo Classes
* Notifications

Student Sidebar

* My Dashboard
* My Classes
* My Fees
* Payment History
* Demo Bookings
* Notifications
* Profile

16. Technical Architecture
Use a modern, maintainable full-stack architecture.
Preferred stack:

* Frontend: React / Next.js with TypeScript
* Styling: Tailwind CSS
* UI components: shadcn/ui
* Backend: Next.js API routes or a structured backend service
* Database: PostgreSQL
* ORM: Prisma or Drizzle
* Authentication: Supabase Auth or a secure equivalent
* Database hosting: Supabase PostgreSQL
* File storage: Supabase Storage
* Background jobs: A reliable scheduled job system
* Email: Configurable email provider
* WhatsApp: Configurable WhatsApp Business API provider
* SMS: Configurable SMS provider

If the existing project already has a suitable stack, inspect it first and continue with the existing architecture instead of unnecessarily replacing it.
Use environment variables for all credentials.
Never expose secrets in frontend code.
17. Database Design
Create a properly normalised relational database.
At minimum, include the following entities:

* users
* organisations
* organisation_members
* roles
* permissions
* services
* batches
* batch_staff
* students
* student_guardians
* enrolments
* class_schedules
* class_sessions
* demo_bookings
* fee_plans
* fee_invoices
* invoice_items
* payments
* payment_allocations
* attendance
* notifications
* notification_templates
* notification_preferences
* audit_logs
* organisation_settings

Every organisation-owned record must have an organisation_id.
Use foreign keys, indexes, validation and appropriate database constraints.
Use soft deletion where historical records must be preserved.
Use database transactions for financial operations and important scheduling operations.
Implement proper organisation-level data isolation using PostgreSQL Row Level Security where supported.
Do not rely only on frontend filtering to secure organisation data.
18. Security and Permissions
Implement role-based access control.
Examples:

* Super Admin: platform-wide access.
* Organisation Admin: full access to their organisation.
* Manager: operational access based on permissions.
* Instructor: assigned batches and class management.
* Accountant: fee and payment management.
* Receptionist: demo bookings and student registration.
* Student: own records only.

Requirements:

* Secure authentication.
* Organisation-level data isolation.
* Server-side permission checks.
* Input validation.
* Protection against unauthorised data access.
* Audit logs for sensitive actions.
* Secure password reset.
* Session management.
* Rate limiting for public booking forms.
* No exposure of student personal or financial information.

19. Important Business Logic
Implement the following rules carefully:

1. Every organisation has its own services, batches, staff and students.
2. Every batch belongs to one service.
3. Students can have multiple enrolments.
4. Staff can be assigned to multiple batches.
5. A staff member can manage only permitted batches.
6. Each batch can have recurring class schedules.
7. Cancelling one class must not cancel the recurring schedule.
8. Cancelled classes must not trigger class reminders.
9. Students must be notified of cancellations and rescheduling.
10. Fee balances must be calculated from actual financial transactions.
11. Demo bookings must respect batch capacity and staff availability.
12. Prevent duplicate demo bookings and schedule conflicts.
13. Notifications must be queued and retried if delivery fails.
14. Do not send duplicate notifications.
15. All important actions must be recorded in audit logs.

20. Development Instructions
Before writing code:

1. Inspect the existing repository.
2. Understand the current framework and database.
3. Create a development plan.
4. Define the database schema.
5. Define the user roles and permissions.
6. Design the main navigation and dashboard layouts.
7. Identify required integrations.

Then implement the application in logical phases.
Phase 1
Authentication, Super Admin, organisations, organisation onboarding and role-based access.
Phase 2
Services, batches, staff, students and enrolments.
Phase 3
Calendar, recurring schedules, class sessions, cancellation and rescheduling.
Phase 4
Demo booking system and public organisation pages.
Phase 5
Fee management, invoices, payments and receipts.
Phase 6
Notifications, reminders and background jobs.
Phase 7
Student portal, reports, analytics and final UI polish.
Do not stop after creating static pages.
Build functional CRUD operations, database integration, validation, error handling, loading states and empty states.
Create realistic seed data for testing.
Test the following workflows end to end:

* Super Admin creates an organisation.
* Organisation creates a service.
* Organisation creates multiple batches.
* Organisation adds staff.
* Staff is assigned to a batch.
* Student is enrolled in a batch.
* Student books a demo.
* Organisation confirms the demo.
* Demo is marked attended.
* Student is converted into an enrolment.
* Organisation records a partial payment.
* Outstanding fee is calculated correctly.
* Student receives a fee reminder.
* Staff cancels a particular class.
* All students of that batch receive a cancellation notification.
* The recurring batch schedule remains unchanged.
* Staff reschedules a class.
* Students receive the updated schedule notification.

The final application should feel like a complete SaaS product that can be offered to multiple independent educational organisations.
Prioritise functionality, security, maintainability and a polished user experience.
Begin by inspecting the project and presenting the architecture and implementation plan. Then proceed to build the application, testing each phase before moving to the next.

--- 2026-11-28T14:28
commit this and push to a new GitHub repo

--- 2026-11-28T15:18
connect it to the danceacademy repository

--- 2026-11-28T15:19
deploy it to Vercel with Supabase

--- 2026-11-28T16:22
what is admin login and password

--- 2026-11-28T16:24
super admin login not working

--- 2026-11-28T17:59
correct the student enrol form in a batch.I am not able to enrol student in batch.Also from where can I update state of a particular days class as cancelled
[image attached]

--- 2026-11-28T18:25
what is the student login link

--- 2026-11-28T18:27
Give me an option to create student login credentials in the enrol student window

--- 2026-12-01T15:18
set up email so students get login details automatically

--- 2026-12-01T15:38
leave this

--- 2026-12-01T15:56
add a feature in it that it acts as a platform along with this maintenance that allows teachers to post and students connect to that post and it becomes a chatbot to connect if students have queries on the post .the app will charge 200 per month su bscription from the teacher to have 200 chat bot generated chats open.and students will pay 100 per class.both these charges will be tracked in the super admin admin window in which 30 per class per student in account of each teacher goes to the super admin and 70 to the teacher's account

--- 2026-12-01T16:30
what is the chat for students link and the teachers chat area where they see their chats

--- 2026-12-01T16:46
https://danceacademy-tau.vercel.app/classes in this add an option to post a class

--- 2026-12-01T17:33
add an option to manage student password by the teacher

--- 2026-12-01T18:22
add student credentials editing option in edit student window for teacher and allow them to see the student;+'s password

--- 2026-12-01T18:43
fix the assistant not turned on issue
[image attached]

--- 2026-12-02T14:54
remove the feature of teacher creating login password for students and let students create a login on the organisation login page

--- 2026-12-02T17:28
Add a feature for the people to become an affiliate and plan out subscription plans for teachers remove the organisation system

--- 2026-12-02T18:04
change affiliate program to 20% per teacher enrolled and subscription purchased

--- 2026-12-02T18:06
go ahead

--- 2026-12-02T18:37
is there any other way for chat bot instead of key.I would like it to be a selection of predefined questions amd there answers

--- 2026-12-03T07:50
Joining this class costs ₹100, paid once. edit the response for this as  ₹100 per class

--- 2026-12-03T09:10
Can I now have an online class meeting conducting platform in the calendar for both the teacher and the students

--- 2026-12-03T09:30
in the teacher/ owner portal change this to my posts. Also allow teachers to enrol students ib the class they add in calendar also when a new batch is created let the teacher add an option that starting from a particular date this class is held on every selected day of the week and that is reflected in the calendar
[image attached]

--- 2026-12-03T09:37
change this to show all students names as dropdowns
[image attached]

--- 2026-12-03T09:42
in the find classes allow students to post a requirement of a teacher and teachers see those posts in a sections posts by students

--- 2026-12-03T09:47
show all students on the platform in the dropdown

--- 2026-12-03T09:53
allow the students registered with the student link to the dropdown

--- 2026-12-10T11:44
add an option for teachers to add their qr to accept class payment when a students books a class and add my qr I am attaching here for teachers when they purchase their subscription when a teacher pays on qr they will receive a start subscription form in which they will upload the payment screenshot which the super admin will approve and upon approval the teacher subscription form will activate. make sure the website also manages teachers bought in by affiliates.
[image attached]

--- 2026-12-10T12:18
make the class fee QR mandatory for teachers

--- 2026-12-10T19:08
use this at the top icon on the tab in the browser
[image attached]

--- 2026-12-10T19:13
use the logo in the top-left corner too

--- 2026-12-10T19:15
[Request interrupted by user for tool use]

--- 2026-12-10T19:16
use this as app logo instead of B and use this as app name and tagline wherever applicable Nexora-tutors app
Where Tutors Meet Learners.
[image attached]

--- 2026-12-16T16:27
COMPLETE PROJECT MIGRATION, KNOWLEDGE EXTRACTION & HANDOVER
Act as a Senior Software Architect, Technical Project Manager, DevOps Engineer and Documentation Specialist.
I want to migrate this entire software project from my current Claude account to a completely new Claude account.
My project is connected to:

* GitHub – Source code and version control.
* Supabase – Database, authentication, storage and backend services.
* Vercel – Hosting and deployment.
* Claude – AI-assisted development, project discussions, debugging and modifications.

Your task is to prepare a COMPLETE PROJECT MIGRATION PACKAGE so that my new Claude account can take over development seamlessly, without losing any project knowledge, functionality, configuration or development history.
This is a migration and documentation exercise. Do not modify, delete, reset, overwrite or redeploy my existing production project.
PHASE 1: COMPLETE PROJECT DISCOVERY
First, thoroughly inspect everything available to you in the current project and conversation history.
Collect and document:

1. Project name and purpose.
2. Complete project description.
3. Business logic and objectives.
4. All features currently implemented.
5. Features partially implemented.
6. Features planned for future development.
7. All previous modifications and enhancements.
8. All bugs encountered and their resolutions.
9. Known outstanding bugs.
10. Technical decisions and reasons behind them.
11. UI/UX decisions and design preferences.
12. Previous instructions and requirements given by me.
13. Important discussions and decisions from previous Claude conversations, where accessible.
14. Any project-specific rules that must be followed during future development.

IMPORTANT:
Do not restrict your investigation to the latest conversation. Review all accessible project conversations, files, instructions, artifacts and relevant development history.
If complete chat history is inaccessible, explicitly mention this limitation. Never fabricate previous conversations or claim to have extracted information that you cannot access.
PHASE 2: GITHUB REPOSITORY EXTRACTION
Inspect the connected GitHub repository.
Document:

* Repository name and URL.
* Current branch.
* All branches.
* Latest commit hash.
* Commit history.
* Important previous commits and changes.
* Project folder structure.
* Frontend architecture.
* Backend architecture.
* Frameworks and libraries.
* Dependencies and versions.
* API integrations.
* Environment variables (names and purposes only).
* Authentication implementation.
* Authorization and role-based permissions.
* Routing structure.
* Reusable components.
* Database integration.
* Error handling.
* Build and deployment configuration.

Include Git history wherever possible.
Do not remove existing branches, commits, tags or files.
PHASE 3: COMPLETE FEATURE DOCUMENTATION
Create a comprehensive feature-by-feature document.
For EVERY feature, document:

* Feature name.
* Purpose.
* How it works.
* User journey.
* Input fields.
* Output and expected behaviour.
* Business logic.
* Database tables involved.
* APIs involved.
* User permissions.
* Dependencies on other features.
* Current implementation status.
* Known limitations.
* Related files and components.

Separate features into:
A. Fully implemented.
B. Partially implemented.
C. Under development.
D. Planned but not started.
E. Deprecated or replaced features.
Make sure the documentation captures small details too, including validation rules, calculations, notifications, filters, permissions, workflows and UI behaviour.
PHASE 4: SUPABASE MIGRATION DOCUMENTATION
Inspect the connected Supabase project wherever access permits.
Document:

1. Project URL and project reference ID.
2. Database schema.
3. All tables and columns.
4. Data types.
5. Primary and foreign keys.
6. Relationships.
7. Indexes and constraints.
8. Views and materialized views.
9. Database functions.
10. Triggers.
11. Stored procedures.
12. Row Level Security (RLS) policies.
13. Authentication configuration.
14. Storage buckets and access policies.
15. Edge Functions.
16. Database migrations.
17. Important SQL queries.
18. Seed data and reference data requirements.

Export all required database migration files and SQL scripts where possible.
IMPORTANT SECURITY REQUIREMENTS:

* Never include actual passwords, API secrets, service role keys, access tokens or private credentials in the ZIP.
* Never expose production user data unnecessarily.
* Do not execute destructive SQL commands.
* Do not reset or recreate the existing database.
* Create a safe schema and migration documentation package.
* Include instructions for connecting a new Claude account to the existing Supabase project.

PHASE 5: VERCEL DEPLOYMENT DOCUMENTATION
Inspect the connected Vercel project.
Document:

* Vercel project name.
* Connected GitHub repository.
* Production branch.
* Build command.
* Output directory.
* Framework preset.
* Root directory.
* Deployment configuration.
* Domains and custom domains.
* Environment variable NAMES (never their secret values).
* Preview and production environments.
* Deployment workflow.
* Build errors and their resolutions.
* Important deployment considerations.

Include vercel.json and other deployment configuration files wherever applicable.
Do not trigger a new production deployment.
PHASE 6: DEVELOPMENT CHANGELOG AND CONVERSATION HISTORY
This is particularly important.
Create a chronological development changelog using all accessible evidence.
For every significant change, record:

* Date, if available.
* Feature or module affected.
* What was changed.
* Why it was changed.
* Files modified.
* Database changes.
* UI changes.
* Bugs fixed.
* New functionality introduced.
* Whether the change was completed or remains pending.

Also create a document named:
CLAUDE_CONVERSATION_HANDOVER.md
This should contain all accessible important project discussions, instructions, requirements, decisions and explanations that the new Claude account needs.
Preserve original user requirements as accurately as possible.
Where exact conversations cannot be recovered, provide a clearly labelled summary instead of inventing transcripts.
PHASE 7: PENDING WORK AND DEVELOPMENT ROADMAP
Create a detailed list of:

* Unfinished features.
* Pending fixes.
* Known bugs.
* Technical debt.
* Performance improvements.
* UI improvements.
* Security improvements.
* Future feature requests.
* Dependencies and blockers.

Prioritise each item as:
P0 – Critical.
P1 – High priority.
P2 – Medium priority.
P3 – Low priority.
Include the recommended next development steps.
PHASE 8: CREATE THE MIGRATION ZIP
Create a ZIP file named:
PROJECT_COMPLETE_MIGRATION_PACKAGE.zip
Organise it in the following structure:
PROJECT_COMPLETE_MIGRATION_PACKAGE/
│
├── 00_START_HERE/
│ ├── README_MIGRATION.md
│ ├── PROJECT_OVERVIEW.md
│ ├── NEW_CLAUDE_SETUP_INSTRUCTIONS.md
│ └── PROJECT_HANDOVER_CHECKLIST.md
│
├── 01_SOURCE_CODE/
│ ├── Complete project source code
│ ├── Configuration files
│ ├── Package files
│ ├── Lock files
│ └── Required assets
│
├── 02_PROJECT_DOCUMENTATION/
│ ├── COMPLETE_PROJECT_DOCUMENTATION.md
│ ├── PROJECT_ARCHITECTURE.md
│ ├── FEATURE_DOCUMENTATION.md
│ ├── BUSINESS_LOGIC.md
│ ├── UI_UX_DOCUMENTATION.md
│ └── API_DOCUMENTATION.md
│
├── 03_CLAUDE_HISTORY/
│ ├── CLAUDE_CONVERSATION_HANDOVER.md
│ ├── DEVELOPMENT_CHANGELOG.md
│ ├── IMPORTANT_DECISIONS.md
│ └── ORIGINAL_REQUIREMENTS.md
│
├── 04_GITHUB/
│ ├── REPOSITORY_DETAILS.md
│ ├── BRANCH_DETAILS.md
│ ├── COMMIT_HISTORY.md
│ └── GIT_MIGRATION_INSTRUCTIONS.md
│
├── 05_SUPABASE/
│ ├── DATABASE_SCHEMA.md
│ ├── TABLE_RELATIONSHIPS.md
│ ├── RLS_POLICIES.sql
│ ├── DATABASE_FUNCTIONS.sql
│ ├── DATABASE_TRIGGERS.sql
│ ├── STORAGE_CONFIGURATION.md
│ └── MIGRATIONS/
│
├── 06_VERCEL/
│ ├── DEPLOYMENT_DOCUMENTATION.md
│ ├── ENVIRONMENT_VARIABLES_TEMPLATE.md
│ └── DEPLOYMENT_INSTRUCTIONS.md
│
├── 07_PENDING_WORK/
│ ├── PENDING_FEATURES.md
│ ├── KNOWN_BUGS.md
│ ├── DEVELOPMENT_ROADMAP.md
│ └── TECHNICAL_DEBT.md
│
└── 08_NEW_CLAUDE_PROMPTS/
├── MASTER_PROJECT_CONTEXT_PROMPT.md
└── CONTINUE_DEVELOPMENT_PROMPT.md
Include files only where applicable. Do not create empty files to pretend that information has been extracted.
Include the complete source code and required assets, but exclude:

* node_modules
* build output folders
* .git internals if not required (document how to retrieve the complete history)
* cache folders
* temporary files
* unnecessary generated files
* actual secrets and production credentials

Preserve the original Git repository and its commit history remotely. The new Claude account should be able to access it by connecting the same GitHub account or repository.
PHASE 9: CREATE THE MASTER CONTEXT PROMPT
Inside MASTER_PROJECT_CONTEXT_PROMPT.md, create a ready-to-use prompt for my new Claude account.
It must instruct the new Claude to:

1. Read every document in the migration package.
2. Understand the entire application before making modifications.
3. Connect to the existing GitHub repository.
4. Inspect the current code and compare it with the migration package.
5. Connect to the existing Supabase project.
6. Understand the database structure and existing production data.
7. Connect to the existing Vercel deployment.
8. Verify environment variable requirements.
9. Understand the complete development changelog.
10. Identify completed and pending features.
11. Preserve all existing functionality.
12. Continue development from the exact point where the previous Claude account stopped.

PHASE 10: QUALITY CONTROL
Before delivering the ZIP:

* Verify that the source code is complete.
* Check that important configuration files are included.
* Check that database documentation is present.
* Check that feature documentation is complete to the extent accessible.
* Check that the changelog is included.
* Check that pending work is documented.
* Check that no secrets have been accidentally included.
* Check that the ZIP can be opened.
* Generate a file inventory.
* Calculate the ZIP file size.
* Report any information you could not retrieve.

Do not claim 100% migration completeness if any components are missing.
FINAL DELIVERABLES
I expect:

1. PROJECT_COMPLETE_MIGRATION_PACKAGE.zip
2. A standalone MASTER_PROJECT_CONTEXT_PROMPT.md
3. A standalone CONTINUE_DEVELOPMENT_PROMPT.md
4. A complete file inventory.
5. A migration completeness report.
6. A list of manual actions I need to perform in my new Claude account.

IMPORTANT FINAL INSTRUCTION:
Do not stop after creating documentation. Actually create the ZIP archive and verify it.
If you cannot create the ZIP directly, provide the complete files and a working script that generates it.
Your ultimate objective is that my new Claude account should be able to continue this existing software project without requiring me to explain its architecture, features, previous changes or development decisions all over again.

```
