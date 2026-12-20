import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Map as LeafletMap } from 'leaflet';
import { PARTNERS } from '../data/partners';
import type { Partner } from '../data/partners';
import { MAP_TILES } from '../lib/mapTiles';
import { sealOf, useAcceptances } from '../state/acceptances';
import { useT } from '../state/settings';
import { useOnline } from '../state/sync';
import { LevelChip, Notice } from './ui';
import { StatusBadge } from './Seal';

// echte karte mit openstreetmap-kacheln (leaflet, lokal im build). leaflet lädt erst, wenn die karte erscheint.
// offline bleibt die liste, statt der karte steht ein hinweis. kacheln werden nicht vorab geladen
export function PartnerMap({ highlight }: { highlight?: string }) {
  const { t, tl } = useT();
  const online = useOnline();
  const acceptances = useAcceptances() ?? [];
  const seal = (p: Partner) => sealOf(p, acceptances);
  const status = (p: Partner) => seal(p).status;
  // kacheln kommen nicht an (netz weg, obwohl der browser online meldet): hinweis statt grauer fläche
  const [failed, setFailed] = useState(false);
  const show = online && !failed;

  return (
    <div className="space-y-3">
      {show ? (
        <MapView highlight={highlight} onFail={() => setFailed(true)} seal={seal} />
      ) : (
        <Notice icon="wifiOff">{t('map.offline')}</Notice>
      )}
      <ol className="space-y-2">
        {PARTNERS.map((p, i) => (
          <li key={p.id} className="flex items-start gap-3">
            <span className={`map-num ${status(p) === 'valid' ? '' : 'map-pin-off'} ${p.id === highlight ? 'map-num-own' : ''}`}>{i + 1}</span>
            <span>
              <span className="block font-semibold">
                {tl(p.name)}
                {p.id === highlight ? ` · ${t('map.yours')}` : ''}
              </span>
              <span className="mt-1 flex flex-wrap items-center gap-2">
                <LevelChip level={p.level}>{t('passport.level', { level: p.level })}</LevelChip>
                <StatusBadge status={status(p)} withdrawnAt={seal(p).withdrawnAt} />
              </span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function MapView({ highlight, onFail, seal }: { highlight?: string; onFail: () => void; seal: (p: Partner) => ReturnType<typeof sealOf> }) {
  const { t, tl } = useT();
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  // inhalt der sprechblasen: leaflet bekommt je pin einen leeren knoten, react füllt ihn (übersetzt, mit chips)
  const [popups, setPopups] = useState<Record<string, HTMLElement>>({});

  useEffect(() => {
    let alive = true;
    let observer: ResizeObserver | undefined;
    (async () => {
      const [{ default: L }] = await Promise.all([import('leaflet'), import('leaflet/dist/leaflet.css')]);
      if (!alive || !box.current) return;
      const m = L.map(box.current, { attributionControl: false, scrollWheelZoom: false, zoomSnap: 0.5 });
      map.current = m;
      let loaded = 0;
      let errors = 0;
      L.tileLayer(MAP_TILES.url, { maxZoom: MAP_TILES.maxZoom })
        .on('tileload', () => loaded++)
        .on('tileerror', () => {
          errors++;
          if (loaded === 0 && errors >= 4) onFail();
        })
        .addTo(m);
      const width = box.current.clientWidth || 320;
      const nodes: Record<string, HTMLElement> = {};
      PARTNERS.forEach((p, i) => {
        const own = p.id === highlight;
        const valid = seal(p).status === 'valid';
        const icon = L.divIcon({
          className: 'map-pin-hit',
          html: `<span class="map-pin ${valid ? '' : 'map-pin-off'} ${own ? 'map-pin-own' : ''}">${i + 1}</span>`,
          iconSize: [48, 48],
          iconAnchor: [24, 44],
          popupAnchor: [0, -40],
        });
        const node = document.createElement('div');
        nodes[p.id] = node;
        L.marker([p.geo.lat, p.geo.lng], { icon, title: `${i + 1}: ${tl(p.name)}`, alt: `${i + 1}: ${tl(p.name)}`, zIndexOffset: own ? 1000 : 0, riseOnHover: true })
          .bindPopup(node, { closeButton: true, minWidth: 160, maxWidth: Math.max(160, Math.min(260, width - 120)), autoPanPaddingTopLeft: [64, 16], autoPanPaddingBottomRight: [16, 32] })
          .addTo(m);
      });
      setPopups(nodes);
      m.fitBounds(
        PARTNERS.map((p) => [p.geo.lat, p.geo.lng] as [number, number]),
        { padding: [56, 56], maxZoom: 12 },
      );
      // die karte steht oft in einem zugeklappten bereich: beim aufklappen die größe neu messen
      observer = new ResizeObserver(() => m.invalidateSize());
      observer.observe(box.current);
    })().catch(onFail);
    return () => {
      alive = false;
      observer?.disconnect();
      map.current?.remove();
      map.current = null;
    };
    // die karte wird einmal gebaut, sprache und status stehen in den react-knoten
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlight]);

  return (
    <div className="map-frame">
      <div ref={box} className="map-box" role="region" aria-label={t('map.alt', { list: PARTNERS.map((p, i) => `${i + 1} ${tl(p.name)}`).join(', ') })} />
      <p className="map-attribution">
        ©{' '}
        <a href={MAP_TILES.copyright} target="_blank" rel="noopener">
          {t('map.attribution')}
        </a>
      </p>
      {PARTNERS.map((p, i) =>
        popups[p.id]
          ? createPortal(
              <div className="space-y-1.5">
                <p className="m-0 font-semibold text-ink">
                  {i + 1}. {tl(p.name)}
                  {p.id === highlight ? ` · ${t('map.yours')}` : ''}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <LevelChip level={p.level}>{t('passport.level', { level: p.level })}</LevelChip>
                  <StatusBadge status={seal(p).status} withdrawnAt={seal(p).withdrawnAt} compact />
                </div>
              </div>,
              popups[p.id],
              p.id,
            )
          : null,
      )}
    </div>
  );
}
