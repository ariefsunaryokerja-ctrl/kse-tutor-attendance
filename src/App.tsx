// src/App.tsx
import React, { useEffect, useState } from "react";
import { supabase } from "./lib/supabase";
import { LoginPage } from "./pages/LoginPage";
import { TutorPortal } from "./pages/tutor/TutorPortal";
import { AdminPortal } from "./pages/admin/AdminPortal";

export default function App() {
  const [session, setSession] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const loadProfile = async (userId: string) => {
    const { data } = await supabase.from("users").select("*").eq("id", userId).single();
    setProfile(data);
    setLoading(false);
  };

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      if (session?.user) loadProfile(session.user.id);
      else setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      if (session?.user) loadProfile(session.user.id);
      else {
        setProfile(null);
        setLoading(false);
      }
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center text-sm">
        Memuat KSE TUTOR ATTENDANCE...
      </div>
    );
  }

  if (!session || !profile) return <LoginPage />;
  if (profile.role === "admin") return <AdminPortal userProfile={profile} />;
  return <TutorPortal userProfile={profile} />;
}