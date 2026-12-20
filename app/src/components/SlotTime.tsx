import { formatTime } from '../lib/format';
import { SLOT_MINUTES, ZONE_DE, zoneLabel } from '../lib/time';
import { useT } from '../state/settings';

// ein slot in der zone des werks (wib, wita, wit) und in deutscher zeit nebeneinander, der meister sieht die deutsche zeit zuerst
// stacked: untereinander, für schmale kacheln
export function SlotTime({ start, first, stacked = false }: { start: Date; first: 'wib' | 'de'; stacked?: boolean }) {
  const { lang, zone } = useT();
  const end = new Date(start.getTime() + SLOT_MINUTES * 60000);
  const show = (zone: string) => `${formatTime(start, lang, zone)}–${formatTime(end, lang, zone)} ${zoneLabel(zone, start, lang)}`;
  const zones = first === 'wib' ? [zone, ZONE_DE] : [ZONE_DE, zone];
  if (stacked) {
    return (
      <span className="flex flex-col tabular-nums">
        <span className="font-bold">{show(zones[0])}</span>
        <span className="text-sm font-normal text-ink-soft">{show(zones[1])}</span>
      </span>
    );
  }
  return (
    <span className="flex flex-wrap gap-x-3 tabular-nums">
      <span className="font-bold">{show(zones[0])}</span>
      <span className="font-normal">{show(zones[1])}</span>
    </span>
  );
}
