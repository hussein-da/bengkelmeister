// kartenkacheln für „partner in der nähe“: die einzige stelle mit der kachel-adresse.
// die csp des servers (server/security.ts) liest den ursprung von hier. nutzungsregeln von openstreetmap:
// sichtbare quellenangabe, kein massenhaftes vorabladen, referrer nicht unterdrücken (kein „no-referrer“)
export const MAP_TILES = {
  url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  maxZoom: 19,
  copyright: 'https://www.openstreetmap.org/copyright',
};

// ursprung der kacheln für die csp (img-src), platzhalter wie {z} und {s} werden ersetzt
export const tileOrigin = (url: string = MAP_TILES.url): string => new URL(url.replace(/\{[a-z]+\}/g, 'a')).origin;
