# WE Ice Cream Truck

Production full-stack catering, booking, fleet dispatch, and AI concierge platform for **WE Ice Cream Truck LLC** across Massachusetts & Greater Boston.

- **Live Website:** [https://weicecreamtruck.com](https://weicecreamtruck.com)
- **Repository:** [https://github.com/Saad2003Mouad/we_ice_cream_truck](https://github.com/Saad2003Mouad/we_ice_cream_truck)

![Next.js](https://img.shields.io/badge/Next.js-16-black?style=flat&logo=next.js)
![React](https://img.shields.io/badge/React-19-20232A?style=flat&logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat&logo=typescript)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=flat&logo=tailwindcss)
![Prisma](https://img.shields.io/badge/Prisma-7-2D3748?style=flat&logo=prisma)
![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL-3ECF8E?style=flat&logo=supabase)

---

## Key Capabilities

### Customer Booking & Self-Service Portal
- **13 Catering Packages (`$210`–`$970` + Custom Events):** Classic Ice Cream Trucks (`$270`–`$970`), Sprinter Vans (`$210`–`$845`), and Custom Event quotes (`200+` guests).
- **Road-Distance Pricing Engine:** Server-side real driving mileage calculated via OSRM / OpenStreetMap road routing from **Boston, MA 02108** at **`$2.00` per driving mile** from mile 1 (`0` free miles). Supports Single-Location, Sequential (`+$50`), and Simultaneous 2-Vehicle (`+$200`) routing.
- **Email OTP Checkout Verification:** Secure 6-digit one-time verification codes stored with expiry and brute-force attempt locking (`5` attempts), plus strict 24-hour advance booking validation (`America/New_York`).
- **Customer Portal (`/portal`):** Password and OTP login for customers to track reservations, modify time/address, or cancel up to **48 hours** before the event start time.
- **AI Concierge:** Context-aware bilingual chat assistant synchronized with live database packages, driving distance routing, and Massachusetts service rules.

### Admin Dashboard & Operations (`/admin`)
- **Role-Based Access Control (RBAC):** Fine-grained permissions for `OWNER`, `ADMIN`, `DISPATCHER`, `SUPPORT`, and `DRIVER` accounts enforced by Next.js middleware (`src/proxy.ts`) and API route guards.
- **Fleet & Availability Management:** Vehicle tracking, maintenance scheduling, `AvailabilityBlock` blackout ranges, and automated capacity checks across `CONFIRMED`, `PENDING_REVIEW`, and `PENDING_PAYMENT` states.
- **Google Calendar Two-Way Sync:** OAuth integration automatically pushes `CONFIRMED` events, updates edited bookings, and removes cancelled bookings in `America/New_York` time.
- **Automated Email & Cron Workflows:** Branded transactional emails (`nodemailer` SMTP) for OTPs, booking confirmations, pending review notifications, owner alerts, 24-hour dispatch reminders (`/api/cron/reminders`), auto-completion & 24-hour post-event Google Review invites (`/api/cron/auto-complete`).

### PWA, SEO, GEO & AEO
- **Installable Web App (PWA):** Custom `site.webmanifest`, Service Worker (`public/sw.js`), and cross-browser install controls (`src/components/shared/PwaInstallControl.tsx`).
- **Structured Data & AI Discovery:** `LocalBusiness` / `IceCreamShop`, `WebSite`, `OfferCatalog`, `Service`, `FAQPage`, `BlogPosting`, and `BreadcrumbList` JSON-LD schemas alongside `/sitemap.xml`, `/image-sitemap.xml`, `/robots.txt`, `/llms.txt`, and `/llms-full.txt`.

---

## Project Structure

```text
we_ice_cream_truck/
├── prisma/
│   ├── schema.prisma          # PostgreSQL / Supabase relational schema
│   └── seed.js                # CLI-only idempotent production catalog & owner seed
├── public/
│   ├── images/                # Local optimized visual assets
│   ├── llms.txt               # Structured LLM / AI engine overview
│   ├── llms-full.txt          # Complete catalog & policy reference for AI search
│   ├── site.webmanifest       # PWA manifest + app icons
│   └── sw.js                  # Service worker (offline cache for safe public routes)
├── scripts/
│   └── seed-settings.ts       # Syncs default business settings via Prisma
├── src/
│   ├── proxy.ts               # Edge auth & security guard for /admin and /portal
│   ├── app/
│   │   ├── admin/             # Admin dashboard pages
│   │   ├── api/               # REST & webhook endpoints (bookings, otp, cron, ai, admin)
│   │   ├── blog/              # Event stories & dynamic MDX/Markdown articles
│   │   ├── book/              # Interactive multi-step quote & OTP booking flow
│   │   ├── cities/            # Massachusetts city/town local landing pages
│   │   ├── menu/              # Ice cream novelty catalog & item detail pages
│   │   ├── occasions/         # Event category pages (birthdays, corporate, etc.)
│   │   ├── packages/          # Catering packages comparison & pricing FAQs
│   │   └── portal/            # Customer reservation portal
│   ├── components/            # Modular UI, layout, map, quote & PWA components
│   ├── data/                  # Static novelty menu definitions
│   └── lib/                   # Auth, RBAC, OTP guard, OSRM routing, pricing, SEO, email & AI
├── .env.local.example         # Environment variable template (safe to commit)
├── next.config.ts             # Security headers (CSP/HSTS) & Supabase image remotePatterns
└── vercel.json                # Cron schedule configuration
```

---

## Local Development Setup

### Prerequisites
- **Node.js 20+** and **npm**
- **PostgreSQL / Supabase** database (`DATABASE_URL` & `DIRECT_URL`)
- **SMTP Credentials** (Google Workspace / Gmail App Password)

### Installation

```bash
git clone https://github.com/Saad2003Mouad/we_ice_cream_truck.git
cd we_ice_cream_truck
npm install
```

Create `.env.local` from the template:

```bash
cp .env.local.example .env.local
```

Populate `.env.local`, then push schema and run CLI seed (database is never re-seeded automatically at app startup):

```bash
npx prisma generate
npx prisma db push
ADMIN_SEED_PASSWORD="your-secure-owner-password" node prisma/seed.js
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## Production Deployment (Vercel)

1. Connect `Saad2003Mouad/we_ice_cream_truck` (`main`) to Vercel.
2. Add all production keys from `.env.local.example` under **Project Settings -> Environment Variables** (`NEXT_PUBLIC_SITE_URL="https://weicecreamtruck.com"`, `GOOGLE_REDIRECT_URI="https://weicecreamtruck.com/api/auth/google/callback"`, Supabase URLs, `NEXTAUTH_SECRET`, `CRON_SECRET`, `SMTP_*`, AI keys, MapTiler key, and `RECAPTCHA_API_KEY`).
3. Ensure Vercel Cron is active (`vercel.json`) to run `/api/cron/auto-complete` and `/api/cron/reminders` with `Authorization: Bearer $CRON_SECRET`.
4. After deployment, connect Google Calendar once from `/admin/settings` and link GitHub **About** website URL to `https://weicecreamtruck.com`.
