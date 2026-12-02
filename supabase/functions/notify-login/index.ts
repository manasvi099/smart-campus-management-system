// supabase/functions/notify-login/index.ts
//
// Sends a "you just logged in" email over SMTP. Called from the frontend
// (AuthContext.js) right after a successful signIn. Credentials live only
// as Supabase secrets — never in frontend code.
//
// Deploy:
//   supabase functions deploy notify-login
//
// Set secrets once (replace with your real SMTP provider values —
// Gmail, Outlook/Office365, SendGrid, Mailgun, Zoho, your college mail
// server, etc. all work as long as they give you host/port/user/pass):
//   supabase secrets set SMTP_HOST=smtp.gmail.com
//   supabase secrets set SMTP_PORT=465
//   supabase secrets set SMTP_USER=your_email@gmail.com
//   supabase secrets set SMTP_PASS=your_app_password
//   supabase secrets set SMTP_FROM="Smart Campus <your_email@gmail.com>"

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
    const { email, name } = await req.json();
    if (!email) {
      return new Response(JSON.stringify({ error: "email is required" }), {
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

    const when = new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });

    await client.send({
      from,
      to: email,
      subject: "Smart Campus — New login to your account",
      content: `Hi ${name || email},\n\nWe noticed a new login to your Smart Campus account at ${when}.\n\nIf this was you, no action is needed. If you don't recognize this login, please reset your password immediately.\n\n— Smart Campus`,
      html: `<p>Hi ${name || email},</p><p>We noticed a new login to your Smart Campus account at <strong>${when}</strong>.</p><p>If this was you, no action is needed. If you don't recognize this login, please reset your password immediately.</p><p>— Smart Campus</p>`,
    });

    await client.close();

    return new Response(JSON.stringify({ success: true }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("notify-login error:", err);
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});