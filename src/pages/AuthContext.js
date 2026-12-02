// AuthContext.js
import { createContext, useContext, useState, useEffect } from "react";
import { supabase } from "./supabase";

const AuthContext = createContext(null);

// Only these accounts get the super_admin role. Everyone else who logs in
// is a regular "user" — case-insensitive match against the login email.
const SUPER_ADMIN_EMAILS = [
  "2505112070009@paruluniversity.ac.in", // Nakrani Manasvi
  "2505112070004@paruluniversity.ac.in", // Bheda Krupa
  "2505112070025@paruluniversity.ac.in", // Deepak Kumar
  "2505112070001@paruluniversity.ac.in", // Prof. Ashutosh Solanki
].map((e) => e.toLowerCase());

export function AuthProvider({ children }) {
  const [session, setSession] = useState(undefined); // undefined = still loading
  const [profile, setProfile] = useState(null); // { full_name, role, email }
  const [profileLoading, setProfileLoading] = useState(true);

  const loadProfile = async (user) => {
    if (!user) {
      setProfile(null);
      setProfileLoading(false);
      return;
    }
    setProfileLoading(true);
    let { data, error } = await supabase
      .from("profiles")
      .select("full_name, role, email")
      .eq("id", user.id)
      .maybeSingle();

    // If no profile row exists yet (older account created before this
    // feature existed), create one on the fly instead of showing email.
    // IMPORTANT: never invent a "name" from the email/roll-number — leave
    // full_name blank so the Topbar prompts the person to set a real name
    // instead of silently displaying their email ID as if it were one.
    if (!error && !data) {
      const fallbackName = user.user_metadata?.full_name || "";
      const fallbackRole = SUPER_ADMIN_EMAILS.includes((user.email || "").toLowerCase())
        ? "super_admin"
        : "user";
      const { data: created } = await supabase
        .from("profiles")
        .upsert({ id: user.id, email: user.email, full_name: fallbackName, role: fallbackRole })
        .select("full_name, role, email")
        .single();
      data = created;
    }

    if (!error) setProfile(data);
    setProfileLoading(false);
  };

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      loadProfile(data.session?.user);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
      loadProfile(newSession?.user);
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  const signIn = async (email, password) => {
    const result = await supabase.auth.signInWithPassword({ email, password });
    if (!result.error) {
      // Fire-and-forget login-notification email — never blocks the login
      // flow and never surfaces its own errors to the user.
      supabase.functions
        .invoke("notify-login", { body: { email } })
        .catch((err) => console.warn("Login-notification email failed:", err));
    }
    return result;
  };

  // name is optional — passed from the Sign Up form so we can store it
  // in auth user_metadata; a DB trigger copies it into the profiles table.
  const signUp = (email, password, name) =>
    supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: name || email.split("@")[0] } },
    });

  const signOut = () => supabase.auth.signOut();

  const resetPassword = (email) =>
    supabase.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin + "/login",
    });

  // Lets a logged-in user (or an admin later) update their display name.
  const updateName = async (newName) => {
    if (!session?.user) return { error: new Error("Not logged in") };
    const { error } = await supabase
      .from("profiles")
      .update({ full_name: newName })
      .eq("id", session.user.id);
    if (!error) setProfile((p) => ({ ...p, full_name: newName }));
    return { error };
  };

  return (
    <AuthContext.Provider
      value={{
        session,
        signIn,
        signUp,
        signOut,
        resetPassword,
        profile,
        profileLoading,
        updateName,
        refreshProfile: () => loadProfile(session?.user),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}