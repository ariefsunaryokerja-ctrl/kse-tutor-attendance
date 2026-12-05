import ExcelJS from "exceljs";
import { saveAs } from "file-saver";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

export interface ReportRow {
  tutor_name: string;
  session_date: string;
  session_number: number;
  start_time: string;
  checkin_time: string;
  status_label: string;
  late_minutes: number;
  notes: string;
}

export interface ReportSummary {
  periode: string;
  scopeLabel: string;
  totalSesiTerjadwal: number;
  totalHadir: number;
  totalTepatWaktu: number;
  totalTerlambat: number;
  totalTidakHadir: number;
  totalIzinSakitLibur: number;
  rataRataKeterlambatan: number;
  persentaseKehadiran: number;
  persentaseKetepatanWaktu: number; // Rumus wajib: (totalTepatWaktu / totalHadir) * 100
}

async function getLogoBase64(): Promise<string> {
  const response = await fetch("/logo-kse.jpg");
  const blob = await response.blob();
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result as string);
    reader.readAsDataURL(blob);
  });
}

export async function exportReportToExcel(rows: ReportRow[], summary: ReportSummary) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Laporan Kehadiran Tutor");

  // Header Lembaga
  sheet.mergeCells("A1:H1");
  sheet.getCell("A1").value = "KSE TUTOR ATTENDANCE - KARUNIA SMART EDUCATION";
  sheet.getCell("A1").font = { name: "Calibri", size: 15, bold: true, color: { argb: "FFFFFFFF" } };
  sheet.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F172A" } };
  sheet.getCell("A1").alignment = { horizontal: "center", vertical: "middle" };
  sheet.getRow(1).height = 30;

  sheet.mergeCells("A2:H2");
  sheet.getCell("A2").value = `Laporan Kehadiran & Ketepatan Waktu Tutor | Periode: ${summary.periode} | ${summary.scopeLabel}`;
  sheet.getCell("A2").font = { name: "Calibri", size: 11, bold: true };
  sheet.getCell("A2").alignment = { horizontal: "center" };

  // Tabel Header (Baris 4)
  const headers = [
    "Nama Tutor",
    "Tanggal",
    "Sesi",
    "Jadwal Mulai",
    "Jam Absensi Aktual",
    "Status",
    "Keterlambatan (Menit)",
    "Keterangan",
  ];
  const headerRow = sheet.getRow(4);
  headerRow.values = headers;
  headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
  headerRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0284C7" } };
  headerRow.alignment = { horizontal: "center", vertical: "middle" };
  headerRow.height = 24;

  // AutoFilter
  sheet.autoFilter = "A4:H4";

  // Isi Data
  rows.forEach((r) => {
    const row = sheet.addRow([
      r.tutor_name,
      r.session_date,
      `Sesi ${r.session_number}`,
      r.start_time,
      r.checkin_time,
      r.status_label,
      r.late_minutes,
      r.notes,
    ]);
    row.eachCell((cell) => {
      cell.border = {
        top: { style: "thin" },
        left: { style: "thin" },
        bottom: { style: "thin" },
        right: { style: "thin" },
      };
    });
  });

  // Ringkasan Terpisah: Tingkat Kehadiran vs Tingkat Ketepatan Waktu
  const startSummaryRow = sheet.rowCount + 2;
  sheet.getCell(`A${startSummaryRow}`).value = "RINGKASAN INDIKATOR (TERPISAH)";
  sheet.getCell(`A${startSummaryRow}`).font = { bold: true, size: 12 };

  const summaryItems = [
    ["Total Sesi Terjadwal", summary.totalSesiTerjadwal],
    ["Total Sesi Hadir", summary.totalHadir],
    ["Total Tepat Waktu", summary.totalTepatWaktu],
    ["Total Terlambat", summary.totalTerlambat],
    ["Total Tidak Hadir", summary.totalTidakHadir],
    ["Total Izin / Sakit / Libur", summary.totalIzinSakitLibur],
    ["Rata-rata Keterlambatan (Menit)", `${summary.rataRataKeterlambatan.toFixed(1)} menit`],
    ["Tingkat Kehadiran (%)", `${summary.persentaseKehadiran.toFixed(1)}%`],
    ["Tingkat Ketepatan Waktu / Kedisiplinan (%)", `${summary.persentaseKetepatanWaktu.toFixed(1)}%`],
  ];

  summaryItems.forEach(([label, val], idx) => {
    const r = sheet.getRow(startSummaryRow + 1 + idx);
    r.getCell(1).value = label;
    r.getCell(1).font = { bold: true };
    r.getCell(2).value = val;
  });

  sheet.columns.forEach((col) => {
    col.width = 22;
  });

  const buffer = await workbook.xlsx.writeBuffer();
  saveAs(new Blob([buffer]), `Laporan_Absensi_KSE_${summary.periode.replace(/\s+/g, "_")}.xlsx`);
}

export async function exportReportToPdf(rows: ReportRow[], summary: ReportSummary) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const logoData = await getLogoBase64();

  // Logo Resmi KSE
  doc.addImage(logoData, "JPEG", 14, 10, 22, 22);

  doc.setFontSize(16);
  doc.setFont("helvetica", "bold");
  doc.text("KSE TUTOR ATTENDANCE — KARUNIA SMART EDUCATION", 40, 18);

  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  doc.text(`Laporan Kehadiran & Ketepatan Waktu Tutor | Periode: ${summary.periode}`, 40, 24);
  doc.text(`Filter: ${summary.scopeLabel}`, 40, 29);

  autoTable(doc, {
    startY: 36,
    head: [["Nama Tutor", "Tanggal", "Sesi", "Jadwal", "Absensi", "Status", "Terlambat", "Keterangan"]],
    body: rows.map((r) => [
      r.tutor_name,
      r.session_date,
      `Sesi ${r.session_number}`,
      r.start_time,
      r.checkin_time,
      r.status_label,
      `${r.late_minutes} mnt`,
      r.notes,
    ]),
    styles: { fontSize: 8.5 },
    headStyles: { fillColor: [2, 132, 199] },
  });

  const finalY = (doc as any).lastAutoTable.finalY + 8;
  doc.setFontSize(10);
  doc.setFont("helvetica", "bold");
  doc.text("Rekapitulasi Indikator:", 14, finalY);
  doc.setFont("helvetica", "normal");
  doc.text(
    `Total Sesi Terjadwal: ${summary.totalSesiTerjadwal} | Hadir: ${summary.totalHadir} | Tepat Waktu: ${summary.totalTepatWaktu} | Terlambat: ${summary.totalTerlambat} | Tidak Hadir: ${summary.totalTidakHadir}`,
    14,
    finalY + 6
  );
  doc.text(
    `Tingkat Kehadiran: ${summary.persentaseKehadiran.toFixed(1)}%   |   Tingkat Ketepatan Waktu (Kedisiplinan): ${summary.persentaseKetepatanWaktu.toFixed(1)}%   |   Rata-rata Terlambat: ${summary.rataRataKeterlambatan.toFixed(1)} menit`,
    14,
    finalY + 12
  );

  doc.save(`Laporan_Absensi_KSE_${summary.periode.replace(/\s+/g, "_")}.pdf`);
}