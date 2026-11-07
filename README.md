# Corpo Bello Admin Panel

Staff panel for Corpo Bello, an aesthetic clinic with branches in Caballito, Merlo and Moreno. It covers the appointment agenda, patient records, the sales pipeline, daily payments and clinic configuration. It shares a Supabase database with the clinic's WhatsApp bot, which lives in a separate repository.

## Stack

Next.js, React, TypeScript, Tailwind CSS, Radix UI and Supabase.

## Getting started

```bash
npm install
cp .env.local.example .env.local
npm run dev
```

Then open http://localhost:3000.

## Environment variables

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon public key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only key used to create and delete users. Never expose it to the browser. |

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run build` | Create a production build |
| `npm start` | Serve the production build |

## Database

The schema, migrations and row-level security policies are not in this repository. Access control depends on those policies, because the panel talks to Supabase directly from the browser.
