import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import type { Rca, WhyEntry } from "./rcaService";
import type { Database } from "@/integrations/supabase/types";
import { formatDateTime } from "@/lib/dateUtils";
import { statusLabel } from "@/lib/permissions";
import { supabaseStorageProvider } from "./storage/StorageProvider";

type Evidence = Database["public"]["Tables"]["evidence"]["Row"];
type Audit = Database["public"]["Tables"]["audit_log"]["Row"];

// Brand palette (kept aligned with index.css HSL tokens, converted to RGB).
const BRAND: [number, number, number] = [255, 140, 26];      // Safety amber
const TEXT: [number, number, number] = [15, 23, 42];         // slate-900
const MUTED: [number, number, number] = [100, 116, 139];     // slate-500
const BORDER: [number, number, number] = [226, 232, 240];    // slate-200

const STATUS_COLORS: Record<string, [number, number, number]> = {
  open: [239, 68, 68],
  in_review: [245, 158, 11],
  waiting_verification: [59, 130, 246],
  closed: [34, 197, 94],
};

export async function exportRcaPdf(opts: {
  rca: Rca;
  whys: WhyEntry[];
  evidence: Evidence[];
  audit: Audit[];
}) {
  const { rca, whys, evidence, audit } = opts;
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 40;
  const contentW = pageW - margin * 2;

  // Pre-resolve signed URLs for clickable evidence links (best-effort).
  const urlByPath = new Map<string, string>();
  await Promise.all(
    evidence.map(async (e) => {
      try {
        const u = await supabaseStorageProvider.getSignedUrl(e.storage_path, 60 * 60 * 24 * 7);
        urlByPath.set(e.storage_path, u);
      } catch {
        /* ignore */
      }
    })
  );

  // ============= Header band =============
  doc.setFillColor(...BRAND);
  doc.rect(0, 0, pageW, 56, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text("RCA 5 Why's Tool", margin, 26);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(rca.rca_code ?? "", margin, 44);
  doc.setFontSize(10);
  const statusColor = STATUS_COLORS[rca.status] ?? MUTED;
  // status pill on the right
  const pillLabel = statusLabel(rca.status);
  const pillW = doc.getTextWidth(pillLabel) + 18;
  doc.setFillColor(...statusColor);
  doc.roundedRect(pageW - margin - pillW, 18, pillW, 20, 10, 10, "F");
  doc.setTextColor(255, 255, 255);
  doc.text(pillLabel, pageW - margin - pillW + 9, 32);

  let y = 80;
  doc.setTextColor(...TEXT);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  const titleLines = doc.splitTextToSize(rca.title || "RCA", contentW);
  doc.text(titleLines, margin, y);
  y += titleLines.length * 16 + 6;

  // ============= helpers =============
  const ensureSpace = (need: number) => {
    if (y + need > pageH - margin) {
      doc.addPage();
      y = margin;
    }
  };

  const sectionHeader = (label: string) => {
    ensureSpace(28);
    doc.setDrawColor(...BRAND);
    doc.setLineWidth(2);
    doc.line(margin, y, margin + 24, y);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(...BRAND);
    doc.text(label.toUpperCase(), margin, y + 14);
    y += 22;
    doc.setTextColor(...TEXT);
    doc.setFont("helvetica", "normal");
  };

  const para = (body: string | null | undefined) => {
    doc.setFontSize(10);
    doc.setTextColor(...TEXT);
    const lines = doc.splitTextToSize(body && body.trim() ? body : "—", contentW);
    ensureSpace(lines.length * 12 + 6);
    doc.text(lines, margin, y);
    y += lines.length * 12 + 8;
  };

  const evidenceList = (items: Evidence[]) => {
    if (!items.length) return;
    ensureSpace(items.length * 14 + 6);
    doc.setFontSize(9);
    doc.setTextColor(...MUTED);
    doc.text("Evidence:", margin, y);
    y += 12;
    doc.setTextColor(37, 99, 235); // link blue
    items.forEach((e) => {
      const url = urlByPath.get(e.storage_path);
      const label = `• ${e.file_name} (${e.file_type})`;
      const lines = doc.splitTextToSize(label, contentW - 10);
      ensureSpace(lines.length * 12 + 2);
      if (url) {
        doc.textWithLink(lines[0], margin + 8, y, { url });
        for (let i = 1; i < lines.length; i++) {
          y += 12;
          doc.textWithLink(lines[i], margin + 8, y, { url });
        }
      } else {
        doc.setTextColor(...TEXT);
        doc.text(lines, margin + 8, y);
        doc.setTextColor(37, 99, 235);
      }
      y += 14;
    });
    doc.setTextColor(...TEXT);
    y += 4;
  };

  // ============= Basic info =============
  sectionHeader("Basic info");
  autoTable(doc, {
    startY: y,
    theme: "grid",
    styles: { fontSize: 10, textColor: TEXT, lineColor: BORDER, lineWidth: 0.5 },
    headStyles: { fillColor: [248, 250, 252], textColor: MUTED, fontStyle: "bold" },
    body: [
      ["Line", rca.line ?? "—", "Machine", rca.machine ?? "—"],
      ["Detection method", rca.detection_method ?? "—", "Occurred at", rca.occurred_at ? formatDateTime(rca.occurred_at) : "—"],
      ["Created", formatDateTime(rca.created_at), "Closed", rca.closed_at ? formatDateTime(rca.closed_at) : "—"],
    ],
    columnStyles: {
      0: { fontStyle: "bold", textColor: MUTED, cellWidth: 90 },
      2: { fontStyle: "bold", textColor: MUTED, cellWidth: 90 },
    },
    margin: { left: margin, right: margin },
  });
  // @ts-expect-error lastAutoTable injected
  y = (doc.lastAutoTable.finalY as number) + 14;

  // ============= Problem & detection =============
  sectionHeader("Problem & detection");
  para(rca.description);

  // ============= Immediate action =============
  sectionHeader("Immediate action");
  para(rca.immediate_action);

  // ============= 5 Whys + Evidence =============
  sectionHeader("5 Whys & evidence");
  const filledWhys = whys.filter((w) => (w.text ?? "").trim().length > 0).sort((a, b) => a.step_number - b.step_number);
  if (filledWhys.length === 0) {
    para("—");
  } else {
    filledWhys.forEach((w) => {
      ensureSpace(28);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.setTextColor(...TEXT);
      doc.text(`Why #${w.step_number}`, margin, y);
      y += 14;
      doc.setFont("helvetica", "normal");
      para(w.text);
      const items = evidence.filter((e) => e.why_id === w.id);
      evidenceList(items);
    });
  }

  // ============= Corrective action =============
  sectionHeader("Corrective action");
  para(rca.corrective_action);
  const generalEv = evidence.filter((e) => e.section === "general" || !e.why_id);
  evidenceList(generalEv);

  // ============= Verification plan =============
  sectionHeader("Verification plan");
  para(rca.verification_plan);
  ensureSpace(16);
  doc.setFontSize(9);
  doc.setTextColor(...MUTED);
  doc.text(`Verification completed: ${rca.verification_completed ? "Yes" : "No"}`, margin, y);
  y += 14;

  // ============= Audit / Status summary =============
  if (audit.length) {
    sectionHeader("Audit log");
    autoTable(doc, {
      startY: y,
      head: [["When", "Action", "From", "To"]],
      body: audit.map((a) => [
        formatDateTime(a.created_at),
        a.action,
        a.from_value ?? "",
        a.to_value ?? "",
      ]),
      styles: { fontSize: 9, textColor: TEXT, lineColor: BORDER, lineWidth: 0.5 },
      headStyles: { fillColor: BRAND, textColor: [255, 255, 255], fontStyle: "bold" },
      margin: { left: margin, right: margin },
    });
    // @ts-expect-error lastAutoTable
    y = (doc.lastAutoTable.finalY as number) + 14;
  }

  // ============= Footer with page numbers =============
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text(
      `RCA 5 Why's Tool · ${rca.rca_code ?? ""} · Page ${p} / ${pageCount}`,
      margin,
      pageH - 18
    );
  }

  doc.save(`${rca.rca_code || "RCA"}.pdf`);
}
