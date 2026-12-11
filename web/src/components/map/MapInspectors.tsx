import { buildGoogleMapsDirectionsUrl } from '@/lib/data/ulm-catalog';
import type {
  AirSensorNode,
  AutobahnIncident,
  FloodGauge,
  OriginPoint,
  ParkingFacility,
  RankedParking,
  RoadworkFeature,
} from '@/lib/types';
import {
  AlertTriangle,
  Car,
  Clock,
  Construction,
  ExternalLink,
  MapPin,
  Route,
  X,
} from 'lucide-react';
import type { Dispatch, SetStateAction } from 'react';

function formatGermanDate(iso: string | null): string | null {
  if (!iso) return null;
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso.slice(0, 10);
  return dt.toLocaleDateString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Europe/Berlin',
  });
}

export function MapInspectors({
  selectedRanked,
  dark,
  topGarageId,
  onSelectGarage,
  onRouteToGarage,
  origin,
  inspectedRoadwork,
  setInspectedRoadwork,
  inspectedAutobahn,
  inspectedGauge,
  inspectedAir,
  setInspectedAutobahn,
  setInspectedGauge,
  setInspectedAir,
}: {
  selectedRanked: RankedParking | null;
  dark: boolean;
  topGarageId: string | null;
  onSelectGarage: (garageId: string | null) => void;
  onRouteToGarage: (facility: ParkingFacility) => void;
  origin: OriginPoint | null;
  inspectedRoadwork: RoadworkFeature | null;
  setInspectedRoadwork: Dispatch<SetStateAction<RoadworkFeature | null>>;
  inspectedAutobahn: AutobahnIncident | null;
  inspectedGauge: FloodGauge | null;
  inspectedAir: AirSensorNode | null;
  setInspectedAutobahn: Dispatch<SetStateAction<AutobahnIncident | null>>;
  setInspectedGauge: Dispatch<SetStateAction<FloodGauge | null>>;
  setInspectedAir: Dispatch<SetStateAction<AirSensorNode | null>>;
}) {
  return (
    <>
    {/* Inspector: Selected Garage */}
    {selectedRanked && (
      <div
        className={`absolute right-4 bottom-8 left-4 z-20 mx-auto max-w-md rounded-2xl border p-4 shadow-2xl backdrop-blur ${
          dark
            ? 'border-slate-700 bg-slate-900/95 text-slate-100'
            : 'border-[#e5eaeb] bg-white/98 text-[#142024]'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h4 className="truncate text-sm font-bold">
                {selectedRanked.facility.name}
              </h4>
              {selectedRanked.facility.city === 'neu-ulm' && (
                <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                  Neu-Ulm
                </span>
              )}
              {selectedRanked.facility.id === topGarageId && (
                <span className="rounded-md bg-[#ebf5f3] px-2 py-0.5 text-[10px] font-bold text-[#0f6258]">
                  Empfehlung
                </span>
              )}
            </div>
            <p className="mt-0.5 flex items-center gap-1 text-xs text-[#64737b]">
              <MapPin className="h-3 w-3 shrink-0" />
              <span className="truncate">{selectedRanked.facility.address}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => onSelectGarage(null)}
            className={`rounded-lg p-1 transition ${
              dark
                ? 'text-slate-400 hover:bg-slate-800 hover:text-white'
                : 'text-[#75848c] hover:bg-[#f2f5f6] hover:text-[#142024]'
            }`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div
          className={`mt-3 grid grid-cols-3 gap-2 rounded-xl p-2.5 text-center tabular-nums ${
            dark ? 'bg-slate-800/80' : 'bg-[#f6f8f8]'
          }`}
        >
          <div>
            <p className="text-[11px] font-medium text-[#64737b]">
              {selectedRanked.facility.hasRealtime ? 'Frei' : 'Kapazität'}
            </p>
            <p className="text-lg font-bold">
              {selectedRanked.facility.hasRealtime &&
              selectedRanked.facility.vacant !== null
                ? selectedRanked.facility.vacant
                : selectedRanked.facility.total}
            </p>
            <p className="text-[10px] text-[#75848c]">
              {selectedRanked.facility.hasRealtime
                ? `von ${selectedRanked.facility.total}`
                : 'ohne Live-API'}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-medium text-[#64737b]">
              {selectedRanked.driveMinutes !== null ? 'Anfahrt' : 'Auslastung'}
            </p>
            <p className="text-lg font-bold">
              {selectedRanked.driveMinutes !== null
                ? `~${selectedRanked.driveMinutes}m`
                : selectedRanked.facility.occupancyPct !== null
                  ? `${selectedRanked.facility.occupancyPct}%`
                  : 'k. A.'}
            </p>
            <p className="text-[10px] text-[#75848c]">
              {selectedRanked.driveDistanceMeters !== null
                ? `${(selectedRanked.driveDistanceMeters / 1000).toFixed(1).replace('.', ',')} km`
                : 'Live-Stand'}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-medium text-[#64737b]">Fußweg</p>
            <p className="text-lg font-bold">~{selectedRanked.walkMinutes}m</p>
            <p className="text-[10px] text-[#75848c]">
              {selectedRanked.distanceMeters} m
            </p>
          </div>
        </div>

        <p className="mt-2 text-xs text-[#55646b]">{selectedRanked.reason}</p>
        {selectedRanked.facility.note && (
          <p className="mt-1 flex items-center gap-1 text-[11px] text-amber-700">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            {selectedRanked.facility.note}
          </p>
        )}

        <div
          className={`mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-2.5 ${
            dark ? 'border-slate-800' : 'border-[#edf1f2]'
          }`}
        >
          <span className="inline-flex items-center gap-1 text-[11px] text-[#75848c]">
            {selectedRanked.facility.hasRealtime ? (
              <>
                <Clock className="h-3 w-3" /> vor{' '}
                {selectedRanked.facility.ageMinutes} Min
              </>
            ) : (
              <>
                <Car className="h-3 w-3" /> SWU:{' '}
                {selectedRanked.facility.nearestStopName}
              </>
            )}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                onRouteToGarage(selectedRanked.facility);
                onSelectGarage(null);
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-[#0f6258] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0c5048]"
            >
              <Route className="h-3 w-3" />
              Als Ziel
            </button>
            <a
              href={buildGoogleMapsDirectionsUrl(
                selectedRanked.facility.lat,
                selectedRanked.facility.lon,
                origin
              )}
              target="_blank"
              rel="noreferrer"
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                dark
                  ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                  : 'border-[#dfe5e7] bg-[#f8fafa] text-[#27373e] hover:bg-white'
              }`}
            >
              Maps
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      </div>
    )}

    {/* Inspector: Regional Baustelle (BEMaS BW) */}
    {inspectedRoadwork && !selectedRanked && (
      <div
        className={`absolute right-4 bottom-8 left-4 z-20 mx-auto max-w-md rounded-2xl border p-4 shadow-2xl backdrop-blur ${
          dark
            ? 'border-slate-700 bg-slate-900/95 text-slate-100'
            : 'border-[#e5eaeb] bg-white/98 text-[#142024]'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-bold ${
                  inspectedRoadwork.severity === 'closure'
                    ? 'bg-[#fee2e2] text-[#991b1b]'
                    : 'bg-[#fdedd5] text-[#9a5412]'
                }`}
              >
                <Construction className="h-3 w-3" />
                {inspectedRoadwork.severity === 'closure'
                  ? 'Vollsperrung'
                  : 'Baustelle'}
              </span>
              <span className="font-mono text-xs font-bold text-[#0f6258]">
                {inspectedRoadwork.road}
              </span>
            </div>
            <h4 className="mt-1.5 text-sm font-bold">{inspectedRoadwork.title}</h4>
            {inspectedRoadwork.description && (
              <p className="mt-1 text-xs leading-relaxed text-[#55646b]">
                {inspectedRoadwork.description}
              </p>
            )}
            {(inspectedRoadwork.startDate || inspectedRoadwork.endDate) && (
              <p className="mt-2 text-[11px] font-medium text-[#4c5b63] tabular-nums">
                Zeitraum: {formatGermanDate(inspectedRoadwork.startDate) ?? 'aktiv'} –{' '}
                {formatGermanDate(inspectedRoadwork.endDate) ?? 'offen'}
              </p>
            )}
            <p className="mt-1 text-[10px] text-[#75848c]">
              Quelle: MobiData BW / SVZ-BW BEMaS ({inspectedRoadwork.source})
            </p>
          </div>
          <button
            type="button"
            onClick={() => setInspectedRoadwork(null)}
            className={`rounded-lg p-1 transition ${
              dark
                ? 'text-slate-400 hover:bg-slate-800 hover:text-white'
                : 'text-[#75848c] hover:bg-[#f2f5f6] hover:text-[#142024]'
            }`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    )}

    {/* Inspector: Autobahn / Flood Gauge / Air Sensor */}
    {(inspectedAutobahn || inspectedGauge || inspectedAir) &&
      !selectedRanked &&
      !inspectedRoadwork && (
        <div
          className={`absolute right-4 bottom-8 left-4 z-20 mx-auto max-w-sm rounded-2xl border p-3.5 shadow-2xl backdrop-blur ${
            dark
              ? 'border-slate-700 bg-slate-900/95 text-slate-100'
              : 'border-[#e5eaeb] bg-white/98 text-[#142024]'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 text-xs">
              {inspectedAutobahn && (
                <>
                  <p className="font-bold text-[#9a5412]">
                    {inspectedAutobahn.road} ·{' '}
                    {inspectedAutobahn.kind === 'warning'
                      ? 'Verkehrswarnung'
                      : 'Baustelle'}
                  </p>
                  <p className="mt-1 font-semibold">{inspectedAutobahn.title}</p>
                  {inspectedAutobahn.subtitle && (
                    <p className="mt-0.5 text-[#64737b]">
                      {inspectedAutobahn.subtitle}
                    </p>
                  )}
                </>
              )}
              {inspectedGauge && (
                <>
                  <p className="font-bold text-[#0f6258]">
                    Pegel {inspectedGauge.name} ({inspectedGauge.water})
                  </p>
                  <p className="mt-1">
                    {inspectedGauge.stateClassName} (Meldestufe{' '}
                    {inspectedGauge.lhpClass})
                  </p>
                  <p className="mt-1 tabular-nums">
                    {inspectedGauge.waterLevelCm != null && `${inspectedGauge.waterLevelCm} cm`}
                    {inspectedGauge.waterLevelCm != null && inspectedGauge.dischargeM3s != null && ' · '}
                    {inspectedGauge.dischargeM3s != null && `${inspectedGauge.dischargeM3s.toLocaleString('de-DE')} m³/s`}
                  </p>
                  <p className="mt-0.5 text-[#64737b]">
                    Stand {inspectedGauge.measuredAtText ?? inspectedGauge.timestamp}
                  </p>
                  {inspectedGauge.stationLink && (
                    <a href={inspectedGauge.stationLink} target="_blank" rel="noopener noreferrer"
                      className="mt-1 inline-block underline">Pegelstation</a>
                  )}
                </>
              )}
              {inspectedAir && (
                <>
                  <p className="font-bold text-[#146c43]">
                    Sensor.Community #{inspectedAir.id}
                  </p>
                  <p className="mt-1 tabular-nums">
                    PM2.5: {inspectedAir.pm25 ?? '–'} µg/m³ · PM10:{' '}
                    {inspectedAir.pm10 ?? '–'} µg/m³
                  </p>
                  <p className="mt-0.5 text-[#64737b]">
                    Messzeit: {inspectedAir.timestamp} UTC
                  </p>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setInspectedAutobahn(null);
                setInspectedGauge(null);
                setInspectedAir(null);
              }}
              className={`rounded-lg p-1 transition ${
                dark
                  ? 'text-slate-400 hover:bg-slate-800 hover:text-white'
                  : 'text-[#75848c] hover:bg-[#f2f5f6] hover:text-[#142024]'
              }`}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
