# Smart Campus Cloud Management Platform

An AI-driven platform to manage campus resources — rooms, bookings, and
occupancy predictions — from a single dashboard. Built as a university
project for Parul University.

## Overview

Smart Campus gives faculty and staff a real-time view of every classroom,
lab, seminar hall, and auditorium on campus — who's using what, when, and
how efficiently — along with an AI assistant (RoomGenie) that can suggest
and book rooms directly from a chat interface.

## Tech Stack

- **Frontend:** React (Create React App), React Router
- **Backend:** Supabase (PostgreSQL database + Auth + Row Level Security)
- **Auth:** Email/password login, restricted to `@paruluniversity.ac.in`
  addresses only (enforced at the database level via a Postgres trigger,
  not just in the UI)
- **Hosting:** Vercel

## Features

- **Secure login/signup** — only Parul University email addresses can
  create an account; enforced server-side, not just client-side
- **Rooms & Resources** — live inventory of every room with type,
  capacity, status, and amenities; searchable and filterable
- **Bookings** — book a room with automatic conflict detection and a
  database-level uniqueness rule that prevents double-booking the same
  room for the same date and time slot
- **RoomGenie** — an in-app assistant that can check room availability,
  book rooms, cancel bookings, and answer questions about campus space,
  all through natural language chat
- **AI Predictions** — utilization estimates per booking, comparing
  attendees against actual room capacity, with recommendations
  (e.g. "consider a smaller room")
- **Insights dashboard** — charts and stats on overall room utilization,
  most-booked rooms, and usage trends over time

## Architecture

This project uses Supabase as a Backend-as-a-Service: the React frontend
talks directly to a managed PostgreSQL database through Supabase's client
library. Security is enforced at the database layer using:

- **Row Level Security (RLS)** policies on every table, so only
  authenticated users can read or write data
- A **Postgres trigger** on `auth.users` that rejects any signup where
  the email doesn't end in `@paruluniversity.ac.in`, so the restriction
  can't be bypassed even by calling the API directly
- A **unique constraint** on bookings (room + date + time) to prevent
  race-condition double-bookings
- A **profiles table**, auto-created for every user via trigger, ready
  for role-based features (student/faculty/admin) going forward

## Run Locally

1. **Clone and install dependencies**
   ```bash
   git clone <your-repo-url>
   cd my-app
   npm install
   ```

2. **Set up environment variables**

   Create a `.env` file in the project root (this file is git-ignored and
   must never be committed):
   ```
   REACT_APP_SUPABASE_URL=your_supabase_project_url
   REACT_APP_SUPABASE_KEY=your_supabase_publishable_key
   ```
   Get both values from your Supabase project dashboard under
   **Project Settings → API**. Use the **publishable** (anon) key here —
   never the service role key, which must stay server-side only.

3. **Run the database setup** (see [Database Setup](#database-setup)
   below) once, in a fresh Supabase project.

4. **Deploy the Supabase Edge Functions** (used for RoomGenie chat and
   email notifications):
   ```bash
   supabase functions deploy chat-ai
   supabase functions deploy notify-booking
   supabase functions deploy notify-login
   supabase functions deploy notify-today-bookings
   supabase secrets set SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
   ```

5. **Start the app**
   ```bash
   npm start
   ```
   Opens at [http://localhost:3000](http://localhost:3000).

## Database Setup

The full schema, security policies, and auth restrictions are defined in
SQL and run once through the Supabase SQL Editor. This includes:
- `rooms` and `bookings` tables
- `profiles` table with auto-creation trigger
- RLS policies restricting all access to authenticated users
- The university-email-only signup trigger

## Future Improvements

- Real ML-based occupancy prediction model (currently rule-based, using
  attendees vs. room capacity)
- Calendar/timetable integration so bookings can't clash with existing
  class schedules
- More granular roles beyond `user` / `super_admin` (e.g. separate
  faculty and student permissions)
- Automated tests for booking conflict logic and auth restrictions