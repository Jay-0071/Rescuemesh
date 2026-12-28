import L from "leaflet";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Assignment, ResourceTeam } from "../api/allocations";
import type { Incident } from "../api/incidents";
import type { Report } from "../api/reports";
import { CompassIcon, CrosshairIcon, EyeOffIcon, LayersIcon, WifiOffIcon } from "./Icons";

interface ReportMapProps {
  incidents: Incident[];
  reports: Report[];
  resources: ResourceTeam[];
  allocations: Assignment[];
  draftLocation: { latitude: number; longitude: number } | null;
  selectedIncidentId: string | null;
  selectedReportId: string | null;
  isOperator: boolean;
  isOnline: boolean;
  pickingLocation: boolean;
  onTogglePickLocation?: () => void;
  onPickLocation: (latitude: number, longitude: number) => void;
  onSelectIncident: (id: string) => void;
  onSelectReport: (id: string) => void;
}

const DEFAULT_CENTER: [number, number] = [8.5241, 76.9366];
const DEFAULT_ZOOM = 12;

function escapeHtml(text: string): string {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

function createIncidentDivIcon(incident: Incident, isSelected: boolean): L.DivIcon {
  const isTier1 = incident.tier === 1;
  const isResolved = incident.status === "resolved";
  const count = incident.reports.length;

  const coreColor = isResolved
    ? "#10b981"
    : isTier1
      ? "#ef4444"
      : "#38bdf8";
  const borderColor = isSelected ? "#ffffff" : isResolved ? "#065f46" : isTier1 ? "#991b1b" : "#075985";
  const size = isSelected ? 32 : isTier1 ? 28 : 24;

  const pulseHtml =
    isTier1 && !isResolved
      ? `<span class="rm-tier1-pulse" style="position:absolute;inset:-6px;border-radius:9999px;border:2px solid #ef4444;pointer-events:none;"></span>`
      : "";

  const html = `
    <div style="position:relative;width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;">
      ${pulseHtml}
      <div style="width:${size}px;height:${size}px;border-radius:9999px;background:${coreColor};border:2.5px solid ${borderColor};display:flex;align-items:center;justify-content:center;color:#fff;font-size:11px;font-weight:700;box-shadow:0 6px 16px rgba(0,0,0,0.65);">
        ${count > 1 ? count : isTier1 ? "!" : "•"}
      </div>
    </div>
  `;

  return L.divIcon({
    html,
    className: "",
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2],
  });
}

function createTeamDivIcon(team: ResourceTeam): L.DivIcon {
  const bg = team.is_available ? "#059669" : "#d97706";
  const label = team.team_type.slice(0, 1).toUpperCase() || "T";
  const html = `
    <div style="width:24px;height:24px;border-radius:6px;background:${bg};border:2px solid #ecfdf5;display:flex;align-items:center;justify-content:center;color:#fff;font-size:11px;font-weight:700;box-shadow:0 4px 12px rgba(0,0,0,0.6);">
      ${escapeHtml(label)}
    </div>
  `;
  return L.divIcon({
    html,
    className: "",
    iconSize: [24, 24],
    iconAnchor: [12, 12],
    popupAnchor: [0, -12],
  });
}

function buildIncidentPopup(incident: Incident): HTMLElement {
  const root = document.createElement("div");
  root.style.cssText = "min-width:210px;max-width:270px;font-size:12px;color:#f1f5f9;";

  const badges = document.createElement("div");
  badges.style.cssText = "display:flex;flex-wrap:wrap;gap:4px;margin-bottom:6px;";

  const tier = document.createElement("span");
  tier.textContent = incident.tier === 1 ? "TIER 1 · LIFE THREAT" : "TIER 2";
  tier.style.cssText = `padding:2px 7px;border-radius:999px;font-size:10px;font-weight:700;background:${
    incident.tier === 1 ? "#dc2626" : "#0284c7"
  };color:#fff;`;
  badges.appendChild(tier);

  const statusPill = document.createElement("span");
  statusPill.textContent = incident.status.toUpperCase();
  statusPill.style.cssText =
    "padding:2px 7px;border-radius:999px;font-size:10px;font-weight:600;background:#1e293b;color:#cbd5e1;border:1px solid #334155;";
  badges.appendChild(statusPill);

  const unv = document.createElement("span");
  unv.textContent = "Unverified";
  unv.style.cssText =
    "padding:2px 7px;border-radius:999px;font-size:10px;font-weight:600;background:rgba(245,158,11,0.18);color:#fde68a;";
  badges.appendChild(unv);

  root.appendChild(badges);

  const title = document.createElement("p");
  title.textContent = incident.title;
  title.style.cssText = "font-weight:600;margin:0 0 6px;line-height:1.35;color:#fff;";
  root.appendChild(title);

  const metrics = document.createElement("div");
  metrics.style.cssText =
    "display:flex;justify-content:space-between;gap:8px;padding:6px 8px;border-radius:8px;background:#1e293b;font-size:11px;";
  metrics.innerHTML = `<span>Priority: <strong style="color:#fda4af">${incident.priority_score.toFixed(
    2
  )}</strong></span><span>Confidence: <strong style="color:#fcd34d">${incident.confidence_score.toFixed(
    2
  )}</strong></span>`;
  root.appendChild(metrics);

  const meta = document.createElement("p");
  meta.textContent = `${incident.reports.length} report(s) · ~${incident.estimated_people_affected} affected${
    incident.location_precision === "approximate_grid" ? " · Approx ~1.1km zone" : ""
  }`;
  meta.style.cssText = "margin:6px 0 0;font-size:11px;color:#94a3b8;";
  root.appendChild(meta);

  return root;
}

export function ReportMap({
  incidents,
  reports,
  resources,
  allocations,
  draftLocation,
  selectedIncidentId,
  selectedReportId,
  isOperator,
  isOnline,
  pickingLocation,
  onTogglePickLocation,
  onPickLocation,
  onSelectIncident,
  onSelectReport,
}: ReportMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const privacyLayerRef = useRef<L.LayerGroup | null>(null);
  const dispatchLayerRef = useRef<L.LayerGroup | null>(null);
  const reportLayerRef = useRef<L.LayerGroup | null>(null);
  const incidentLayerRef = useRef<L.LayerGroup | null>(null);
  const teamLayerRef = useRef<L.LayerGroup | null>(null);
  const draftLayerRef = useRef<L.LayerGroup | null>(null);
  const incidentMarkersRef = useRef<Map<string, L.Marker>>(new Map());
  const reportMarkersRef = useRef<Map<string, L.CircleMarker>>(new Map());

  const [showIncidents, setShowIncidents] = useState(true);
  const [showReports, setShowReports] = useState(false);
  const [showTeams, setShowTeams] = useState(true);
  const [showDispatches, setShowDispatches] = useState(true);
  const [darkBasemap, setDarkBasemap] = useState(true);
  const [layersMenuOpen, setLayersMenuOpen] = useState(false);

  const onPickRef = useRef(onPickLocation);
  const onSelectIncRef = useRef(onSelectIncident);
  const onSelectRepRef = useRef(onSelectReport);

  onPickRef.current = onPickLocation;
  onSelectIncRef.current = onSelectIncident;
  onSelectRepRef.current = onSelectReport;

  const isPublicApproximate = useMemo(
    () =>
      !isOperator &&
      (incidents.some((i) => i.location_precision === "approximate_grid") ||
        reports.some((r) => r.location_precision === "approximate_grid")),
    [isOperator, incidents, reports]
  );

  useEffect(() => {
    if (!containerRef.current || mapRef.current) {
      return;
    }

    const map = L.map(containerRef.current, {
      center: DEFAULT_CENTER,
      zoom: DEFAULT_ZOOM,
      zoomControl: false,
    });

    L.control.zoom({ position: "bottomright" }).addTo(map);

    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    const privacyLayer = L.layerGroup().addTo(map);
    const dispatchLayer = L.layerGroup().addTo(map);
    const reportLayer = L.layerGroup().addTo(map);
    const incidentLayer = L.layerGroup().addTo(map);
    const teamLayer = L.layerGroup().addTo(map);
    const draftLayer = L.layerGroup().addTo(map);

    map.on("click", (event: L.LeafletMouseEvent) => {
      onPickRef.current(
        Number(event.latlng.lat.toFixed(6)),
        Number(event.latlng.lng.toFixed(6))
      );
    });

    mapRef.current = map;
    privacyLayerRef.current = privacyLayer;
    dispatchLayerRef.current = dispatchLayer;
    reportLayerRef.current = reportLayer;
    incidentLayerRef.current = incidentLayer;
    teamLayerRef.current = teamLayer;
    draftLayerRef.current = draftLayer;

    // Ensure Leaflet measures container cleanly after flex layout mounts
    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
    }, 150);

    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      privacyLayerRef.current = null;
      dispatchLayerRef.current = null;
      reportLayerRef.current = null;
      incidentLayerRef.current = null;
      teamLayerRef.current = null;
      draftLayerRef.current = null;
      incidentMarkersRef.current.clear();
      reportMarkersRef.current.clear();
    };
  }, []);

  // Draft marker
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
      radius: 9,
      color: "#fbbf24",
      weight: 2.5,
      dashArray: "4 3",
      fillColor: "#f59e0b",
      fillOpacity: 0.35,
    })
      .bindTooltip("Draft report pin", { direction: "top", className: "rm-map-tooltip" })
      .addTo(layer);
  }, [draftLocation]);

  // Incident markers + Public Privacy Zones
  useEffect(() => {
    const incLayer = incidentLayerRef.current;
    const privLayer = privacyLayerRef.current;
    if (!incLayer || !privLayer) {
      return;
    }
    incLayer.clearLayers();
    privLayer.clearLayers();
    incidentMarkersRef.current.clear();

    if (!showIncidents) {
      return;
    }

    const ordered = [...incidents].sort((a, b) => b.tier - a.tier);
    for (const inc of ordered) {
      const isSelected = inc.id === selectedIncidentId;

      if (inc.location_precision === "approximate_grid") {
        L.circle([inc.centroid_latitude, inc.centroid_longitude], {
          radius: 720,
          color: inc.tier === 1 ? "#ef4444" : "#38bdf8",
          weight: isSelected ? 2 : 1,
          dashArray: "5 5",
          fillColor: inc.tier === 1 ? "#ef4444" : "#38bdf8",
          fillOpacity: isSelected ? 0.14 : 0.07,
        })
          .bindTooltip("Approximate ~1.1 km public privacy zone", {
            className: "rm-map-tooltip",
          })
          .addTo(privLayer);
      }

      const marker = L.marker([inc.centroid_latitude, inc.centroid_longitude], {
        icon: createIncidentDivIcon(inc, isSelected),
        zIndexOffset: inc.tier === 1 ? 600 : 200,
      });
      marker.bindPopup(buildIncidentPopup(inc));
      marker.on("click", () => {
        onSelectIncRef.current(inc.id);
      });
      marker.addTo(incLayer);
      incidentMarkersRef.current.set(inc.id, marker);
    }
  }, [incidents, selectedIncidentId, showIncidents]);

  // Individual report markers
  useEffect(() => {
    const layer = reportLayerRef.current;
    if (!layer) {
      return;
    }
    layer.clearLayers();
    reportMarkersRef.current.clear();

    if (!showReports && !selectedReportId) {
      return;
    }

    const visibleReports = showReports
      ? reports
      : reports.filter((r) => r.id === selectedReportId);

    const ordered = [...visibleReports].sort(
      (a, b) => Number(a.life_danger) - Number(b.life_danger)
    );

    for (const rep of ordered) {
      const isSelected = rep.id === selectedReportId;
      const marker = L.circleMarker([rep.latitude, rep.longitude], {
        radius: rep.life_danger ? (isSelected ? 9 : 6) : isSelected ? 8 : 5,
        color: isSelected ? "#ffffff" : rep.life_danger ? "#991b1b" : "#0284c7",
        weight: isSelected ? 2.5 : 1.5,
        fillColor: rep.life_danger ? "#f87171" : "#38bdf8",
        fillOpacity: 0.85,
      });
      marker.bindTooltip(
        `${rep.life_danger ? "[LIFE DANGER] " : ""}${rep.type}: ${rep.description.slice(0, 70)}…`,
        { direction: "top", className: "rm-map-tooltip" }
      );
      marker.on("click", () => {
        onSelectRepRef.current(rep.id);
      });
      marker.addTo(layer);
      reportMarkersRef.current.set(rep.id, marker);
    }
  }, [reports, selectedReportId, showReports]);

  // Rescue teams & Dispatch vectors (Operator only)
  useEffect(() => {
    const tLayer = teamLayerRef.current;
    const dLayer = dispatchLayerRef.current;
    if (!tLayer || !dLayer) {
      return;
    }
    tLayer.clearLayers();
    dLayer.clearLayers();

    if (!isOperator) {
      return;
    }

    if (showTeams) {
      for (const team of resources) {
        const marker = L.marker([team.latitude, team.longitude], {
          icon: createTeamDivIcon(team),
          zIndexOffset: 400,
        });
        marker.bindTooltip(
          `${team.name} (${team.status}) · ${team.capabilities.join(", ")}`,
          { direction: "top", className: "rm-map-tooltip" }
        );
        marker.addTo(tLayer);
      }
    }

    if (showDispatches) {
      const incById = new Map(incidents.map((i) => [i.id, i]));
      const teamById = new Map(resources.map((r) => [r.id, r]));
      for (const alloc of allocations) {
        if (alloc.status !== "approved" && alloc.status !== "recommended") {
          continue;
        }
        const inc = incById.get(alloc.incident_id);
        const team = teamById.get(alloc.resource_id);
        if (!inc || !team) {
          continue;
        }
        const isApproved = alloc.status === "approved";
        L.polyline(
          [
            [team.latitude, team.longitude],
            [inc.centroid_latitude, inc.centroid_longitude],
          ],
          {
            color: isApproved ? "#10b981" : "#f59e0b",
            weight: isApproved ? 2.5 : 1.75,
            dashArray: isApproved ? undefined : "6 6",
            opacity: isApproved ? 0.85 : 0.6,
          }
        )
          .bindTooltip(
            `${alloc.resource_name} → ${inc.title} (${(alloc.distance_meters / 1000).toFixed(2)} km, ${alloc.status})`,
            { sticky: true, className: "rm-map-tooltip" }
          )
          .addTo(dLayer);
      }
    }
  }, [isOperator, resources, allocations, incidents, showTeams, showDispatches]);

  // Pan to selected incident or report
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedIncidentId) {
      return;
    }
    const marker = incidentMarkersRef.current.get(selectedIncidentId);
    if (!marker) {
      return;
    }
    map.setView(marker.getLatLng(), Math.max(map.getZoom(), 13), { animate: true });
  }, [selectedIncidentId]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedReportId) {
      return;
    }
    const marker = reportMarkersRef.current.get(selectedReportId);
    if (!marker) {
      return;
    }
    map.setView(marker.getLatLng(), Math.max(map.getZoom(), 14), { animate: true });
  }, [selectedReportId]);

  function handleFitAll() {
    const map = mapRef.current;
    if (!map) {
      return;
    }
    const pts: L.LatLngExpression[] = incidents.map((inc) => [
      inc.centroid_latitude,
      inc.centroid_longitude,
    ]);
    if (isOperator) {
      for (const team of resources) {
        pts.push([team.latitude, team.longitude]);
      }
    }
    if (pts.length === 0) {
      map.setView(DEFAULT_CENTER, DEFAULT_ZOOM, { animate: true });
      return;
    }
    const bounds = L.latLngBounds(pts);
    map.fitBounds(bounds, { padding: [48, 48], maxZoom: 14, animate: true });
  }

  return (
    <div className="relative h-full w-full overflow-hidden rounded-2xl border border-slate-800/90 bg-[#070b12] shadow-2xl">
      <div
        ref={containerRef}
        className={`h-full w-full min-h-[380px] ${darkBasemap ? "rm-map-dark" : ""} ${
          pickingLocation ? "cursor-crosshair" : ""
        }`}
      />

      {/* Top-Left Operational Context Pill */}
      <div className="pointer-events-none absolute left-3 top-3 z-[450] flex max-w-[calc(100%-7rem)] flex-wrap items-center gap-2">
        <div className="pointer-events-auto inline-flex items-center gap-2 rounded-xl border border-slate-700/70 bg-[#090d16]/88 px-3 py-1.5 text-[11px] font-medium text-slate-200 shadow-lg backdrop-blur-md">
          {isPublicApproximate ? (
            <>
              <EyeOffIcon className="h-3.5 w-3.5 text-sky-400" />
              <span>Public View · ~1.1 km Grid</span>
            </>
          ) : (
            <>
              <CrosshairIcon className="h-3.5 w-3.5 text-emerald-400" />
              <span>Operator Exact GPS</span>
            </>
          )}
        </div>

        {onTogglePickLocation && (
          <button
            type="button"
            onClick={onTogglePickLocation}
            className={`pointer-events-auto inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-semibold shadow-lg backdrop-blur-md transition ${
              pickingLocation
                ? "border-amber-400/70 bg-amber-500/25 text-amber-100"
                : "border-slate-700/70 bg-[#090d16]/88 text-slate-200 hover:bg-slate-800/90"
            }`}
          >
            <CrosshairIcon className="h-3.5 w-3.5" />
            {pickingLocation ? "Click Map to Drop Pin" : "Pick Pin on Map"}
          </button>
        )}
      </div>

      {/* Top-Right Controls: Fit / Recenter / Layers */}
      <div className="absolute right-3 top-3 z-[450] flex flex-col items-end gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleFitAll}
            title="Fit all incidents & teams in view"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/70 bg-[#090d16]/88 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 shadow-lg backdrop-blur-md hover:bg-slate-800"
          >
            <CompassIcon className="h-3.5 w-3.5 text-sky-400" />
            <span className="hidden sm:inline">Fit View</span>
          </button>

          <button
            type="button"
            onClick={() => setLayersMenuOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-medium shadow-lg backdrop-blur-md transition ${
              layersMenuOpen
                ? "border-sky-500/60 bg-sky-500/20 text-sky-100"
                : "border-slate-700/70 bg-[#090d16]/88 text-slate-200 hover:bg-slate-800"
            }`}
          >
            <LayersIcon className="h-3.5 w-3.5" />
            <span>Layers</span>
          </button>
        </div>

        {layersMenuOpen && (
          <div className="w-48 rounded-xl border border-slate-700/80 bg-[#0c1322]/95 p-2.5 text-xs shadow-2xl backdrop-blur-md">
            <p className="mb-2 px-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Map Layers
            </p>
            <label className="flex cursor-pointer items-center justify-between rounded-lg px-2 py-1.5 hover:bg-slate-800/70">
              <span className="text-slate-200">Incidents ({incidents.length})</span>
              <input
                type="checkbox"
                checked={showIncidents}
                onChange={(e) => setShowIncidents(e.target.checked)}
                className="h-3.5 w-3.5 accent-sky-500"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between rounded-lg px-2 py-1.5 hover:bg-slate-800/70">
              <span className="text-slate-200">Raw Reports ({reports.length})</span>
              <input
                type="checkbox"
                checked={showReports}
                onChange={(e) => setShowReports(e.target.checked)}
                className="h-3.5 w-3.5 accent-sky-500"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between rounded-lg px-2 py-1.5 hover:bg-slate-800/70">
              <span className="text-slate-200">Dark Basemap</span>
              <input
                type="checkbox"
                checked={darkBasemap}
                onChange={(e) => setDarkBasemap(e.target.checked)}
                className="h-3.5 w-3.5 accent-sky-500"
              />
            </label>
            {isOperator && (
              <>
                <label className="flex cursor-pointer items-center justify-between rounded-lg px-2 py-1.5 hover:bg-slate-800/70">
                  <span className="text-slate-200">Rescue Teams ({resources.length})</span>
                  <input
                    type="checkbox"
                    checked={showTeams}
                    onChange={(e) => setShowTeams(e.target.checked)}
                    className="h-3.5 w-3.5 accent-emerald-500"
                  />
                </label>
                <label className="flex cursor-pointer items-center justify-between rounded-lg px-2 py-1.5 hover:bg-slate-800/70">
                  <span className="text-slate-200">Dispatch Vectors</span>
                  <input
                    type="checkbox"
                    checked={showDispatches}
                    onChange={(e) => setShowDispatches(e.target.checked)}
                    className="h-3.5 w-3.5 accent-emerald-500"
                  />
                </label>
              </>
            )}
          </div>
        )}
      </div>

      {/* Bottom-Left Compact Map Legend */}
      <div className="pointer-events-none absolute bottom-3 left-3 z-[450] flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border border-slate-700/70 bg-[#090d16]/88 px-3 py-2 text-[11px] text-slate-300 shadow-lg backdrop-blur-md">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-rose-500/30" />
          Tier 1 Life Threat
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-sky-400" />
          Tier 2
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
          Resolved
        </span>
        {isOperator && (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded bg-emerald-600" />
            Ready Team
          </span>
        )}
      </div>

      {/* Offline Banner Overlay */}
      {!isOnline && (
        <div className="absolute inset-x-3 bottom-14 z-[450] flex items-center gap-2 rounded-xl border border-amber-500/45 bg-amber-950/90 px-3.5 py-2 text-xs text-amber-100 shadow-xl backdrop-blur-md">
          <WifiOffIcon className="h-4 w-4 shrink-0 text-amber-400" />
          <span>
            Offline mode: map tiles may be unavailable, but landmark presets, manual GPS, and
            phone queueing keep working.
          </span>
        </div>
      )}
    </div>
  );
}
