import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function calculateHaversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000; // Radius bumi dalam meter
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) throw new Error("Token autentikasi tidak ditemukan.");

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;

    // Client dengan token user untuk verifikasi identitas
    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: userError } = await userClient.auth.getUser();
    if (userError || !user) throw new Error("Sesi tidak valid. Silakan login kembali.");

    // Service client untuk operasi terproteksi & bypass RLS terkontrol
    const adminClient = createClient(supabaseUrl, supabaseServiceKey);

    const body = await req.json();
    const { session_id, latitude, longitude, accuracy, selfie_base64, device_fingerprint } = body;

    if (!session_id || typeof latitude !== "number" || typeof longitude !== "number" || !selfie_base64) {
      throw new Error("Data absensi tidak lengkap (sesi, GPS, dan foto selfie wajib disertakan).");
    }

    // 1. Cek status aktif user
    const { data: userProfile } = await adminClient
      .from("users")
      .select("id, full_name, role, is_active")
      .eq("id", user.id)
      .single();

    if (!userProfile || !userProfile.is_active || userProfile.role !== "tutor") {
      throw new Error("Akun tutor tidak aktif atau tidak memiliki wewenang absensi.");
    }

    // 2. Ambil jadwal sesi & pastikan milik tutor ini
    const { data: session, error: sessionErr } = await adminClient
      .from("teaching_sessions")
      .select("*")
      .eq("id", session_id)
      .eq("tutor_id", user.id)
      .single();

    if (sessionErr || !session) {
      throw new Error("Jadwal sesi tidak ditemukan atau bukan jadwal mengajar Anda.");
    }

    if (session.status !== "dijadwalkan") {
      throw new Error(`Sesi ini berstatus '${session.status}' sehingga tidak dapat diabsen.`);
    }

    // 3. Cek apakah sudah pernah absen pada sesi ini (Pencegahan absensi ganda)
    const { data: existingAtt } = await adminClient
      .from("attendance_records")
      .select("id")
      .eq("tutor_id", user.id)
      .eq("session_id", session_id)
      .maybeSingle();

    if (existingAtt) {
      throw new Error("Anda sudah melakukan absensi untuk sesi ini.");
    }

    // 4. Validasi Waktu Server (WIB / Asia/Jakarta = UTC+7)
    const serverNow = new Date();
    const jakartaOffsetMs = 7 * 60 * 60 * 1000;
    const jakartaNow = new Date(serverNow.getTime() + jakartaOffsetMs);
    const serverDateStr = jakartaNow.toISOString().slice(0, 10);

    if (session.session_date !== serverDateStr) {
      throw new Error(`Absensi hanya dapat dilakukan pada tanggal jadwal (${session.session_date}). Tanggal server: ${serverDateStr}.`);
    }

    // Hitung timestamp jadwal mulai sesi dalam WIB
    const [hh, mm, ss] = session.start_time.split(":").map(Number);
    const sessionStartJakarta = new Date(`${session.session_date}T00:00:00.000Z`);
    sessionStartJakarta.setUTCHours(hh, mm, ss || 0, 0);

    const diffFromStartMinutes = (jakartaNow.getTime() - sessionStartJakarta.getTime()) / 60000;

    if (diffFromStartMinutes < -session.open_window_minutes) {
      throw new Error(`Absensi belum dibuka. Absensi dibuka ${session.open_window_minutes} menit sebelum jadwal (${session.start_time.slice(0, 5)}).`);
    }

    if (diffFromStartMinutes > session.close_window_minutes) {
      throw new Error(`Batas waktu absensi untuk sesi ini telah berakhir (maksimal ${session.close_window_minutes} menit setelah jadwal).`);
    }

    // 5. Validasi Lokasi GPS & Radius 50 Meter di Backend
    const { data: activeLoc, error: locErr } = await adminClient
      .from("locations")
      .select("*")
      .eq("is_active", true)
      .order("updated_at", { ascending: false })
      .limit(1)
      .single();

    if (locErr || !activeLoc) {
      throw new Error("Titik lokasi resmi Bimbel KSE belum dikonfigurasi oleh Administrator.");
    }

    const distanceMeters = calculateHaversineMeters(
      latitude,
      longitude,
      activeLoc.latitude,
      activeLoc.longitude
    );

    const gpsAccuracy = typeof accuracy === "number" ? accuracy : 999;
    let suspiciousFlag = false;
    let suspiciousReasons: string[] = [];

    // Deteksi indikasi anomali GPS (contoh: akurasi 0 bulat sering dihasilkan mock provider)
    if (gpsAccuracy === 0 || gpsAccuracy < 1) {
      suspiciousFlag = true;
      suspiciousReasons.push("Akurasi GPS tidak wajar (<1m, indikasi lokasi virtual)");
    }

    if (gpsAccuracy > activeLoc.max_gps_accuracy_meters) {
      await adminClient.from("audit_logs").insert({
        actor_id: user.id,
        action_type: "ATTENDANCE_FAILED",
        target_table: "teaching_sessions",
        target_id: session_id,
        description: `Akurasi GPS terlalu rendah (${Math.round(gpsAccuracy)}m > ${activeLoc.max_gps_accuracy_meters}m)`,
        metadata: { latitude, longitude, accuracy: gpsAccuracy, distanceMeters },
      });
      throw new Error(`Akurasi GPS terlalu rendah (${Math.round(gpsAccuracy)} meter). Pindah ke area terbuka dan coba lagi.`);
    }

    if (distanceMeters > activeLoc.radius_meters) {
      await adminClient.from("audit_logs").insert({
        actor_id: user.id,
        action_type: "ATTENDANCE_FAILED",
        target_table: "teaching_sessions",
        target_id: session_id,
        description: `Di luar radius Bimbel KSE (${Math.round(distanceMeters)}m dari batas ${activeLoc.radius_meters}m)`,
        metadata: { latitude, longitude, accuracy: gpsAccuracy, distanceMeters },
      });
      throw new Error(
        `Anda berada di luar radius Bimbel KSE. Jarak Anda: ${Math.round(distanceMeters)} meter (Maksimal: ${activeLoc.radius_meters} meter).`
      );
    }

    // 6. Simpan Foto Selfie ke Private Bucket Supabase Storage
    const base64Data = selfie_base64.replace(/^data:image\/\w+;base64,/, "");
    const binaryBytes = Uint8Array.from(atob(base64Data), (c) => c.charCodeAt(0));
    const filePath = `${user.id}/${session.session_date}_sesi${session.session_number}_${Date.now()}.jpg`;

    const { error: uploadErr } = await adminClient.storage
      .from("tutor-selfies")
      .upload(filePath, binaryBytes, {
        contentType: "image/jpeg",
        upsert: false,
      });

    if (uploadErr) {
      throw new Error(`Gagal menyimpan foto selfie ke server: ${uploadErr.message}`);
    }

    // 7. Hitung Ketepatan Waktu (Server Time)
    // Absensi sebelum atau tepat pada jam mulai (selisih detik <= 59 pada menit yang sama) = TEPAT WAKTU
    const lateMinutes = diffFromStartMinutes >= 1 ? Math.floor(diffFromStartMinutes) : 0;
    const status = lateMinutes > 0 ? "terlambat" : "tepat_waktu";

    // 8. Simpan Record Absensi Permanen
    const { data: insertedRecord, error: insertErr } = await adminClient
      .from("attendance_records")
      .insert({
        tutor_id: user.id,
        session_id: session.id,
        location_id: activeLoc.id,
        server_checkin_time: serverNow.toISOString(),
        status,
        late_minutes: lateMinutes,
        latitude,
        longitude,
        distance_meters: Number(distanceMeters.toFixed(2)),
        gps_accuracy_meters: Number(gpsAccuracy.toFixed(2)),
        location_valid: true,
        suspicious_flag: suspiciousFlag,
        suspicious_reason: suspiciousReasons.length > 0 ? suspiciousReasons.join("; ") : null,
        selfie_storage_path: filePath,
        device_fingerprint: device_fingerprint || null,
      })
      .select()
      .single();

    if (insertErr) {
      throw new Error(`Gagal mencatat absensi: ${insertErr.message}`);
    }

    // 9. Catat ke Audit Log
    await adminClient.from("audit_logs").insert({
      actor_id: user.id,
      action_type: "ATTENDANCE_SUCCESS",
      target_table: "attendance_records",
      target_id: insertedRecord.id,
      description: `Absensi Sesi ${session.session_number} berhasil (${status === "tepat_waktu" ? "Tepat Waktu" : `Terlambat ${lateMinutes} menit`})`,
      metadata: {
        session_id,
        distance_meters: Math.round(distanceMeters),
        late_minutes: lateMinutes,
        suspicious_flag: suspiciousFlag,
      },
    });

    return new Response(
      JSON.stringify({
        success: true,
        data: insertedRecord,
        message:
          status === "tepat_waktu"
            ? "Absensi berhasil dicatat: TEPAT WAKTU."
            : `Absensi berhasil dicatat: TERLAMBAT ${lateMinutes} menit.`,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({ success: false, error: err.message || "Terjadi kesalahan server." }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 400 }
    );
  }
});