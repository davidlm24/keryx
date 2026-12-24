// The GERAR's Supabase project (owner 2026-11-18, "a mesa do culto"): its
// URL and its public key are PUBLIC by design (the GERAR's own web pages ship
// them); every protection is the GERAR's RLS. Never a secret key here.
//
// The key is one of two generations, and both work until the owner turns the
// old one off in the GERAR's Supabase: the publishable key (sb_publishable_…)
// or the anon key before it (a JWT of role anon), which Supabase retires in
// early 2027. Anything else, a secret key above all, leaves the GERAR off here.
//
// To change it, put the GERAR's publishable key in ANON_DEFAULT and run
// `node --test electron/gerarLink.test.cjs` before any build. KERYX_GERAR_URL /
// KERYX_GERAR_ANON_KEY in the shell override both values (a test GERAR).

const URL_DEFAULT = "https://iafvcxnpkvwbpxppzgjn.supabase.co";
const ANON_DEFAULT = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImlhZnZjeG5wa3Z3YnB4cHB6Z2puIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODEwMzE4OTAsImV4cCI6MjA5NjYwNzg5MH0.Jz6RQJ6tFARJLj38s_3Ovj_oO4X2OJcvnHVgGVTKafQ";

// Which public key this is: "publishable", "anon" (the JWT before it) or ""
// for what must never be used (sb_secret_…, a service_role JWT). The new key's
// shape is Supabase's own (22 characters, "_", 8 more), read whole so a paste
// cut short or doubled never gets into a build.
function publicKeyKind(key) {
    const value = String(key || "");
    if (/^sb_publishable_[A-Za-z0-9_-]{22}_[A-Za-z0-9_-]{8}$/.test(value)) return "publishable";
    const parts = value.split(".");
    if (parts.length !== 3) return "";
    try {
        return JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")).role === "anon" ? "anon" : "";
    } catch {
        return "";
    }
}

function gerarConfig(env = process.env) {
    const url = String(env.KERYX_GERAR_URL || URL_DEFAULT).trim().replace(/\/+$/, "");
    const anonKey = String(env.KERYX_GERAR_ANON_KEY || ANON_DEFAULT).trim();
    const configured = /^https:\/\/[^\s/]+$/.test(url) && publicKeyKind(anonKey) !== "";
    return {
        configured,
        url,
        anonKey,
        // The Edge Function that trades a one-time code for this computer's
        // device session (GERAR's supabase/functions/keryx-link).
        linkUrl: configured ? `${url}/functions/v1/keryx-link` : "",
    };
}

module.exports = { gerarConfig, publicKeyKind };
