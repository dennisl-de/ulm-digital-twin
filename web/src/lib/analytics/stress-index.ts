import type { RegionalEvent } from '@/lib/feeds/regional';
import {
  estimateDriveMinutes,
  estimateTransitRideMinutes,
  estimateWalkMinutes,
  haversineMeters,
  ULM_DESTINATIONS,
} from '@/lib/data/ulm-catalog';
import type {
  DataConfidence,
  DestinationId,
  MobilityRecommendation,
  NearestStopResult,
  OriginPoint,
  ParkingFacility,
  QuickDecisionAlert,
  RankedParking,
  RouteDestination,
  StressComponent,
  StressIndexResult,
  StressLevel,
  TransitSummary,
  TwinSnapshot,
  WeatherSnapshot,
} from '@/lib/types';

function resolveDestinationTarget(destination: DestinationId | RouteDestination): {
  lat: number;
  lon: number;
  shortName: string;
  city: 'ulm' | 'neu-ulm';
  preferredHubNumber: number;
} {
  if (typeof destination === 'string') {
    return ULM_DESTINATIONS[destination];
  }
  const fallbackHub = destination.preferredHubNumber ?? (destination.city === 'neu-ulm' ? 1403 : 1005);
  return {
    lat: destination.lat,
    lon: destination.lon,
    shortName: destination.shortName,
    city: destination.city ?? (destination.lon > 10.002 && destination.lat < 48.396 ? 'neu-ulm' : 'ulm'),
    preferredHubNumber: fallbackHub,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function computeParkingPressureComponent(
  facilities: ParkingFacility[]
): StressComponent {
  const baseWeight = 0.55;
  const freshInner = facilities.filter(
    (f) =>
      f.hasRealtime &&
      f.vacant !== null &&
      f.occupied !== null &&
      f.source === 'parken-in-ulm' &&
      !f.isStale &&
      f.total > 0
  );
  const pool =
    freshInner.length > 0
      ? freshInner
      : facilities.filter(
          (f) =>
            f.hasRealtime &&
            f.vacant !== null &&
            f.occupied !== null &&
            !f.isStale &&
            f.total > 0
        );

  if (pool.length === 0) {
    return {
      key: 'parking',
      label: 'Parkdruck Innenstadt (Ulm)',
      score: 0,
      baseWeight,
      effectiveWeight: 0,
      available: false,
      detail: 'Keine frischen Live-Parkhausdaten verfügbar',
    };
  }

  const totalCap = pool.reduce((sum, f) => sum + f.total, 0);
  const totalOccupied = pool.reduce((sum, f) => sum + (f.occupied ?? 0), 0);
  const rawOccupancyPct = totalCap > 0 ? (totalOccupied / totalCap) * 100 : 100;

  const openGarages = pool.filter((f) => (f.vacant ?? 0) > 0);
  const openCap = openGarages.reduce((sum, f) => sum + f.total, 0);
  const openOccupied = openGarages.reduce((sum, f) => sum + (f.occupied ?? 0), 0);
  const openOccupancyPct = openCap > 0 ? (openOccupied / openCap) * 100 : 100;

  const openCapacityShare = totalCap > 0 ? openCap / totalCap : 0;
  const weightedOccupancy =
    openCapacityShare >= 0.5
      ? openOccupancyPct * 0.75 + rawOccupancyPct * 0.25
      : rawOccupancyPct;

  const scarceCount = pool.filter(
    (f) =>
      f.status === 'critical' ||
      (f.status === 'full_or_closed' && openCapacityShare < 0.5)
  ).length;
  const scarcityBonus = (scarceCount / pool.length) * 18;

  const score = Math.round(clamp(weightedOccupancy + scarcityBonus, 0, 100));
  const totalVacant = pool.reduce((sum, f) => sum + (f.vacant ?? 0), 0);
  const closedZero = pool.filter((f) => f.status === 'full_or_closed').length;

  return {
    key: 'parking',
    label: 'Parkdruck Innenstadt (Ulm)',
    score,
    baseWeight,
    effectiveWeight: baseWeight,
    available: true,
    detail: `${totalVacant.toLocaleString('de-DE')} freie Plätze in ${openGarages.length} offenen Häusern (Ø ${Math.round(openOccupancyPct)} % belegt${closedZero > 0 ? `, ${closedZero}× 0/zu` : ''})`,
  };
}

export function computeTransitDelayComponent(transit: TransitSummary): StressComponent {
  const baseWeight = 0.3;
  if (transit.totalDepartures === 0) {
    return {
      key: 'transit',
      label: 'ÖPNV & Bus-Stau (SWU)',
      score: 0,
      baseWeight,
      effectiveWeight: 0,
      available: false,
      detail: 'Keine Live-Abfahrten von der SWU verfügbar',
    };
  }

  const avgDelayPoints = clamp((transit.avgDelaySec / 240) * 100, 0, 100);
  const delayedShare = transit.delayedCount / transit.totalDepartures;
  const sharePoints = clamp((delayedShare / 0.5) * 100, 0, 100);
  const score = Math.round(clamp(avgDelayPoints * 0.6 + sharePoints * 0.4, 0, 100));

  return {
    key: 'transit',
    label: 'ÖPNV & Bus-Stau (SWU)',
    score,
    baseWeight,
    effectiveWeight: baseWeight,
    available: true,
    detail: `Ø +${transit.avgDelaySec} s · Bus Ø +${transit.busAvgDelaySec ?? 0} s · ${transit.punctualPct} % pünktlich`,
  };
}

export function computeWeatherFrictionComponent(
  weather: WeatherSnapshot | null
): StressComponent {
  const baseWeight = 0.15;
  if (!weather) {
    return {
      key: 'weather',
      label: 'Wetter-Reibung (DWD)',
      score: 0,
      baseWeight,
      effectiveWeight: 0,
      available: false,
      detail: 'Keine Wetterdaten verfügbar',
    };
  }

  let points = 0;
  const factors: string[] = [];

  if (weather.precipitationMm >= 3) {
    points += 45;
    factors.push(`starker Niederschlag (${weather.precipitationMm} mm)`);
  } else if (weather.precipitationMm >= 0.5) {
    points += 30;
    factors.push(`Niederschlag (${weather.precipitationMm} mm)`);
  } else if (weather.precipitationMm > 0) {
    points += 15;
    factors.push(`leichter Niederschlag (${weather.precipitationMm} mm)`);
  }

  const cond = weather.condition.toLowerCase();
  if (['snow', 'sleet', 'hail', 'thunderstorm'].includes(cond)) {
    points += 30;
    factors.push(weather.conditionLabelDe);
  } else if (cond === 'rain') {
    points += 15;
    if (!factors.some((f) => f.includes('Niederschlag'))) factors.push('Regen');
  } else if (cond === 'fog') {
    points += 15;
    factors.push('Nebel');
  }

  if (weather.visibilityM !== null && weather.visibilityM < 500) {
    points += 25;
    factors.push(`Sicht ${weather.visibilityM} m`);
  } else if (weather.visibilityM !== null && weather.visibilityM < 1000) {
    points += 15;
    factors.push(`Sicht ${weather.visibilityM} m`);
  }

  if (weather.temperatureC <= 0) {
    points += 18;
    factors.push(`Frost (${weather.temperatureC.toFixed(1).replace('.', ',')} °C)`);
  } else if (weather.temperatureC <= 3) {
    points += 8;
    factors.push(`kühl (${weather.temperatureC.toFixed(1).replace('.', ',')} °C)`);
  }

  if (weather.windSpeedKmh >= 45) {
    points += 20;
    factors.push(`starker Wind (${Math.round(weather.windSpeedKmh)} km/h)`);
  } else if (weather.windSpeedKmh >= 28) {
    points += 10;
    factors.push(`Wind ${Math.round(weather.windSpeedKmh)} km/h`);
  }

  const score = Math.round(clamp(points, 0, 100));
  return {
    key: 'weather',
    label: 'Wetter-Reibung (DWD)',
    score,
    baseWeight,
    effectiveWeight: baseWeight,
    available: true,
    detail:
      factors.length > 0
        ? factors.join(' · ')
        : `${weather.temperatureC.toFixed(1).replace('.', ',')} °C · ${weather.conditionLabelDe}`,
  };
}

export function classifyStressLevel(score: number): {
  level: StressLevel;
  label: string;
  summary: string;
} {
  if (score < 35) {
    return {
      level: 'entspannt',
      label: 'Entspannt',
      summary: 'Reichlich Parkplätze in der Innenstadt und ruhiger Betrieb in Ulm & Neu-Ulm.',
    };
  }
  if (score < 65) {
    return {
      level: 'belebt',
      label: 'Belebt',
      summary: 'Spürbarer Betrieb — Kernparkhäuser füllen sich, Alternativen im Blick behalten.',
    };
  }
  if (score < 85) {
    return {
      level: 'angespannt',
      label: 'Angespannt',
      summary: 'Hohe Auslastung oder deutliche Bus-Verzögerungen — Randparkhaus oder Tram prüfen.',
    };
  }
  return {
    level: 'peak',
    label: 'Hochlast / Peak',
    summary: 'Innenstadt am Limit — Einfahrt mit dem Auto lohnt kaum, ÖPNV oder Außenlage wählen.',
  };
}

export function computeStressIndex(
  facilities: ParkingFacility[],
  transit: TransitSummary,
  weather: WeatherSnapshot | null
): StressIndexResult {
  const rawComponents = [
    computeParkingPressureComponent(facilities),
    computeTransitDelayComponent(transit),
    computeWeatherFrictionComponent(weather),
  ];

  const available = rawComponents.filter((c) => c.available);
  const totalAvailableWeight = available.reduce((sum, c) => sum + c.baseWeight, 0);

  const confidence: DataConfidence =
    available.length === 3
      ? 'high'
      : available.length === 2
        ? 'medium'
        : available.length === 1
          ? 'low'
          : 'unavailable';

  if (totalAvailableWeight === 0) {
    return {
      score: 0,
      level: 'entspannt',
      label: 'Keine Daten',
      summary: 'Aktuell ist kein Live-Feed erreichbar — bitte gleich erneut prüfen.',
      confidence,
      components: rawComponents,
    };
  }

  const normalizedComponents = rawComponents.map((comp) => ({
    ...comp,
    effectiveWeight: comp.available
      ? Number((comp.baseWeight / totalAvailableWeight).toFixed(3))
      : 0,
  }));

  const weightedScore = normalizedComponents.reduce(
    (sum, comp) => sum + (comp.available ? comp.score * comp.effectiveWeight : 0),
    0
  );
  const score = Math.round(clamp(weightedScore, 0, 100));
  const meta = classifyStressLevel(score);

  return {
    score,
    level: meta.level,
    label: meta.label,
    summary:
      confidence === 'high'
        ? meta.summary
        : `${meta.summary} (${available.length}/3 Feeds aktiv)`,
    confidence,
    components: normalizedComponents,
  };
}

function parkingBufferForStatus(status: ParkingFacility['status']): number {
  switch (status) {
    case 'open':
      return 2;
    case 'low':
      return 4;
    case 'critical':
      return 9;
    case 'static_only':
      return 4;
    default:
      return 15;
  }
}

export function rankParkingForDestination(
  facilities: ParkingFacility[],
  destination: DestinationId | RouteDestination,
  origin?: OriginPoint | null
): RankedParking[] {
  const target = resolveDestinationTarget(destination);
  const directOriginToDestMeters = origin
    ? haversineMeters(origin.lat, origin.lon, target.lat, target.lon)
    : null;

  return facilities
    .map((facility) => {
      const distanceMeters = haversineMeters(
        facility.lat,
        facility.lon,
        target.lat,
        target.lon
      );
      const walkMinutes = estimateWalkMinutes(distanceMeters);
      const driveDistanceMeters = origin
        ? haversineMeters(origin.lat, origin.lon, facility.lat, facility.lon)
        : null;
      const driveMinutes =
        driveDistanceMeters !== null ? estimateDriveMinutes(driveDistanceMeters) : null;
      const parkingBufferMinutes = parkingBufferForStatus(facility.status);
      const totalCarMinutes =
        driveMinutes !== null ? driveMinutes + parkingBufferMinutes + walkMinutes : null;

      let approachPenalty = 0;
      if (
        origin &&
        driveDistanceMeters !== null &&
        directOriginToDestMeters !== null &&
        directOriginToDestMeters > 600
      ) {
        const extraMeters = Math.max(0, driveDistanceMeters - directOriginToDestMeters);
        approachPenalty = clamp(Math.round(extraMeters / 160), 0, 16);
      }

      if (facility.status === 'full_or_closed') {
        return {
          facility,
          distanceMeters,
          walkMinutes,
          driveDistanceMeters,
          driveMinutes,
          parkingBufferMinutes,
          totalCarMinutes,
          recommendationScore: 0,
          reason: '0 Plätze gemeldet (voll oder geschlossen)',
        };
      }

      const proximityScore = clamp(100 - Math.max(0, walkMinutes - 2) * 5.5, 0, 100);

      if (!facility.hasRealtime || facility.vacant === null || facility.occupancyPct === null) {
        const sizeScore = clamp(
          (Math.log10(facility.total + 1) / Math.log10(1100)) * 100,
          0,
          100
        );
        const recommendationScore = Math.round(
          clamp(proximityScore * 0.55 + sizeScore * 0.25 - approachPenalty, 1, 78)
        );
        return {
          facility,
          distanceMeters,
          walkMinutes,
          driveDistanceMeters,
          driveMinutes,
          parkingBufferMinutes,
          totalCarMinutes,
          recommendationScore,
          reason: `${facility.total.toLocaleString('de-DE')} Plätze · ~${walkMinutes} Min zu Fuß (ohne Live-API)`,
        };
      }

      const capacityHeadroom = clamp(
        (Math.log10(facility.vacant + 1) / Math.log10(400)) * 100,
        0,
        100
      );
      const freeRatioScore = clamp((100 - facility.occupancyPct) * 1.25, 0, 100);
      const stalePenalty = facility.isStale ? 25 : 0;

      const recommendationScore = Math.round(
        clamp(
          proximityScore * 0.5 +
            capacityHeadroom * 0.35 +
            freeRatioScore * 0.15 -
            stalePenalty -
            approachPenalty,
          0,
          100
        )
      );

      let reason: string;
      if (facility.isStale) {
        reason = `Veraltete Meldung (${facility.ageMinutes} Min)`;
      } else if (facility.status === 'critical') {
        reason = `Nur noch ${facility.vacant} frei — Risiko bei Anfahrt`;
      } else if (origin && totalCarMinutes !== null && walkMinutes <= 7 && facility.vacant >= 80) {
        reason = `~${totalCarMinutes} Min gesamt (${driveMinutes}m Fahrt + ${walkMinutes}m Fuß) · ${facility.vacant} frei`;
      } else if (walkMinutes <= 6 && facility.vacant >= 80) {
        reason = `Top-Wahl: ${walkMinutes} Min zu Fuß & ${facility.vacant} freie Plätze`;
      } else {
        reason = `${facility.vacant} frei (${100 - facility.occupancyPct} %) · ${walkMinutes} Min bis ${target.shortName}`;
      }

      return {
        facility,
        distanceMeters,
        walkMinutes,
        driveDistanceMeters,
        driveMinutes,
        parkingBufferMinutes,
        totalCarMinutes,
        recommendationScore,
        reason,
      };
    })
    .sort((a, b) => {
      if (b.recommendationScore !== a.recommendationScore) {
        return b.recommendationScore - a.recommendationScore;
      }
      return (b.facility.vacant ?? 0) - (a.facility.vacant ?? 0);
    });
}

export function buildMobilityRecommendation(
  destination: DestinationId | RouteDestination,
  stressIndex: StressIndexResult,
  rankedParking: RankedParking[],
  transit: TransitSummary,
  weather: WeatherSnapshot | null,
  origin?: OriginPoint | null,
  nearestStop?: NearestStopResult | null
): MobilityRecommendation {
  const dest = resolveDestinationTarget(destination);
  const topLive =
    rankedParking.find(
      (r) => r.facility.hasRealtime && r.facility.status !== 'full_or_closed'
    ) ?? null;
  const topAny =
    rankedParking.find((r) => r.facility.status !== 'full_or_closed') ?? null;
  const top =
    dest.city === 'neu-ulm' && topAny && topAny.walkMinutes <= 6
      ? topAny
      : topLive ?? topAny;

  const parkingScore =
    stressIndex.components.find((c) => c.key === 'parking')?.score ?? 0;

  const estimatedCarMinutes = top?.totalCarMinutes ?? null;
  let estimatedTransitMinutes: number | null = null;
  if (origin) {
    const directDist = haversineMeters(origin.lat, origin.lon, dest.lat, dest.lon);
    if (directDist <= 900) {
      estimatedTransitMinutes = estimateWalkMinutes(directDist);
    } else if (nearestStop && nearestStop.departures.length > 0) {
      const nextWaitMin = Math.min(
        15,
        Math.max(1, Math.round(nearestStop.departures[0].countdownSec / 60))
      );
      const rideMin = estimateTransitRideMinutes(directDist);
      const delayMin = Math.round(nearestStop.avgDelaySec / 60);
      estimatedTransitMinutes = nearestStop.walkMinutes + nextWaitMin + rideMin + delayMin + 3;
    } else {
      estimatedTransitMinutes = 5 + estimateTransitRideMinutes(directDist) + 4;
    }
  }

  const reasons: string[] = [];
  if (top) {
    const avail =
      top.facility.hasRealtime && top.facility.vacant !== null
        ? `${top.facility.vacant} frei`
        : `${top.facility.total} Pl. (ohne Live-API)`;
    reasons.push(`Bestes Parkhaus: ${top.facility.name} (${avail}, ~${top.walkMinutes} Min Fußweg)`);
  }
  if (transit.totalDepartures > 0) {
    reasons.push(`SWU: ${transit.punctualPct} % pünktlich · Bus Ø +${transit.busAvgDelaySec ?? 0} s`);
  }
  if (weather) {
    reasons.push(`${weather.temperatureC.toFixed(1).replace('.', ',')} °C · ${weather.conditionLabelDe}`);
  }

  if (!top || parkingScore >= 78) {
    return {
      mode: 'oepnv',
      headline: `Besser mit SWU ÖPNV Richtung ${dest.shortName}`,
      subline: 'Parkdruck in der Innenstadt ist hoch — Tram & Bus sparen Parkplatzsuche.',
      topGarageId: top?.facility.id ?? null,
      bestHubNumber: nearestStop?.stopNumber ?? dest.preferredHubNumber,
      estimatedCarMinutes,
      estimatedTransitMinutes,
      reasons,
    };
  }

  if (
    parkingScore >= 52 ||
    (estimatedCarMinutes !== null &&
      estimatedTransitMinutes !== null &&
      estimatedTransitMinutes <= estimatedCarMinutes)
  ) {
    return {
      mode: 'abwaegen',
      headline: `Abwägen: ${top.facility.name} oder SWU ÖPNV`,
      subline:
        estimatedCarMinutes !== null && estimatedTransitMinutes !== null
          ? `Auto ~${estimatedCarMinutes} Min vs. ÖPNV ~${estimatedTransitMinutes} Min Richtung ${dest.shortName}.`
          : `Kernlage füllt sich — ${top.facility.name} liegt ~${top.walkMinutes} Min vom Ziel entfernt.`,
      topGarageId: top.facility.id,
      bestHubNumber: nearestStop?.stopNumber ?? dest.preferredHubNumber,
      estimatedCarMinutes,
      estimatedTransitMinutes,
      reasons,
    };
  }

  const freeSnippet =
    top.facility.hasRealtime && top.facility.vacant !== null && top.facility.occupancyPct !== null
      ? `${top.facility.vacant} freie Plätze (${100 - top.facility.occupancyPct} % frei)`
      : `${top.facility.total} Stellplätze (keine Live-API in Neu-Ulm)`;

  return {
    mode: 'auto',
    headline: `Auto entspannt — Tipp: ${top.facility.name}`,
    subline:
      estimatedCarMinutes !== null
        ? `${freeSnippet} · ca. ${estimatedCarMinutes} Min gesamt ab ${origin?.label ?? 'Start'}.`
        : `${freeSnippet} und ~${top.walkMinutes} Min bis ${dest.shortName}.`,
    topGarageId: top.facility.id,
    bestHubNumber: nearestStop?.stopNumber ?? dest.preferredHubNumber,
    estimatedCarMinutes,
    estimatedTransitMinutes,
    reasons,
  };
}

type QuickDecisionSnapshot = Pick<
  TwinSnapshot,
  'generatedAtIso' | 'stressIndex' | 'transit' | 'roadworks' | 'autobahn' |
  'quickAlerts' | 'swuParkAndRide' | 'swuParkAndRideDepartures'
>;

const alertPriority: Record<QuickDecisionAlert['kind'], number> = {
  nina: 0,
  road: 1,
  event: 2,
};

function isParkAndRide(facility: ParkingFacility) {
  // The upstream adapter also uses this type for ordinary off-street car parks.
  return facility.type === 'park_and_ride' &&
    /\bp\s*[+&]\s*r\b|\bpark\s*(?:[+&]|and|und)\s*ride\b/i.test(facility.name);
}

export function buildQuickDecision(
  snapshot: QuickDecisionSnapshot,
  rankedParking: RankedParking[]
): { recommendation: string; alerts: QuickDecisionAlert[] } {
  const snapshotTime = Date.parse(snapshot.generatedAtIso);
  const roadAlerts: QuickDecisionAlert[] = snapshot.roadworks
    .filter((road) => road.severity === 'closure' || road.isMajorBottleneck)
    .filter((road) => {
      const start = Date.parse(road.startDate ?? '');
      const end = Date.parse(road.endDate ?? '');
      return !(start > snapshotTime || end < snapshotTime);
    })
    .sort((a, b) => Number(Boolean(b.isMajorBottleneck)) - Number(Boolean(a.isMajorBottleneck)))
    .map((road) => ({ id: road.id, kind: 'road', title: `${road.road} · ${road.title}` }));

  for (const warning of snapshot.autobahn.filter((incident) => incident.kind === 'warning')) {
    roadAlerts.push({ id: warning.id, kind: 'road', title: `${warning.road} · ${warning.title}` });
  }

  const alerts = [...(snapshot.quickAlerts ?? []), ...roadAlerts]
    .sort((a, b) => alertPriority[a.kind] - alertPriority[b.kind])
    .filter((alert, index, list) =>
      list.findIndex((other) => other.kind === alert.kind && other.id === alert.id) === index
    )
    .slice(0, 3);

  const free = rankedParking.filter(({ facility }) =>
    facility.city === 'ulm' && facility.hasRealtime && !facility.isStale &&
    facility.status !== 'full_or_closed' && (facility.vacant ?? 0) > 0
  );
  const garage = free.find(({ facility }) => !isParkAndRide(facility));
  const parking = snapshot.stressIndex.components.find((component) => component.key === 'parking');
  const highPressure = Boolean(parking?.available && parking.score >= 78);
  const transitHubs = snapshot.transit.hubs.filter((hub) => hub.departures.length > 0);

  if (highPressure || !garage) {
    const staticParkAndRide = rankedParking.filter(({ facility }) =>
      facility.city === 'ulm' && !facility.hasRealtime && facility.total > 0
    );
    for (const { facility } of [...free, ...staticParkAndRide]) {
      if (!isParkAndRide(facility)) continue;
      const hub = transitHubs.find((candidate) =>
        candidate.stopNumber === facility.nearestStopNumber &&
        haversineMeters(candidate.lat, candidate.lon, facility.lat, facility.lon) <= 600
      );
      const departure = hub?.departures[0];
      if (!hub || !departure) continue;

      const capacity = facility.hasRealtime
        ? `${facility.vacant} frei`
        : 'Belegung unbekannt';
      return {
        recommendation: `${facility.name} (${capacity}) · Linie ${departure.routeName} ab ${hub.name}`,
        alerts,
      };
    }

    for (const site of snapshot.swuParkAndRide ?? []) {
      const hub = snapshot.swuParkAndRideDepartures?.find((item) =>
        item.stopNumber === site.stopNumber
      );
      const departure = hub?.departures.find((item) => item.routeName === site.line);
      if (hub && departure) {
        return {
          recommendation: `${site.name} (Belegung unbekannt) · Linie ${site.line} ab ${hub.name}`,
          alerts,
        };
      }
    }

    if (transitHubs.length > 0) {
      return {
        recommendation: highPressure ? 'Hoher Parkdruck in Ulm · SWU prüfen' : 'SWU-Abfahrten prüfen',
        alerts,
      };
    }
  }

  const availableParking = garage ?? free[0];
  return {
    recommendation: availableParking
      ? `${availableParking.facility.name} · ${availableParking.facility.vacant} freie Plätze`
      : 'Keine bestätigten freien Plätze oder SWU-Abfahrten',
    alerts,
  };
}


export function getTrafficEvents(events: RegionalEvent[], now: Date): RegionalEvent[] {
  return events.filter((event) => {
    const start = Date.parse(event.start_iso);
    const end = Date.parse(event.end_iso ?? event.start_iso);
    return event.expected_impact === 'high' &&
      now.getTime() >= start - 2 * 3_600_000 && now.getTime() <= end + 3_600_000;
  });
}

export function applyEventImpact(index: StressIndexResult, events: RegionalEvent[]): StressIndexResult {
  if (index.confidence === 'unavailable' || events.length === 0) return index;
  const score = Math.min(100, index.score + Math.min(12, 6 * events.length));
  return {
    ...index,
    score,
    ...classifyStressLevel(score),
    summary: `${index.summary} · Erhöhtes Verkehrsaufkommen bei ${events[0].venue_name} erwartet.`,
  };
}
