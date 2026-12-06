import React, { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import { KseLogo } from "../../components/KseLogo";
import { exportReportToExcel, exportReportToPdf, ReportRow, ReportSummary } from "../../lib/exportReports";
import {
  LayoutDashboard,
  Users,
  CalendarPlus,
  Eye,
  FileSpreadsheet,
  Settings,
  LogOut,
  Plus,
  Copy,
  Trash2,
  KeyRound,
  Download,
  MapPin,
} from "lucide-react";

export const AdminPortal: React.FC<{ userProfile: any }> = ({ userProfile }) => {
  const [tab, setTab] = useState<"dashboard" | "tutors" | "jadwal" | "monitoring" | "laporan" | "pengaturan">("dashboard");
  const [selectedDate, setSelectedDate] = useState(
    new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" })
  );

  // Data Master
  const [tutors, setTutors] = useState<any[]>([]);
  const [sessions, setSessions] = useState<any[]>([]);
  const [attendances, setAttendances] = useState<any[]>([]);
  const [locationCfg, setLocationCfg] = useState<any>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  // Form Tambah Tutor
  const [newTutor, setNewTutor] = useState({
    full_name: "",
    username: "",
    email: "",
    password: "",
    phone_number: "",
  });

  // Form Tambah Jadwal Harian
  const [newSession, setNewSession] = useState({
    tutor_id: "",
    session_number: 1,
    start_time: "08:00",
    subject_or_class: "",
    status: "dijadwalkan",
    jenjang: "SD",
  });

  // Preview Selfie Privat (Signed URL)
  const [selectedAttendanceDetail, setSelectedAttendanceDetail] = useState<any>(null);
  const [signedSelfieUrl, setSignedSelfieUrl] = useState<string | null>(null);

  // Filter Laporan
  const [reportScope, setReportScope] = useState<"all" | string>("all");
  const [reportStartDate, setReportStartDate] = useState(selectedDate);
  const [reportEndDate, setReportEndDate] = useState(selectedDate);

  const fetchAllAdminData = async () => {
    const [{ data: tutorList }, { data: sessionList }, { data: attList }, { data: loc }, { data: logs }] =
      await Promise.all([
        supabase.from("users").select("*, tutor_profiles(*)").eq("role", "tutor").order("full_name"),
        supabase
          .from("teaching_sessions")
          .select("*, users!teaching_sessions_tutor_id_fkey(full_name, username)")
          .eq("session_date", selectedDate)
          .order("start_time"),
        supabase
          .from("attendance_records")
          .select("*, users!attendance_records_tutor_id_fkey(full_name), teaching_sessions!inner(session_date, session_number, start_time)")
          .eq("teaching_sessions.session_date", selectedDate),
        supabase.from("locations").select("*").eq("is_active", true).limit(1).single(),
        supabase.from("audit_logs").select("*").order("created_at", { ascending: false }).limit(30),
      ]);

    if (tutorList) setTutors(tutorList);
    if (sessionList) setSessions(sessionList);
    if (attList) setAttendances(attList);
    if (loc) setLocationCfg(loc);
    if (logs) setAuditLogs(logs);
  };

  useEffect(() => {
    fetchAllAdminData();
  }, [selectedDate]);

  // Real-time subscription agar dashboard terbarui otomatis saat tutor absen
  useEffect(() => {
    const channel = supabase
      .channel("kse-attendance-realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "attendance_records" },
        () => fetchAllAdminData()
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [selectedDate]);

  // Tambah Akun Tutor
  const handleCreateTutor = async (e: React.FormEvent) => {
    e.preventDefault();
    const { data, error } = await supabase.functions.invoke("admin-tutor-manager", {
      body: { action: "CREATE_TUTOR", ...newTutor },
    });
    if (error || !data?.success) {
      alert(data?.error || error?.message || "Gagal menambah tutor");
      return;
    }
    alert("Akun tutor berhasil dibuat.");
    setNewTutor({ full_name: "", username: "", email: "", password: "", phone_number: "" });
    fetchAllAdminData();
  };

  // Reset Password Tutor
  const handleResetPassword = async (tutorId: string, tutorName: string) => {
    const newPass = prompt(`Masukkan password baru untuk ${tutorName} (minimal 6 karakter):`);
    if (!newPass || newPass.length < 6) return;
    const { data, error } = await supabase.functions.invoke("admin-tutor-manager", {
      body: { action: "RESET_PASSWORD", target_user_id: tutorId, new_password: newPass },
    });
    if (error || !data?.success) {
      alert("Gagal mereset password.");
    } else {
      alert(`Password ${tutorName} berhasil direset.`);
    }
  };

  // Toggle Aktif/Nonaktif Tutor
  const handleToggleActiveTutor = async (tutor: any) => {
    await supabase.from("users").update({ is_active: !tutor.is_active }).eq("id", tutor.id);
    await supabase.from("audit_logs").insert({
      actor_id: userProfile.id,
      action_type: "ACCOUNT_UPDATE",
      target_id: tutor.id,
      description: `Mengubah status aktif ${tutor.full_name} menjadi ${!tutor.is_active}`,
    });
    fetchAllAdminData();
  };

  // Tambah Sesi Mengajar Harian
  const handleAddSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSession.tutor_id) return alert("Pilih tutor terlebih dahulu.");
    const { error } = await supabase.from("teaching_sessions").insert({
      tutor_id: newSession.tutor_id,
      session_date: selectedDate,
      session_number: Number(newSession.session_number),
      start_time: newSession.start_time,
      subject_or_class: newSession.subject_or_class,
      status: newSession.status,
      jenjang: newSession.jenjang || "SD",
      created_by: userProfile.id,
    });
    if (error) return alert(`Gagal menambah jadwal: ${error.message}`);
    await supabase.from("audit_logs").insert({
      actor_id: userProfile.id,
      action_type: "SCHEDULE_CREATE",
      description: `Menambahkan Sesi ${newSession.session_number} (${newSession.start_time}) tanggal ${selectedDate}`,
    });
    fetchAllAdminData();
  };

  // Salin Jadwal Hari Sebelumnya (Dengan Konfirmasi Administrator)
  const handleCopyPreviousDaySchedule = async () => {
    const prevDateObj = new Date(selectedDate);
    prevDateObj.setDate(prevDateObj.getDate() - 1);
    const prevDateStr = prevDateObj.toISOString().slice(0, 10);

    const { data: prevSessions } = await supabase
      .from("teaching_sessions")
      .select("*")
      .eq("session_date", prevDateStr);

    if (!prevSessions || prevSessions.length === 0) {
      return alert(`Tidak ada jadwal pada tanggal ${prevDateStr} untuk disalin.`);
    }

    const ok = confirm(
      `Konfirmasi Administrator: Salin ${prevSessions.length} sesi jadwal dari tanggal ${prevDateStr} ke tanggal ${selectedDate}?`
    );
    if (!ok) return;

    const payload = prevSessions.map((s) => ({
      tutor_id: s.tutor_id,
      session_date: selectedDate,
      session_number: s.session_number,
      start_time: s.start_time,
      subject_or_class: s.subject_or_class,
      status: s.status,
      jenjang: s.jenjang || "SD",
      created_by: userProfile.id,
    }));

    const { error } = await supabase.from("teaching_sessions").insert(payload);
    if (error) return alert(`Gagal menyalin jadwal: ${error.message}`);

    await supabase.from("audit_logs").insert({
      actor_id: userProfile.id,
      action_type: "SCHEDULE_COPY",
      description: `Menyalin ${payload.length} sesi dari ${prevDateStr} ke ${selectedDate}`,
    });
    fetchAllAdminData();
  };

  // Hapus Sesi yang Belum Diabsen
  const handleDeleteSession = async (sessionId: string) => {
    const hasAtt = attendances.some((a) => a.session_id === sessionId);
    if (hasAtt) {
      return alert("Sesi yang sudah memiliki catatan absensi tidak dapat dihapus.");
    }
    await supabase.from("teaching_sessions").delete().eq("id", sessionId);
    fetchAllAdminData();
  };

  // Lihat Selfie dari Private Bucket
  const openAttendanceDetail = async (att: any) => {
    setSelectedAttendanceDetail(att);
    setSignedSelfieUrl(null);
    const { data } = await supabase.storage
      .from("tutor-selfies")
      .createSignedUrl(att.selfie_storage_path, 300); // Berlaku 5 menit
    if (data?.signedUrl) setSignedSelfieUrl(data.signedUrl);
  };

  // Simpan Pengaturan Lokasi & Radius 50m
  const handleSaveLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!locationCfg) return;
    const { error } = await supabase
      .from("locations")
      .update({
        name: locationCfg.name,
        latitude: Number(locationCfg.latitude),
        longitude: Number(locationCfg.longitude),
        radius_meters: Number(locationCfg.radius_meters),
        updated_by: userProfile.id,
        updated_at: new Date().toISOString(),
      })
      .eq("id", locationCfg.id);

    if (error) return alert(error.message);
    await supabase.from("audit_logs").insert({
      actor_id: userProfile.id,
      action_type: "LOCATION_UPDATE",
      description: `Update lokasi KSE (${locationCfg.latitude}, ${locationCfg.longitude}) radius ${locationCfg.radius_meters}m`,
    });
    alert("Lokasi resmi & radius absensi berhasil diperbarui.");
  };

  // Generate Laporan & Export Excel / PDF
  const handleGenerateExport = async (format: "excel" | "pdf") => {
    let query = supabase
      .from("teaching_sessions")
      .select("*, users!teaching_sessions_tutor_id_fkey(full_name), attendance_records(*)")
      .gte("session_date", reportStartDate)
      .lte("session_date", reportEndDate)
      .order("session_date", { ascending: true });

    if (reportScope !== "all") {
      query = query.eq("tutor_id", reportScope);
    }

    const { data: rangeSessions } = await query;
    if (!rangeSessions) return;

    let totalTerjadwal = 0;
    let totalHadir = 0;
    let totalTepatWaktu = 0;
    let totalTerlambat = 0;
    let totalTidakHadir = 0;
    let totalIzinSakitLibur = 0;
    let sumLateMinutes = 0;

    const rows: ReportRow[] = rangeSessions.map((s: any) => {
      const att = s.attendance_records?.[0];
      if (s.status === "dijadwalkan") {
        totalTerjadwal++;
        if (att) {
          totalHadir++;
          if (att.status === "tepat_waktu") totalTepatWaktu++;
          if (att.status === "terlambat") {
            totalTerlambat++;
            sumLateMinutes += att.late_minutes || 0;
          }
        } else {
          totalTidakHadir++;
        }
      } else {
        totalIzinSakitLibur++;
      }

      return {
        tutor_name: s.users?.full_name || "-",
        session_date: s.session_date,
        session_number: s.session_number,
        start_time: s.start_time.slice(0, 5),
        checkin_time: att
          ? new Date(att.server_checkin_time).toLocaleTimeString("id-ID", {
              hour: "2-digit",
              minute: "2-digit",
              timeZone: "Asia/Jakarta",
            })
          : "-",
        status_label: att
          ? att.status === "tepat_waktu"
            ? "Tepat Waktu"
            : "Terlambat"
          : s.status === "dijadwalkan"
          ? "Tidak Hadir"
          : s.status.toUpperCase(),
        late_minutes: att?.late_minutes || 0,
        notes: s.jenjang || att?.correction_reason || s.notes || "-",
      };
    });

    // Rumus wajib terpisah
    const persentaseKehadiran = totalTerjadwal > 0 ? (totalHadir / totalTerjadwal) * 100 : 0;
    const persentaseKetepatanWaktu = totalHadir > 0 ? (totalTepatWaktu / totalHadir) * 100 : 0;
    const rataRataKeterlambatan = totalTerlambat > 0 ? sumLateMinutes / totalTerlambat : 0;

    const summary: ReportSummary = {
      periode: `${reportStartDate} s/d ${reportEndDate}`,
      scopeLabel:
        reportScope === "all"
          ? "Seluruh Tutor Bimbel KSE"
          : tutors.find((t) => t.id === reportScope)?.full_name || "Tutor",
      totalSesiTerjadwal: totalTerjadwal,
      totalHadir,
      totalTepatWaktu,
      totalTerlambat,
      totalTidakHadir,
      totalIzinSakitLibur,
      rataRataKeterlambatan,
      persentaseKehadiran,
      persentaseKetepatanWaktu,
    };

    if (format === "excel") {
      await exportReportToExcel(rows, summary);
    } else {
      await exportReportToPdf(rows, summary);
    }
  };

  // Metrik Dashboard Harian
  const scheduledToday = sessions.filter((s) => s.status === "dijadwalkan");
  const liburToday = sessions.filter((s) => s.status !== "dijadwalkan");
  const tepatWaktuCount = attendances.filter((a) => a.status === "tepat_waktu").length;
  const terlambatCount = attendances.filter((a) => a.status === "terlambat").length;

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col">
      {/* Top Navbar */}
      <header className="bg-slate-900 text-white px-4 lg:px-8 py-3.5 flex items-center justify-between shadow">
        <div className="flex items-center gap-3">
          <KseLogo size="sm" />
          <div>
            <h1 className="text-sm lg:text-base font-extrabold tracking-wide">
              KSE TUTOR ATTENDANCE — ADMIN PANEL
            </h1>
            <p className="text-[11px] text-sky-300">Karunia Smart Education</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="bg-slate-800 text-white text-xs px-3 py-2 rounded-xl border border-slate-700"
          />
          <button
            onClick={() => supabase.auth.signOut()}
            className="p-2 rounded-xl bg-slate-800 hover:bg-red-600 text-white transition"
            title="Logout"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Menu Navigasi 6 Halaman Utama Admin */}
      <nav className="bg-white border-b border-slate-200 px-4 lg:px-8 flex gap-2 overflow-x-auto">
        {[
          { id: "dashboard", label: "1. Dashboard", icon: LayoutDashboard },
          { id: "tutors", label: "2. Data Tutor", icon: Users },
          { id: "jadwal", label: "3. Jadwal Harian", icon: CalendarPlus },
          { id: "monitoring", label: "4. Monitoring Absensi", icon: Eye },
          { id: "laporan", label: "5. Laporan", icon: FileSpreadsheet },
          { id: "pengaturan", label: "6. Pengaturan", icon: Settings },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              onClick={() => setTab(item.id as any)}
              className={`py-3.5 px-3 text-xs font-bold flex items-center gap-1.5 border-b-2 whitespace-nowrap ${
                tab === item.id
                  ? "border-sky-600 text-sky-600"
                  : "border-transparent text-slate-600 hover:text-slate-900"
              }`}
            >
              <Icon className="w-4 h-4" />
              {item.label}
            </button>
          );
        })}
      </nav>

      <main className="p-4 lg:p-8 max-w-7xl w-full mx-auto space-y-6">
        {/* 1. DASHBOARD ADMINISTRATOR */}
        {tab === "dashboard" && (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="bg-white p-4 rounded-2xl border border-slate-200">
                <p className="text-xs text-slate-500">Total Tutor Aktif</p>
                <p className="text-2xl font-extrabold text-slate-900 mt-1">
                  {tutors.filter((t) => t.is_active).length}
                </p>
              </div>
              <div className="bg-white p-4 rounded-2xl border border-slate-200">
                <p className="text-xs text-slate-500">Sesi Dijadwalkan ({selectedDate})</p>
                <p className="text-2xl font-extrabold text-sky-600 mt-1">{scheduledToday.length}</p>
              </div>
              <div className="bg-white p-4 rounded-2xl border border-slate-200">
                <p className="text-xs text-slate-500">Sesi Sudah Diabsen</p>
                <p className="text-2xl font-extrabold text-emerald-600 mt-1">{attendances.length}</p>
              </div>
              <div className="bg-white p-4 rounded-2xl border border-slate-200">
                <p className="text-xs text-slate-500">Sesi Belum Diabsen</p>
                <p className="text-2xl font-extrabold text-amber-600 mt-1">
                  {Math.max(0, scheduledToday.length - attendances.length)}
                </p>
              </div>
              <div className="bg-white p-4 rounded-2xl border border-slate-200">
                <p className="text-xs text-slate-500">Sesi Tepat Waktu</p>
                <p className="text-2xl font-extrabold text-emerald-700 mt-1">{tepatWaktuCount}</p>
              </div>
              <div className="bg-white p-4 rounded-2xl border border-slate-200">
                <p className="text-xs text-slate-500">Sesi Terlambat</p>
                <p className="text-2xl font-extrabold text-red-600 mt-1">{terlambatCount}</p>
              </div>
              <div className="bg-white p-4 rounded-2xl border border-slate-200">
                <p className="text-xs text-slate-500">Tutor Libur / Izin / Sakit</p>
                <p className="text-2xl font-extrabold text-slate-600 mt-1">{liburToday.length}</p>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex justify-between items-center">
                <h2 className="font-bold text-sm text-slate-900">
                  Rekap Real-Time Kehadiran Sesi ({selectedDate})
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="p-3.5">Nama Tutor</th>
                      <th className="p-3.5">Sesi</th>
                      <th className="p-3.5">Jadwal</th>
                      <th className="p-3.5">Jam Absensi</th>
                      <th className="p-3.5">Status</th>
                      <th className="p-3.5">Keterlambatan</th>
                      <th className="p-3.5">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sessions.map((s) => {
                      const att = attendances.find((a) => a.session_id === s.id);
                      return (
                        <tr key={s.id} className="hover:bg-slate-50">
                          <td className="p-3.5 font-bold text-slate-900">{s.users?.full_name}</td>
                          <td className="p-3.5">Sesi {s.session_number}</td>
                          <td className="p-3.5">{s.start_time.slice(0, 5)} WIB</td>
                          <td className="p-3.5">
                            {att
                              ? new Date(att.server_checkin_time).toLocaleTimeString("id-ID", {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                  timeZone: "Asia/Jakarta",
                                })
                              : "-"}
                          </td>
                          <td className="p-3.5">
                            {att ? (
                              <span
                                className={`px-2 py-1 rounded-full font-bold ${
                                  att.status === "tepat_waktu"
                                    ? "bg-emerald-100 text-emerald-800"
                                    : "bg-amber-100 text-amber-800"
                                }`}
                              >
                                {att.status === "tepat_waktu" ? "Tepat Waktu" : "Terlambat"}
                              </span>
                            ) : (
                              <span className="px-2 py-1 rounded-full bg-slate-100 text-slate-600">
                                {s.status === "dijadwalkan" ? "Belum Absensi" : s.status.toUpperCase()}
                              </span>
                            )}
                          </td>
                          <td className="p-3.5">{att ? `${att.late_minutes} menit` : "-"}</td>
                          <td className="p-3.5">
                            {att && (
                              <button
                                onClick={() => openAttendanceDetail(att)}
                                className="text-sky-600 font-bold hover:underline"
                              >
                                Lihat Selfie & GPS
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {/* 2. DATA TUTOR */}
        {tab === "tutors" && (
          <div className="grid md:grid-cols-3 gap-6">
            <form onSubmit={handleCreateTutor} className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3 h-fit">
              <h2 className="font-bold text-sm text-slate-900">Tambah Akun Tutor Baru</h2>
              <input
                required
                placeholder="Nama Lengkap Tutor"
                value={newTutor.full_name}
                onChange={(e) => setNewTutor({ ...newTutor, full_name: e.target.value })}
                className="w-full p-2.5 rounded-xl border text-xs"
              />
              <input
                required
                placeholder="Username Login"
                value={newTutor.username}
                onChange={(e) => setNewTutor({ ...newTutor, username: e.target.value })}
                className="w-full p-2.5 rounded-xl border text-xs"
              />
              <input
                required
                type="email"
                placeholder="Email Tutor"
                value={newTutor.email}
                onChange={(e) => setNewTutor({ ...newTutor, email: e.target.value })}
                className="w-full p-2.5 rounded-xl border text-xs"
              />
              <input
                required
                type="password"
                placeholder="Password Awal (min 6 karakter)"
                value={newTutor.password}
                onChange={(e) => setNewTutor({ ...newTutor, password: e.target.value })}
                className="w-full p-2.5 rounded-xl border text-xs"
              />
              <button type="submit" className="w-full py-2.5 bg-sky-600 text-white font-bold rounded-xl text-xs">
                Simpan Akun Tutor
              </button>
            </form>

            <div className="md:col-span-2 bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="p-4 border-b font-bold text-sm">Daftar Tutor Aktif & Nonaktif</div>
              <div className="divide-y">
                {tutors.map((t) => (
                  <div key={t.id} className="p-4 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-bold text-slate-900">{t.full_name} ({t.username})</p>
                      <p className="text-slate-500">{t.email}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleResetPassword(t.id, t.full_name)}
                        className="px-2.5 py-1.5 rounded-lg bg-amber-50 text-amber-700 font-semibold flex items-center gap-1"
                      >
                        <KeyRound className="w-3.5 h-3.5" /> Reset Pass
                      </button>
                      <button
                        onClick={() => handleToggleActiveTutor(t)}
                        className={`px-2.5 py-1.5 rounded-lg font-semibold ${
                          t.is_active ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-700"
                        }`}
                      >
                        {t.is_active ? "Aktif" : "Nonaktif"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

{/* 3. DAILY TUTOR SCHEDULE MANAGEMENT */}
        {tab === "jadwal" && (
          <div className="space-y-4">
            <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-bold text-sm text-slate-900">
                    DAILY TUTOR SCHEDULE MANAGEMENT ({selectedDate})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Atur jadwal mengajar individual dan multi-sesi per hari.
                  </p>
                </div>
                <button
                  onClick={handleCopyPreviousDaySchedule}
                  className="px-3.5 py-2 bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
                >
                  <Copy className="w-3.5 h-3.5" /> Salin Jadwal Kemarin
                </button>
              </div>

              <form onSubmit={handleAddSession} className="grid grid-cols-1 md:grid-cols-6 gap-3">
                <select
                  required
                  value={newSession.tutor_id}
                  onChange={(e) => setNewSession({ ...newSession, tutor_id: e.target.value })}
                  className="p-2.5 rounded-xl border text-xs"
                >
                  <option value="">-- Pilih Tutor --</option>
                  {tutors.filter((t) => t.is_active).map((t) => (
                    <option key={t.id} value={t.id}>{t.full_name}</option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={newSession.session_number}
                  onChange={(e) => setNewSession({ ...newSession, session_number: Number(e.target.value) })}
                  placeholder="Sesi ke-"
                  className="p-2.5 rounded-xl border text-xs"
                />
                <input
                  type="time"
                  required
                  value={newSession.start_time}
                  onChange={(e) => setNewSession({ ...newSession, start_time: e.target.value })}
                  className="p-2.5 rounded-xl border text-xs"
                />
                <select
                  value={newSession.status}
                  onChange={(e) => setNewSession({ ...newSession, status: e.target.value })}
                  className="p-2.5 rounded-xl border text-xs"
                >
                  <option value="dijadwalkan">Dijadwalkan</option>
                  <option value="libur">Libur</option>
                  <option value="tidak_ada_jadwal">Tidak Ada Jadwal</option>
                  <option value="izin">Izin</option>
                  <option value="sakit">Sakit</option>
                  <option value="cuti">Cuti</option>
                </select>
                <select
                  required
                  value={newSession.jenjang || "SD"}
                  onChange={(e) => setNewSession({ ...newSession, jenjang: e.target.value })}
                  className="p-2.5 rounded-xl border text-xs bg-white"
                >
                  <option value="SD">Jenjang: SD</option>
                  <option value="SMP">Jenjang: SMP</option>
                  <option value="SMA">Jenjang: SMA</option>
                </select>
                <button
                  type="submit"
                  className="py-2.5 px-4 bg-sky-600 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1"
                >
                  <Plus className="w-4 h-4" /> Tambah Sesi
                </button>
              </form>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="divide-y">
                {sessions.map((s) => (
                  <div key={s.id} className="p-4 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-bold text-slate-900">
                        {s.users?.full_name} — Sesi {s.session_number} ({s.start_time.slice(0, 5)} WIB)
                        {s.jenjang && (
                          <span className="ml-2 px-2 py-0.5 rounded-md bg-sky-50 text-sky-700 font-semibold">
                            {s.jenjang}
                          </span>
                        )}
                      </p>
                      <p className="text-slate-500">Status: {s.status.toUpperCase()}</p>
                    </div>
                    <button
                      onClick={() => handleDeleteSession(s.id)}
                      className="p-2 text-red-600 hover:bg-red-50 rounded-lg"
                      title="Hapus sesi"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 4. MONITORING ABSENSI & AUDIT LOG */}
        {tab === "monitoring" && (
          <div className="space-y-4">
            <div className="bg-white p-5 rounded-2xl border border-slate-200">
              <h2 className="font-bold text-sm mb-3">Log Keamanan & Aktivitas Terbaru</h2>
              <div className="space-y-2 max-h-80 overflow-y-auto text-xs">
                {auditLogs.map((log) => (
                  <div key={log.id} className="p-2.5 rounded-lg bg-slate-50 border flex justify-between">
                    <span>
                      <b className="text-sky-700">[{log.action_type}]</b> {log.description}
                    </span>
                    <span className="text-slate-400">
                      {new Date(log.created_at).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 5. LAPORAN & EXPORT EXCEL / PDF */}
        {tab === "laporan" && (
          <div className="bg-white p-6 rounded-2xl border border-slate-200 space-y-4 max-w-2xl">
            <h2 className="font-bold text-base text-slate-900">Export Laporan Kehadiran & Kedisiplinan</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Tutor</label>
                <select
                  value={reportScope}
                  onChange={(e) => setReportScope(e.target.value)}
                  className="w-full p-2.5 rounded-xl border"
                >
                  <option value="all">Seluruh Tutor</option>
                  {tutors.map((t) => (
                    <option key={t.id} value={t.id}>{t.full_name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Dari Tanggal</label>
                <input
                  type="date"
                  value={reportStartDate}
                  onChange={(e) => setReportStartDate(e.target.value)}
                  className="w-full p-2.5 rounded-xl border"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Sampai Tanggal</label>
                <input
                  type="date"
                  value={reportEndDate}
                  onChange={(e) => setReportEndDate(e.target.value)}
                  className="w-full p-2.5 rounded-xl border"
                />
              </div>
            </div>

            <div className="flex gap-3 pt-2">
              <button
                onClick={() => handleGenerateExport("excel")}
                className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4" /> EXPORT EXCEL (.XLSX)
              </button>
              <button
                onClick={() => handleGenerateExport("pdf")}
                className="flex-1 py-3 bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4" /> EXPORT PDF
              </button>
            </div>
          </div>
        )}

        {/* 6. PENGATURAN LOKASI RESMI & RADIUS 50M */}
        {tab === "pengaturan" && locationCfg && (
          <form onSubmit={handleSaveLocation} className="bg-white p-6 rounded-2xl border border-slate-200 space-y-4 max-w-xl">
            <h2 className="font-bold text-base text-slate-900 flex items-center gap-2">
              <MapPin className="w-5 h-5 text-sky-600" /> Pengaturan Titik GPS Resmi Bimbel KSE
            </h2>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Nama Lokasi</label>
                <input
                  value={locationCfg.name}
                  onChange={(e) => setLocationCfg({ ...locationCfg, name: e.target.value })}
                  className="w-full p-2.5 rounded-xl border"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Latitude Resmi KSE</label>
                  <input
                    type="number"
                    step="any"
                    value={locationCfg.latitude}
                    onChange={(e) => setLocationCfg({ ...locationCfg, latitude: e.target.value })}
                    className="w-full p-2.5 rounded-xl border"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Longitude Resmi KSE</label>
                  <input
                    type="number"
                    step="any"
                    value={locationCfg.longitude}
                    onChange={(e) => setLocationCfg({ ...locationCfg, longitude: e.target.value })}
                    className="w-full p-2.5 rounded-xl border"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Radius Geofencing (Default: 50 Meter)</label>
                <input
                  type="number"
                  min={10}
                  max={500}
                  value={locationCfg.radius_meters}
                  onChange={(e) => setLocationCfg({ ...locationCfg, radius_meters: e.target.value })}
                  className="w-full p-2.5 rounded-xl border"
                />
              </div>
              <a
                href={`https://www.google.com/maps?q=${locationCfg.latitude},${locationCfg.longitude}`}
                target="_blank"
                rel="noreferrer"
                className="inline-block text-sky-600 font-bold underline"
              >
                Verifikasi Titik Koordinat di Google Maps &rarr;
              </a>
            </div>
            <button type="submit" className="w-full py-3 bg-sky-600 text-white font-bold rounded-xl text-xs">
              Simpan Lokasi & Radius Resmi
            </button>
          </form>
        )}
      </main>

      {/* Modal Detail Selfie & Koordinat GPS */}
      {selectedAttendanceDetail && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3">
            <h3 className="font-bold text-sm">Bukti Selfie & GPS Absensi</h3>
            {signedSelfieUrl ? (
              <img src={signedSelfieUrl} alt="Selfie Tutor" className="w-full max-h-72 object-cover rounded-xl" />
            ) : (
              <p className="text-xs text-slate-500">Memuat foto terenkripsi...</p>
            )}
            <div className="text-xs space-y-1 bg-slate-50 p-3 rounded-xl">
              <p>Koordinat: <b>{selectedAttendanceDetail.latitude}, {selectedAttendanceDetail.longitude}</b></p>
              <p>Jarak dari KSE: <b>{selectedAttendanceDetail.distance_meters} meter</b></p>
              <p>Akurasi GPS: <b>±{selectedAttendanceDetail.gps_accuracy_meters} meter</b></p>
            </div>
            <button
              onClick={() => setSelectedAttendanceDetail(null)}
              className="w-full py-2.5 bg-slate-900 text-white rounded-xl text-xs font-bold"
            >
              Tutup
            </button>
          </div>
        </div>
      )}
    </div>
  );
};