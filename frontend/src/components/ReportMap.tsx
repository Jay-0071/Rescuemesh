import L from "leaflet";
import { useEffect, useRef } from "react";
import type { Report } from "../api/reports";

interface ReportMapProps {
  reports: Report[];
  draftLocation: { latitude: number; longitude: number } | null;
  selectedReportId: string | null;
  isOnline: boolean;
  onPickLocation: (latitude: number, longitude: number) => void;
  onSelectReport: (id: string) => void;
}

const DEFAULT_CENTER: [number, number] = [8.5241, 76.9366];
const DEFAULT_ZOOM = 12;

function buildPopupElement(report: Report): HTMLElement {
  const container = document.createElement("div");
  container.className = "space-y-1 text-xs text-slate-900 min-w-48 max-w-64";

  const badges = document.createElement("div");
  badges.className = "flex flex-wrap gap-1";

  if (report.life_danger) {
    const danger = document.createElement("span");
    danger.textContent = "LIFE DANGER";
    danger.style.cssText =
      "background:#dc2626;color:#fff;padding:1px 6px;border-radius:999px;font-weight:700;font-size:10px;";
    badges.appendChild(danger);
  }

  const unverified = document.createElement("span");
  unverified.textContent = "Unverified";
  unverified.style.cssText =
    "background:#fef3c7;color:#92400e;padding:1px 6px;border-radius:999px;font-weight:600;font-size:10px;";
  badges.appendChild(unverified);

  const kind = document.createElement("span");
  kind.textContent = report.type;
  kind.style.cssText =
    "background:#e2e8f0;color:#1e293b;padding:1px 6px;border-radius:999px;font-weight:600;font-size:10px;";
  badges.appendChild(kind);

  container.appendChild(badges);

  const desc = document.createElement("p");
  desc.textContent = report.description;
  desc.style.cssText = "margin:6px 0 2px;white-space:pre-wrap;word-break:break-word;font-size:12px;";
  container.appendChild(desc);

  const meta = document.createElement("p");
  meta.textContent = `People affected: ${report.people_affected}`;
  meta.style.cssText = "margin:0;color:#475569;font-size:11px;";
  container.appendChild(meta);

  return container;
}

export function ReportMap({
  reports,
  draftLocation,
  selectedReportId,
  isOnline,
  onPickLocation,
  onSelectReport,
}: ReportMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const reportLayerRef = useRef<L.LayerGroup | null>(null);
  const draftLayerRef = useRef<L.LayerGroup | null>(null);
  const markersByIdRef = useRef<Map<string, L.CircleMarker>>(new Map());
  const onPickRef = useRef(onPickLocation);
  const onSelectRef = useRef(onSelectReport);

  onPickRef.current = onPickLocation;
  onSelectRef.current = onSelectReport;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) {
      return;
    }

    const map = L.map(containerRef.current, {
      center: DEFAULT_CENTER,
      zoom: DEFAULT_ZOOM,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    const reportLayer = L.layerGroup().addTo(map);
    const draftLayer = L.layerGroup().addTo(map);

    map.on("click", (event: L.LeafletMouseEvent) => {
      onPickRef.current(
        Number(event.latlng.lat.toFixed(6)),
        Number(event.latlng.lng.toFixed(6))
      );
    });

    mapRef.current = map;
    reportLayerRef.current = reportLayer;
    draftLayerRef.current = draftLayer;

    return () => {
      map.remove();
      mapRef.current = null;
      reportLayerRef.current = null;
      draftLayerRef.current = null;
      markersByIdRef.current.clear();
    };
  }, []);

  useEffect(() => {
    const layer = draftLayerRef.current;
    if (!layer) {
      return;
    }
    layer.clearLayers();
    if (!draftLocation) {
      return;
    }

    L.circleMarker([draftLocation.latitude, draftLocation.longitude], {
      radius: 8,
      color: "#fbbf24",
      weight: 2,
      dashArray: "4 3",
      fillColor: "#f59e0b",
      fillOpacity: 0.25,
    })
      .bindTooltip("Selected form location", { direction: "top" })
      .addTo(layer);
  }, [draftLocation]);

  useEffect(() => {
    const layer = reportLayerRef.current;
    if (!layer) {
      return;
    }

    layer.clearLayers();
    markersByIdRef.current.clear();

    const orderedForDraw = [...reports].sort((a, b) => Number(a.life_danger) - Number(b.life_danger));

    for (const report of orderedForDraw) {
      const isSelected = report.id === selectedReportId;
      const marker = L.circleMarker([report.latitude, report.longitude], {
        radius: report.life_danger ? (isSelected ? 11 : 9) : isSelected ? 9 : 7,
        color: report.life_danger ? "#991b1b" : "#0369a1",
        weight: isSelected ? 3 : 2,
        fillColor: report.life_danger ? "#ef4444" : "#38bdf8",
        fillOpacity: report.life_danger ? 0.92 : 0.78,
      });

      marker.bindPopup(buildPopupElement(report));
      marker.on("click", () => {
        onSelectRef.current(report.id);
      });
      marker.addTo(layer);
      markersByIdRef.current.set(report.id, marker);
    }
  }, [reports, selectedReportId]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedReportId) {
      return;
    }
    const marker = markersByIdRef.current.get(selectedReportId);
    if (!marker) {
      return;
    }
    map.setView(marker.getLatLng(), Math.max(map.getZoom(), 13), { animate: true });
    marker.openPopup();
  }, [selectedReportId]);

  return (
    <section className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/80 shadow-lg">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-white">Report Map (Thiruvananthapuram)</h2>
          <p className="text-xs text-slate-400">Click anywhere on the map to fill report coordinates.</p>
        </div>
        <div className="flex items-center gap-3 text-xs text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-red-500 ring-2 ring-red-900" />
            Life danger
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-sky-400 ring-2 ring-sky-800" />
            Other report
          </span>
        </div>
      </div>
      <div ref={containerRef} className="h-80 w-full bg-slate-950" />
      {!isOnline && (
        <div className="border-t border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs text-amber-200">
          Offline mode: map tiles may not load, but manual latitude/longitude entry and report queueing continue working.
        </div>
      )}
    </section>
  );
}
