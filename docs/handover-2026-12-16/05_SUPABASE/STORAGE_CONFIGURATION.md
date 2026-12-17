# Storage configuration

## What production uses
- **No Supabase Storage bucket is used by this app.** `STORAGE_PROVIDER=database`: uploaded files go into the Postgres table `batchwise.stored_files` as `bytea`.
- **The only bucket in the project is `archflow-files`.** It belongs to a different app of the user's. **Don't touch it.**

| Kind | Key pattern | Stored by | Served at | Who can read |
|---|---|---|---|---|
| Public image (QR codes, profile images) | `img/YYYY/MM/<24 hex>.<png/jpg/webp/gif>` | `storage.put()` | `/api/files/img/...` | Anyone (immutable cache) |
| Payment proof (screenshot) | `proof/YYYY/MM/<24 hex>.<ext>` | `putPrivate()`, **always in the DB** with `uploadedById` | `/api/files/proof/...` | Uploader, payee teacher (class fee), Super Admin. Anyone else gets 404. `no-store`. |
| Static brand assets | `public/logo*.png`, `public/pay/batchwise-qr.jpg` (platform UPI QR), `public/pay/demo-qr.svg` | git | `/logo.png`, `/pay/...` | Public |

- **Limits:** 2 MB per file. Only PNG, JPEG, WebP and GIF are accepted, detected from the file bytes. 60 uploads per hour per user.
- **Code:** `src/server/storage.ts`, `src/app/api/upload/route.ts`, `src/app/api/files/[...path]/route.ts`.

## Alternatives already in the code
- **`STORAGE_PROVIDER=local`:** writes to `./storage/uploads` (dev only; Vercel's file system is temporary).
- **`STORAGE_PROVIDER=supabase`:** public images go to the Supabase Storage bucket named by `SUPABASE_STORAGE_BUCKET` (default `uploads`). It uses `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, server-side only. Payment proofs would **still** go to the DB.
- **Switching:** if you ever switch, create a public bucket, add the three env vars in Vercel, and redeploy. Existing `/api/files/img/...` URLs keep working because they are read from the DB.

## Supabase Auth
Not used. The app has its own auth (bcrypt plus the `bw_session` cookie). Supabase Auth settings (providers, SMTP, URL config) have no effect on this app.

## Edge Functions
None (`list_edge_functions` returns empty).
