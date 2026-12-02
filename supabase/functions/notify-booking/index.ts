// supabase/functions/notify-booking/index.ts
//
// Sends a booking-confirmation email over SMTP. Called from the frontend
// (Bookings.js) right after a successful booking insert. Reuses the same
// SMTP secrets already set for notify-login.
//
// Deploy:
//   supabase functions deploy notify-booking

import { SMTPClient } from "https://deno.land/x/denomailer@1.6.0/mod.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const { email, name, room, date, time, purpose } = await req.json();
    if (!email || !room || !date || !time) {
      return new Response(JSON.stringify({ error: "email, room, date, time are required" }), {
        status: 400,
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

    const client = new SMTPClient({
      connection: {
        hostname: host,
        port,
        tls: port === 465,
        auth: { username: user, password: pass },
      },
    });

    await client.send({
      from,
      to: email,
      subject: `Smart Campus — Booking confirmed: ${room} on ${date}`,
      content: `Hi ${name || email},\n\nYour booking is confirmed:\n\nRoom: ${room}\nDate: ${date}\nTime: ${time}\nPurpose: ${purpose || "-"}\n\n— Smart Campus`,
      html: `<p>Hi ${name || email},</p><p>Your booking is confirmed:</p><ul><li><strong>Room:</strong> ${room}</li><li><strong>Date:</strong> ${date}</li><li><strong>Time:</strong> ${time}</li><li><strong>Purpose:</strong> ${purpose || "-"}</li></ul><p>— Smart Campus</p>`,
    });

    await client.close();

    return new Response(JSON.stringify({ success: true }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("notify-booking error:", err);
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});