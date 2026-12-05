import React, { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import { calculateDistanceMeters, getCurrentGpsPosition, GpsReading } from "../../lib/geo";
import { KseLogo } from "../../components/KseLogo";
import { SelfieCamera } from "../../components/SelfieCamera";
import {
  Home,
  Calendar,
  Camera,
  History,
  User,
  MapPin,
  CheckCircle2,
  Clock,
  AlertTriangle,
  LogOut,
  Navigation,
} from "lucide-react";

interface TutorPortalProps {
  userProfile: any;
}

export const TutorPortal: React.FC<TutorPortalProps> = ({ userProfile }) => {
  const [activeTab, setActiveTab] = useState<"beranda" | "jadwal" | "absensi" | "riwayat" | "profil">("beranda");
  const [todaySessions, setTodaySessions] = useState<any[]>([]);
  const [attendanceMap, setAttendanceMap] = useState<Record<string, any>>({});
  const [allHistory, setAllHistory] = useState<any[]>([]);
  const [kseLocation, setKseLocation] = useState<any>(null);
  const [selectedSession, setSelectedSession] = useState<any>(null);

  // State Proses Absensi GPS + Selfie
  const [gpsReading, setGpsReading] = useState<GpsReading | null>(null);
  const [distanceMeters, setDistanceMeters] = useState<number | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [selfieImage, setSelfieImage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitFeedback, setSubmitFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const todayStr = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });

  const loadTutorData = async () => {
    const [{ data: loc }, { data: sessions }, { data: records }] = await Promise.all([
      supabase.from("locations").select("*").eq("is_active", true).limit(1).single(),
      supabase
        .from("teaching_sessions")
        .select("*")
        .eq("tutor_id", userProfile.id)
        .eq("session_date", todayStr)
        .order("session_number", { ascending: true }),
      supabase
        .from("attendance_records")
        .select("*, teaching_sessions(session_date, session_number, start_time, subject_or_class)")
        .eq("tutor_id", userProfile.id)
        .order("server_checkin_time", { ascending: false })
        .limit(50),
    ]);

    if (loc) setKseLocation(loc);
    if (sessions) setTodaySessions(sessions);
    if (records) {
      setAllHistory(records);
      const map: Record<string, any> = {};
      records.forEach((r) => {
        map[r.session_id] = r;
      });
      setAttendanceMap(map);
    }
  };

  useEffect(() => {
    loadTutorData();
  }, [userProfile.id]);

  const startSessionCheckin = async (session: any) => {
    setSelectedSession(session);
    setSelfieImage(null);
    setSubmitFeedback(null);
    setActiveTab("absensi");
    await verifyGpsLocation();
  };

  const verifyGpsLocation = async () => {
    setGpsLoading(true);
    setGpsError(null);
    setGpsReading(null);
    setDistanceMeters(null);
    try {
      const pos = await getCurrentGpsPosition();
      setGpsReading(pos);
      if (kseLocation) {
        const dist = calculateDistanceMeters(
          pos.latitude,
          pos.longitude,
          kseLocation.latitude,
          kseLocation.longitude
        );
        setDistanceMeters(dist);
      }
    } catch (err: any) {
      setGpsError(err.message);
    } finally {
      setGpsLoading(false);
    }
  };

  const handleSubmitAttendance = async () => {
    if (!selectedSession || !gpsReading || !selfieImage) return;
    setSubmitting(true);
    setSubmitFeedback(null);
    try {
      const { data, error } = await supabase.functions.invoke("submit-attendance", {
        body: {
          session_id: selectedSession.id,
          latitude: gpsReading.latitude,
          longitude: gpsReading.longitude,
          accuracy: gpsReading.accuracy,
          selfie_base64: selfieImage,
          device_fingerprint: navigator.userAgent,
        },
      });

      if (error) throw new Error(error.message);
      if (!data?.success) throw new Error(data?.error || "Gagal menyimpan absensi.");

      setSubmitFeedback({ type: "ok", text: data.message });
      await loadTutorData();
      setTimeout(() => {
        setSelectedSession(null);
        setActiveTab("beranda");
      }, 1800);
    } catch (err: any) {
      setSubmitFeedback({ type: "err", text: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    await supabase.from("audit_logs").insert({
      actor_id: userProfile.id,
      action_type: "LOGOUT",
      description: "Tutor logout dari aplikasi",
    });
    await supabase.auth.signOut();
  };

  const isInsideRadius =
    distanceMeters !== null &&
    kseLocation &&
    distanceMeters <= kseLocation.radius_meters &&
    gpsReading &&
    gpsReading.accuracy <= (kseLocation.max_gps_accuracy_meters || 50);

  return (
    <div className="min-h-screen bg-slate-50 pb-24 max-w-lg mx-auto border-x border-slate-200">
      {/* Header Atas */}
      <header className="bg-slate-900 text-white px-4 py-4 flex items-center justify-between sticky top-0 z-20 shadow">
        <div className="flex items-center gap-3">
          <KseLogo size="sm" />
          <div>
            <p className="text-xs text-sky-300 font-semibold">KSE TUTOR ATTENDANCE</p>
            <h1 className="text-sm font-bold truncate max-w-[190px]">{userProfile.full_name}</h1>
          </div>
        </div>
        <button
          onClick={handleLogout}
          className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300"
          title="Keluar"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </header>

      {/* TAB 1: BERANDA */}
      {activeTab === "beranda" && (
        <main className="p-4 space-y-4">
          <div className="bg-gradient-to-r from-sky-600 to-blue-700 rounded-2xl p-4 text-white shadow">
            <p className="text-xs opacity-90">Tanggal Hari Ini (WIB)</p>
            <p className="text-lg font-extrabold mt-0.5">{todayStr}</p>
            <div className="mt-3 pt-3 border-t border-white/20 flex justify-between text-xs">
              <span>Total Sesi Hari Ini: <b>{todaySessions.length} Sesi</b></span>
              <span>Selesai Absen: <b>{Object.keys(attendanceMap).filter((sid) => todaySessions.some((s) => s.id === sid)).length} Sesi</b></span>
            </div>
          </div>

          <h2 className="text-sm font-bold text-slate-800">Jadwal Mengajar & Status Absensi</h2>

          {todaySessions.length === 0 ? (
            <div className="bg-white p-6 rounded-2xl border border-slate-200 text-center text-sm text-slate-500">
              Tidak ada sesi mengajar yang dijadwalkan untuk Anda hari ini.
            </div>
          ) : (
            <div className="space-y-3">
              {todaySessions.map((sesi) => {
                const record = attendanceMap[sesi.id];
                return (
                  <div
                    key={sesi.id}
                    className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="text-xs font-extrabold px-2.5 py-1 rounded-lg bg-slate-900 text-white">
                          SESI {sesi.session_number}
                        </span>
                        <span className="ml-2 text-xs text-slate-500">
                          {sesi.subject_or_class || "Kelas Bimbel KSE"}
                        </span>
                      </div>
                      <span className="text-sm font-bold text-slate-800">
                        {sesi.start_time.slice(0, 5)} WIB
                      </span>
                    </div>

                    {record ? (
                      <div
                        className={`p-3 rounded-xl text-xs flex items-center justify-between ${
                          record.status === "tepat_waktu"
                            ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                            : "bg-amber-50 text-amber-800 border border-amber-200"
                        }`}
                      >
                        <div className="flex items-center gap-2 font-semibold">
                          <CheckCircle2 className="w-4 h-4" />
                          <span>
                            {record.status === "tepat_waktu"
                              ? "Status: Tepat Waktu"
                              : `Status: Terlambat (${record.late_minutes} menit)`}
                          </span>
                        </div>
                        <span>
                          Absen:{" "}
                          {new Date(record.server_checkin_time).toLocaleTimeString("id-ID", {
                            hour: "2-digit",
                            minute: "2-digit",
                            timeZone: "Asia/Jakarta",
                          })}
                        </span>
                      </div>
                    ) : sesi.status !== "dijadwalkan" ? (
                      <div className="p-2.5 rounded-xl bg-slate-100 text-slate-600 text-xs font-medium">
                        Status Jadwal: {sesi.status.toUpperCase()}
                      </div>
                    ) : (
                      <button
                        onClick={() => startSessionCheckin(sesi)}
                        className="w-full py-3 bg-sky-600 hover:bg-sky-700 text-white font-bold rounded-xl text-sm flex items-center justify-center gap-2 shadow-sm"
                      >
                        <Camera className="w-4 h-4" /> Absensi Masuk Sesi {sesi.session_number}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </main>
      )}

      {/* TAB 2: JADWAL */}
      {activeTab === "jadwal" && (
        <main className="p-4 space-y-3">
          <h2 className="text-base font-bold text-slate-800">Daftar Sesi Hari Ini ({todayStr})</h2>
          {todaySessions.map((s) => (
            <div key={s.id} className="bg-white p-4 rounded-xl border border-slate-200 flex justify-between items-center">
              <div>
                <p className="font-bold text-sm text-slate-900">Sesi {s.session_number} — {s.start_time.slice(0, 5)} WIB</p>
                <p className="text-xs text-slate-500">{s.subject_or_class || "Reguler"}</p>
              </div>
              <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-sky-50 text-sky-700">
                {s.status}
              </span>
            </div>
          ))}
        </main>
      )}

      {/* TAB 3: ABSENSI (GPS 50m + SELFIE KAMERA DEPAN) */}
      {activeTab === "absensi" && (
        <main className="p-4 space-y-4">
          <h2 className="text-base font-bold text-slate-900">
            {selectedSession
              ? `Absensi Sesi ${selectedSession.session_number} (Jadwal ${selectedSession.start_time.slice(0, 5)})`
              : "Pilih Sesi di Beranda untuk Absensi"}
          </h2>

          {!selectedSession ? (
            <div className="bg-white p-5 rounded-2xl border border-slate-200 text-sm text-slate-600 space-y-3">
              <p>Silakan pilih sesi mengajar Anda pada halaman Beranda terlebih dahulu.</p>
              <button
                onClick={() => setActiveTab("beranda")}
                className="px-4 py-2 bg-sky-600 text-white rounded-xl text-xs font-bold"
              >
                Ke Beranda
              </button>
            </div>
          ) : (
            <>
              {/* Langkah 1: Validasi Lokasi GPS 50m */}
              <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                    <MapPin className="w-4 h-4 text-sky-600" /> 1. Verifikasi Lokasi GPS (Radius 50m)
                  </h3>
                  <button
                    onClick={verifyGpsLocation}
                    disabled={gpsLoading}
                    className="text-xs font-semibold text-sky-600 flex items-center gap-1"
                  >
                    <Navigation className="w-3.5 h-3.5" /> {gpsLoading ? "Mencari..." : "Refresh GPS"}
                  </button>
                </div>

                {gpsError && (
                  <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                    {gpsError}
                  </div>
                )}

                {gpsReading && distanceMeters !== null && (
                  <div
                    className={`p-3 rounded-xl text-xs space-y-1 border ${
                      isInsideRadius
                        ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                        : "bg-red-50 border-red-200 text-red-800"
                    }`}
                  >
                    <p className="font-bold">
                      {isInsideRadius
                        ? "Lokasi Valid: Anda berada di dalam area Bimbel KSE."
                        : "Di Luar Area: Anda berada di luar radius 50 meter."}
                    </p>
                    <p>Jarak dari Bimbel KSE: <b>{Math.round(distanceMeters)} meter</b> (Batas: {kseLocation?.radius_meters || 50}m)</p>
                    <p>Akurasi GPS: ±{Math.round(gpsReading.accuracy)} meter</p>
                  </div>
                )}
              </div>

              {/* Langkah 2: Kamera Depan Selfie (Hanya terbuka jika GPS valid) */}
              {isInsideRadius && (
                <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-3">
                  <h3 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                    <Camera className="w-4 h-4 text-sky-600" /> 2. Foto Selfie Langsung
                  </h3>
                  <SelfieCamera
                    capturedImage={selfieImage}
                    onCapture={(img) => setSelfieImage(img)}
                    onRetake={() => setSelfieImage(null)}
                  />
                </div>
              )}

              {submitFeedback && (
                <div
                  className={`p-3.5 rounded-xl text-xs font-semibold ${
                    submitFeedback.type === "ok"
                      ? "bg-emerald-100 text-emerald-900"
                      : "bg-red-100 text-red-900"
                  }`}
                >
                  {submitFeedback.text}
                </div>
              )}

              {isInsideRadius && selfieImage && (
                <button
                  onClick={handleSubmitAttendance}
                  disabled={submitting}
                  className="w-full py-4 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-400 text-white font-extrabold rounded-2xl shadow-lg text-sm"
                >
                  {submitting ? "Mengirim ke Server KSE..." : "Kirim Absensi Sekarang"}
                </button>
              )}
            </>
          )}
        </main>
      )}

      {/* TAB 4: RIWAYAT */}
      {activeTab === "riwayat" && (
        <main className="p-4 space-y-3">
          <h2 className="text-base font-bold text-slate-800">Riwayat & Rekap Pribadi</h2>
          {allHistory.map((item) => (
            <div key={item.id} className="bg-white p-3.5 rounded-xl border border-slate-200 flex justify-between items-center text-xs">
              <div>
                <p className="font-bold text-slate-900">
                  {item.teaching_sessions?.session_date} • Sesi {item.teaching_sessions?.session_number}
                </p>
                <p className="text-slate-500 mt-0.5">
                  Jadwal {item.teaching_sessions?.start_time?.slice(0, 5)} | Absen{" "}
                  {new Date(item.server_checkin_time).toLocaleTimeString("id-ID", {
                    hour: "2-digit",
                    minute: "2-digit",
                    timeZone: "Asia/Jakarta",
                  })}
                </p>
              </div>
              <span
                className={`px-2.5 py-1 rounded-full font-bold ${
                  item.status === "tepat_waktu"
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-amber-100 text-amber-800"
                }`}
              >
                {item.status === "tepat_waktu" ? "Tepat Waktu" : `+${item.late_minutes} mnt`}
              </span>
            </div>
          ))}
        </main>
      )}

      {/* TAB 5: PROFIL */}
      {activeTab === "profil" && (
        <main className="p-4 space-y-4">
          <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-2 text-sm">
            <h2 className="font-bold text-slate-900 text-base">Profil Tutor</h2>
            <p><span className="text-slate-500">Nama:</span> <b>{userProfile.full_name}</b></p>
            <p><span className="text-slate-500">Username:</span> {userProfile.username}</p>
            <p><span className="text-slate-500">Email:</span> {userProfile.email}</p>
            <p><span className="text-slate-500">Role:</span> Tutor Bimbel KSE</p>
          </div>
        </main>
      )}

      {/* Bottom Navigation Bar Mobile-First */}
      <nav className="fixed bottom-0 inset-x-0 max-w-lg mx-auto bg-white border-t border-slate-200 grid grid-cols-5 py-2 z-30">
        {[
          { id: "beranda", label: "Beranda", icon: Home },
          { id: "jadwal", label: "Jadwal", icon: Calendar },
          { id: "absensi", label: "Absensi", icon: Camera },
          { id: "riwayat", label: "Riwayat", icon: History },
          { id: "profil", label: "Profil", icon: User },
        ].map((nav) => {
          const Icon = nav.icon;
          const active = activeTab === nav.id;
          return (
            <button
              key={nav.id}
              onClick={() => setActiveTab(nav.id as any)}
              className={`flex flex-col items-center justify-center gap-1 py-1 text-[11px] font-semibold ${
                active ? "text-sky-600" : "text-slate-500"
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{nav.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};