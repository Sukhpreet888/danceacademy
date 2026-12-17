# UI / UX

## Visual system
- **Styling:** Tailwind CSS 3 with shadcn-style primitives in `src/components/ui/*` (button, card, dialog, dropdown, input, table, badge, avatar). Icons come from lucide-react and toasts from sonner.
- **Brand:**
  - Nexora Tutors logo: `public/logo.png` at 128 px and `public/logo-512.png`. The browser-tab icon is the transparent variant (`src/app/icon.png`, `favicon.ico`).
  - The apple-icon is a dark tile.
  - The tagline "Where Tutors Meet Learners." appears as a pill on the home hero, in the home page `<title>`, and as the headline of the auth side panel.
- **Layout:** public pages use `PublicHeader` (`src/components/market/public-header.tsx`). Signed-in areas use `AppShell` (`src/components/app/shell.tsx`), which has a sidebar with the logo, role navigation (`src/server/web/nav.ts`) and a notification bell.
- **Forms:** a generic `Form` component (`src/components/app/form.tsx`) with field types, including `proof` (screenshot upload) and image uploads (`image-upload.tsx`).
- **States:** shared empty, loading and error components (`src/components/app/states.tsx`); `admin/loading.tsx` and `admin/error.tsx`.
- **Currency:** ₹ everywhere in the UI.

## Navigation by role
| Role | Menu |
|---|---|
| Teacher ("Teaching") | Dashboard · My posts · Calendar · Student chats · Posts by students · Earnings & billing · Profile · Browse classes |
| Student ("Learning") | My classes & chats · Calendar · My requirements · Find classes |
| Affiliate | Referrals & earnings · Browse classes |
| Super Admin ("Platform Admin") | Teachers & earnings (`/admin`, tabs: Payment approvals, Teachers, Class fees, Subscriptions, Payouts) · Affiliates · Audit logs · Settings & jobs |

## Key UX decisions the user asked for or approved
- **Labels:** the teacher menu says "My posts", not "My classes" (03 Dec).
- **Fee wording:** the automatic fee answer reads "₹100 per class." (03 Dec).
- **Add a student:** a dropdown of **every** student on the platform, the teacher's own students first, with masked emails and a filter box when there are more than 12 (03 Dec). It first listed only the teacher's own students; the user then asked for all students on the platform.
- **Timetable picker:** weekday chips, the first class date, a time, a number of weeks and a length. It fills the calendar automatically (03 Dec).
- **Teacher dashboard banners:**
  - Red "Required" banner when there is no QR.
  - "Start subscription" banner.
  - Pending fee-proof banner.
- **Admin landing tab:** opens on "Payment approvals" when proofs are waiting.
- **Payment screen:** QR image, amount, payee name, copyable UPI ID, an "Open a UPI app" deep link on phones, a screenshot upload and an optional UPI reference.
- **Video:** the Jitsi room opens in a new tab with the display name filled in.

## Public pages
`/` (hero with logo and tagline, for teachers and students) · `/classes` (browse, plus "Post a class" and "Post a requirement" buttons) · `/classes/[id]` (details, Common questions, Join/Pay, Chat) · `/pricing` · `/affiliates`.
