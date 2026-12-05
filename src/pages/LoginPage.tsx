import React, { useState } from "react";
import { supabase } from "../lib/supabase";
import { KseLogo } from "../components/KseLogo";
import { Lock, Mail, AlertCircle, ShieldCheck } from "lucide-react";

export const LoginPage: React.FC = () => {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [attempts, setAttempts] = useState(0);
  const [lockUntil, setLockUntil] = useState<number | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (lockUntil && Date.now() < lockUntil) {
      const sisaDetik = Math.ceil((lockUntil - Date.now()) / 1000);
      setErrorMsg(`Terlalu banyak percobaan gagal. Silakan tunggu ${sisaDetik} detik.`);
      return;
    }

    setLoading(true);
    try {
      let emailToLogin = identifier.trim();

      // Dukung login menggunakan username maupun email
      if (!emailToLogin.includes("@")) {
        const { data: userLookup } = await supabase
          .from("users")
          .select("email, is_active")
          .eq("username", emailToLogin)
          .maybeSingle();

        if (!userLookup) {
          throw new Error("Username atau password salah.");
        }
        if (!userLookup.is_active) {
          throw new Error("Akun Anda dinonaktifkan oleh Administrator.");
        }
        emailToLogin = userLookup.email;
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email: emailToLogin,
        password,
      });

      if (error || !data.user) {
        const nextAttempts = attempts + 1;
        setAttempts(nextAttempts);
        if (nextAttempts >= 5) {
          setLockUntil(Date.now() + 60_000); // Kunci sementara 60 detik
          throw new Error("5 kali gagal login. Akses dikunci sementara selama 60 detik.");
        }
        throw new Error("Email/username atau password tidak valid.");
      }

      // Cek apakah akun aktif di tabel users
      const { data: profile } = await supabase
        .from("users")
        .select("is_active, role")
        .eq("id", data.user.id)
        .single();

      if (!profile || !profile.is_active) {
        await supabase.auth.signOut();
        throw new Error("Akun Anda tidak aktif. Hubungi Administrator Bimbel KSE.");
      }

      await supabase.from("audit_logs").insert({
        actor_id: data.user.id,
        action_type: "LOGIN",
        description: `Login berhasil sebagai ${profile.role.toUpperCase()}`,
        user_agent: navigator.userAgent,
      });
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col justify-center px-4 py-8">
      <div className="max-w-md w-full mx-auto bg-white rounded-3xl shadow-2xl overflow-hidden">
        <div className="bg-slate-900 px-6 py-8 text-center flex flex-col items-center">
          <KseLogo size="lg" className="mb-4 shadow-lg border border-slate-700" />
          <h1 className="text-xl font-extrabold text-white tracking-wide">
            KSE TUTOR ATTENDANCE
          </h1>
          <p className="text-xs text-sky-300 mt-1">
            Smart Tutor Attendance & Monitoring System
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Karunia Smart Education
          </p>
        </div>

        <form onSubmit={handleLogin} className="p-6 space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Username atau Email
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="Masukkan username atau email"
                className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-sky-500 focus:border-sky-500 outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-sky-500 focus:border-sky-500 outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 bg-sky-600 hover:bg-sky-700 disabled:bg-slate-400 text-white font-bold rounded-xl shadow-md transition text-sm"
          >
            {loading ? "Memverifikasi..." : "Masuk ke Sistem"}
          </button>

          <div className="pt-2 flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>Dilindungi Validasi GPS 50m, Kamera Langsung & Waktu Server</span>
          </div>
        </form>
      </div>
    </div>
  );
};