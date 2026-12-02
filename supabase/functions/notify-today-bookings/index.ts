// supabase/functions/notify-today-bookings/index.ts
//
// Runs once a day (via a Supabase Cron Schedule — see setup notes below).
// Finds every booking whose date is TODAY, looks up the email of whoever
// made that booking, and sends them a "your booking is today" reminder.
//
// Deploy:
//   supabase functions deploy notify-today-bookings
//
// Set secrets once (same SMTP secrets as notify-booking / notify-login —
// skip this if already set):
//   supabase secrets set SMTP_HOST=smtp.gmail.com
//   supabase secrets set SMTP_PORT=465
//   supabase secrets set SMTP_USER=your_email@gmail.com
//   supabase secrets set SMTP_PASS=your_app_password
//   supabase secrets set SMTP_FROM="Smart Campus <your_email@gmail.com>"
//
// This function also needs the service role key so it can read every
// booking + profile regardless of who is "logged in":
//   supabase secrets set SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
//   supabase secrets set SUPABASE_URL=https://YOUR_PROJECT.supabase.co
//
// ---- Schedule it to run daily (pick ONE option) ----
//
// Option A — Supabase Dashboard (easiest):
//   Dashboard → Edge Functions → notify-today-bookings → "Add schedule"
//   → cron expression "0 3 * * *" (this is UTC; 3:00 UTC = 8:30 AM IST)
//   → runs every day automatically.
//
// Option B — SQL (pg_cron + pg_net), run once in the SQL editor:
//   select cron.schedule(
//     'notify-today-bookings-daily',
//     '0 3 * * *',
//     $$
//     select net.http_post(
//       url := 'https://YOUR_PROJECT.supabase.co/functions/v1/notify-today-bookings',
//       headers := jsonb_build_object(
//         'Content-Type', 'application/json',
//         'Authorization', 'Bearer YOUR_SERVICE_ROLE_KEY'
//       )
//     );
//     $$
//   );

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SMTPClient } from "https://deno.land/x/denomailer@1.6.0/mod.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(JSON.stringify({ error: "SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not configured" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const host = Deno.env.get("SMTP_HOST");
    const port = Number(Deno.env.get("SMTP_PORT") || "465");
    const user = Deno.env.get("SMTP_USER");
    const pass = Deno.env.get("SMTP_PASS");
    const from = Deno.env.get("SMTP_FROM") || user;

    if (!host || !user || !pass) {
      return new Response(JSON.stringify({ error: "SMTP secrets not configured" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);
    const today = todayStr();

    const { data: bookings, error: bookingsError } = await supabaseAdmin
      .from("bookings")
      .select("id, room, date, time, purpose, user_id")
      .eq("date", today);

    if (bookingsError) throw bookingsError;

    if (!bookings || bookings.length === 0) {
      return new Response(JSON.stringify({ success: true, sent: 0, message: "No bookings today." }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const userIds = [...new Set(bookings.map((b) => b.user_id).filter(Boolean))];
    const { data: profiles, error: profilesError } = await supabaseAdmin
      .from("profiles")
      .select("id, email, full_name")
      .in("id", userIds);

    if (profilesError) throw profilesError;

    const profileById = {};
    (profiles || []).forEach((p) => { profileById[p.id] = p; });

    const client = new SMTPClient({
      connection: {
        hostname: host,
        port,
        tls: port === 465,
        auth: { username: user, password: pass },
      },
    });

    let sent = 0;
    const failures = [];

    for (const b of bookings) {
      const profile = profileById[b.user_id];
      if (!profile?.email) continue;

      try {
        await client.send({
          from,
          to: profile.email,
          subject: `Smart Campus — Reminder: your booking is today (${b.room})`,
          content: `Hi ${profile.full_name || profile.email},\n\nAaje tamaru booking che:\n\nRoom: ${b.room}\nDate: ${b.date}\nTime: ${b.time}\nPurpose: ${b.purpose || "-"}\nBooking ID: ${b.id}\n\n— Smart Campus`,
          html: `<p>Hi ${profile.full_name || profile.email},</p><p><strong>Aaje tamaru booking che</strong> — here are the details:</p><ul><li><strong>Room:</strong> ${b.room}</li><li><strong>Date:</strong> ${b.date}</li><li><strong>Time:</strong> ${b.time}</li><li><strong>Purpose:</strong> ${b.purpose || "-"}</li><li><strong>Booking ID:</strong> ${b.id}</li></ul><p>— Smart Campus</p>`,
        });
        sent++;
      } catch (err) {
        console.error(`notify-today-bookings: failed for ${profile.email}:`, err);
        failures.push({ bookingId: b.id, email: profile.email, error: String(err) });
      }
    }

    await client.close();

    return new Response(JSON.stringify({ success: true, sent, total: bookings.length, failures }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("notify-today-bookings error:", err);
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});