import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { Position } from 'geojson';
import { CRITERIA, type District, type ScoredDistrict, type WeightResult } from '../types';
import { DICT, criterionLabel, fmt, methodLabel, type Lang } from '../i18n';
import { CLASS_BREAKS, CLASS_COLORS } from '../mcda/wlc';
import type { DistrictFC } from '../data/load';

function stamp() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 500);
}

function refText(r: WeightResult): string {
  const ref = r.reference;
  if (!ref) return '';
  return [ref.authorYear, ref.title, ref.doi && `DOI: ${ref.doi}`, ref.expert].filter(Boolean).join(' · ');
}

export function exportCsv(lang: Lang, scope: 'top10' | 'all', scored: ScoredDistrict[], byId: Map<number, District>, r: WeightResult) {
  const t = DICT[lang];
  const rows = scope === 'top10' ? scored.slice(0, 10) : scored;
  const q = (s: string | number) => {
    const v = String(s);
    return /[",\n;]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  };
  const lines: string[] = [];
  lines.push(`# ${t.appName} — ${t.reportTitle}`);
  lines.push(`# ${t.appSubtitle}`);
  lines.push(`# ${t.reportMethod}: ${methodLabel(t, r.method)}${r.variant ? ` (${r.variant === 'existing' ? t.ahpExisting : t.ahpPairwise})` : ''}`);
  lines.push(`# ${t.weights}: ` + CRITERIA.map((c) => `${criterionLabel(t, c)} = ${(r.weights![c] * 100).toFixed(4)}%`).join('; '));
  const rt = refText(r);
  if (rt) lines.push(`# ${t.reference}: ${rt}`);
  lines.push(`# ${t.reportScope}: ${scope === 'top10' ? t.top10 : t.all39}`);
  lines.push(`# ${t.reportDate}: ${new Date().toISOString()}`);
  lines.push(
    ['rank', 'district_id', 'district_name', 'priority_score', 'priority_class', 'hot_pct_temp', 'park_def_pct', 'vulnerable_pop_pct', 'green_per_capita_m2_per_person'].join(','),
  );
  for (const s of rows) {
    const d = byId.get(s.id)!;
    lines.push(
      [s.rank, s.id, q(s.name), s.score.toFixed(6), q(t.classes[s.cls]), d.hot_pct_temp, d.park_def_pct, d.vulnerable_pop_pct, d.green_per_capita].join(','),
    );
  }
  download(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }), `istanbul-greening-${r.method}-${scope}-${stamp()}.csv`);
}

// ---------------------------------------------------------------- map image
function merc([lon, lat]: Position): [number, number] {
  const x = (lon * Math.PI) / 180;
  const y = Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
  return [x, y];
}

export function renderPriorityCanvas(fc: DistrictFC, scoredById: Map<number, ScoredDistrict>, w = 1600, h = 1000, labelTop = 10): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const polys = fc.features.map((f) => {
    const g = f.geometry;
    const ps: Position[][][] = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    const proj = ps.map((poly) => poly.map((ring) => ring.map((c) => {
      const p = merc(c);
      minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
      minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
      return p;
    })));
    return { id: f.properties.district_id, proj };
  });
  const pad = 30;
  const s = Math.min((w - 2 * pad) / (maxX - minX), (h - 2 * pad) / (maxY - minY));
  const ox = (w - (maxX - minX) * s) / 2;
  const oy = (h - (maxY - minY) * s) / 2;
  const X = (p: number[]) => ox + (p[0] - minX) * s;
  const Y = (p: number[]) => h - (oy + (p[1] - minY) * s);
  const labels: { x: number; y: number; r: number }[] = [];
  for (const d of polys) {
    const sc = scoredById.get(d.id)!;
    ctx.beginPath();
    let best = { a: 0, x: 0, y: 0 };
    for (const poly of d.proj) {
      poly.forEach((ring, ri) => {
        ring.forEach((p, i) => (i ? ctx.lineTo(X(p), Y(p)) : ctx.moveTo(X(p), Y(p))));
        ctx.closePath();
        if (ri === 0) {
          let a = 0, cx = 0, cy = 0;
          for (let i = 0; i < ring.length - 1; i++) {
            const [x0, y0] = [X(ring[i]), Y(ring[i])];
            const [x1, y1] = [X(ring[i + 1]), Y(ring[i + 1])];
            const c = x0 * y1 - x1 * y0;
            a += c; cx += (x0 + x1) * c; cy += (y0 + y1) * c;
          }
          if (Math.abs(a) > Math.abs(best.a)) best = { a, x: cx / (3 * a), y: cy / (3 * a) };
        }
      });
    }
    ctx.fillStyle = CLASS_COLORS[sc.cls];
    ctx.fill('evenodd');
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    if (sc.rank <= labelTop) labels.push({ x: best.x, y: best.y, r: sc.rank });
  }
  ctx.font = 'bold 16px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const l of labels) {
    ctx.beginPath();
    ctx.arc(l.x, l.y, 12, 0, Math.PI * 2);
    ctx.fillStyle = '#163D32';
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(String(l.r), l.x, l.y + 1);
  }
  return cv;
}

// ---------------------------------------------------------------- PDF
let fontCache: { reg: string; bold: string } | null = null;
async function loadFonts() {
  if (fontCache) return fontCache;
  const b64 = async (u: string) => {
    const buf = new Uint8Array(await (await fetch(u)).arrayBuffer());
    let s = '';
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return btoa(s);
  };
  fontCache = { reg: await b64('fonts/LiberationSans-Regular.ttf'), bold: await b64('fonts/LiberationSans-Bold.ttf') };
  return fontCache;
}

export async function exportPdf(lang: Lang, scope: 'top10' | 'all', scored: ScoredDistrict[], byId: Map<number, District>, r: WeightResult, fc: DistrictFC) {
  const t = DICT[lang];
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const f = await loadFonts();
  doc.addFileToVFS('LS-R.ttf', f.reg);
  doc.addFont('LS-R.ttf', 'LS', 'normal');
  doc.addFileToVFS('LS-B.ttf', f.bold);
  doc.addFont('LS-B.ttf', 'LS', 'bold');
  doc.setFont('LS', 'normal');
  const W = 210;
  const M = 14;
  // header band
  doc.setFillColor(22, 61, 50);
  doc.rect(0, 0, W, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('LS', 'bold');
  doc.setFontSize(15);
  doc.text(`${t.appName} — ${t.reportTitle}`, M, 11);
  doc.setFont('LS', 'normal');
  doc.setFontSize(8.5);
  doc.text(doc.splitTextToSize(t.appSubtitle, W - 2 * M), M, 17);
  doc.setTextColor(30, 41, 59);
  let y = 32;
  doc.setFontSize(9.5);
  const dateStr = new Intl.DateTimeFormat(lang === 'tr' ? 'tr-TR' : 'en-GB', { dateStyle: 'long', timeStyle: 'short' }).format(new Date());
  const meta: [string, string][] = [
    [t.reportMethod, methodLabel(t, r.method) + (r.variant ? ` — ${r.variant === 'existing' ? t.ahpExisting : t.ahpPairwise}` : '')],
    [t.reportScope, scope === 'top10' ? t.top10 : t.all39],
    [t.reportDate, dateStr],
  ];
  const rt = refText(r);
  if (rt) meta.push([t.reference.replace(/ \(.*\)/, ''), rt]);
  for (const [k, v] of meta) {
    doc.setFont('LS', 'bold');
    doc.text(`${k}:`, M, y);
    doc.setFont('LS', 'normal');
    const lines = doc.splitTextToSize(v, W - 2 * M - 42);
    doc.text(lines, M + 42, y);
    y += 5 * lines.length;
  }
  // weights
  y += 2;
  doc.setFont('LS', 'bold');
  doc.setFontSize(11);
  doc.text(t.weights, M, y);
  y += 4;
  const colors: Record<string, [number, number, number]> = { heat: [196, 67, 67], park: [232, 155, 80], vuln: [141, 120, 183], green: [63, 138, 90] };
  doc.setFontSize(9);
  for (const c of CRITERIA) {
    const v = r.weights![c];
    doc.setFont('LS', 'normal');
    doc.text(criterionLabel(t, c), M, y + 3.2);
    doc.setFillColor(235, 240, 236);
    doc.rect(M + 55, y, 90, 4, 'F');
    doc.setFillColor(...colors[c]);
    doc.rect(M + 55, y, 90 * v, 4, 'F');
    doc.text(`${fmt(lang, v * 100, 2)}%`, M + 150, y + 3.2);
    y += 6;
  }
  // map
  const byIdScored = new Map(scored.map((s) => [s.id, s]));
  const cv = renderPriorityCanvas(fc, byIdScored, 1800, 1000);
  const mapW = W - 2 * M - 46;
  const mapH = (mapW * cv.height) / cv.width;
  y += 3;
  doc.setDrawColor(210, 220, 214);
  doc.rect(M, y, mapW, mapH);
  doc.addImage(cv.toDataURL('image/png'), 'PNG', M, y, mapW, mapH, undefined, 'FAST');
  // legend
  const lx = M + mapW + 4;
  let ly = y + 4;
  doc.setFont('LS', 'bold');
  doc.setFontSize(8.5);
  doc.text(t.legend, lx, ly);
  ly += 4;
  doc.setFont('LS', 'normal');
  doc.setFontSize(7.5);
  const counts = [0, 0, 0, 0, 0];
  scored.forEach((s) => counts[s.cls]++);
  for (const i of [4, 3, 2, 1, 0]) {
    const hex = CLASS_COLORS[i];
    doc.setFillColor(parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16));
    doc.rect(lx, ly - 2.6, 4, 3.2, 'F');
    doc.text(doc.splitTextToSize(`${t.classes[i]} (${fmt(lang, CLASS_BREAKS[i], 1)}–${fmt(lang, CLASS_BREAKS[i + 1], 1)}) · ${counts[i]}`, 36), lx + 5.5, ly);
    ly += 8;
  }
  doc.setFontSize(6.8);
  doc.setTextColor(100, 116, 139);
  doc.text(doc.splitTextToSize((lang === 'tr' ? 'Daireler: ilk 10 sıra. ' : 'Circles: top 10 ranks. ') + t.relNote, 38), lx, ly + 1);
  doc.setTextColor(30, 41, 59);
  y += mapH + 6;
  // table
  const rows = scope === 'top10' ? scored.slice(0, 10) : scored;
  autoTable(doc, {
    startY: y,
    margin: { left: M, right: M },
    styles: { font: 'LS', fontSize: 8, cellPadding: 1.4 },
    headStyles: { fillColor: [22, 61, 50], font: 'LS', fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [247, 249, 246] },
    head: [[t.rank, t.district, t.score, t.cls, t.heatPct, t.parkPct, t.vulnPct, t.gpcShort]],
    body: rows.map((s) => {
      const d = byId.get(s.id)!;
      return [
        s.rank, s.name, fmt(lang, s.score, 3), t.classes[s.cls],
        fmt(lang, d.hot_pct_temp, 2), fmt(lang, d.park_def_pct, 2), fmt(lang, d.vulnerable_pop_pct, 2), fmt(lang, d.green_per_capita, 2),
      ];
    }),
    columnStyles: { 0: { halign: 'right' }, 2: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' }, 7: { halign: 'right' } },
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index === 3) {
        const s = rows[data.row.index];
        const hex = CLASS_COLORS[s.cls];
        data.cell.styles.textColor = s.cls === 2 ? [120, 100, 10] : [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
        data.cell.styles.fontStyle = 'bold';
      }
    },
  });
  // footer on every page
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont('LS', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(doc.splitTextToSize(`${t.credits} ${t.info.mcda}`, W - 2 * M - 20), M, 287);
    doc.text(`${i} / ${pages}`, W - M, 287, { align: 'right' });
  }
  doc.save(`istanbul-greening-${r.method}-${scope}-${stamp()}.pdf`);
}
