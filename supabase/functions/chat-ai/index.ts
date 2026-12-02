// supabase/functions/chat-ai/index.ts
//
// General-purpose AI chatbot backend. Takes the conversation history from
// the frontend (RoomGenie.js) and forwards it to Groq's chat completion API
// (genuinely free tier, no credit card required — Gemini's free tier was
// reduced to 0 in Dec 2025, so we use Groq instead).
//
// The Groq API key lives ONLY as a Supabase secret — never in the
// frontend/browser code.
//
// Deploy:
//   supabase functions deploy chat-ai
//
// Set the secret once (get a FREE key from https://console.groq.com/keys
// — no credit card needed):
//   supabase secrets set GROQ_API_KEY=gsk_your_real_key_here

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const { messages } = await req.json();
    // messages = [{ role: "user" | "assistant", content: "..." }, ...]

    if (!Array.isArray(messages) || messages.length === 0) {
      return new Response(JSON.stringify({ error: "messages array is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const apiKey = Deno.env.get("GROQ_API_KEY");
    const model = Deno.env.get("GROQ_MODEL") || "llama-3.3-70b-versatile";

    if (!apiKey) {
      return new Response(JSON.stringify({ error: "GROQ_API_KEY secret not configured" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const systemPrompt = {
      role: "system",
      content:
        "You are a helpful, friendly general-purpose assistant embedded in the Smart Campus app. " +
        "You can answer ANY question the user asks — general knowledge, explanations, advice, " +
        "small talk, etc. — not just questions about rooms or bookings. Keep answers clear and " +
        "reasonably concise unless the user asks for more detail.",
    };

    // Groq's API is OpenAI-compatible: same "messages" role/content shape.
    const groqRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [systemPrompt, ...messages],
        temperature: 0.7,
        max_tokens: 800,
      }),
    });

    if (!groqRes.ok) {
      const errText = await groqRes.text();
      console.error("Groq error:", errText);
      return new Response(JSON.stringify({ error: "AI provider error", details: errText }), {
        status: 502,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const data = await groqRes.json();
    const reply = data?.choices?.[0]?.message?.content?.trim() || "Sorry, I couldn't come up with a reply.";

    return new Response(JSON.stringify({ reply }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("chat-ai error:", err);
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});