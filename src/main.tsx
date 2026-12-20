// zuerst: sprache und rolle aus dem link übernehmen, bevor i18n startet
import './state/boot';
import { installAudioUnlock } from './lib/audioUnlock';
import { initTheme } from './lib/theme';
import { freshStart, installAppUpdate } from './lib/appUpdate';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// die schrift (inter) liegt als datei im build, siehe index.css
import './index.css';
import { App } from './App';
import { STUDIE, UJI } from './lib/nav';

// ton für das automatische vorlesen beim ersten tipp freigeben (ios)
installAudioUnlock();
// hell, dunkel oder system: wie gewählt anwenden und dem handy folgen
initTheme();
// neue version sofort übernehmen statt erst beim übernächsten laden
installAppUpdate();

// /studie aus dem zwischenspeicher (älterer service worker): den server einmal direkt fragen, er setzt das
// cookie für den jury-zugang, dann weiter zum vr-test
const studie = location.pathname.replace(/\/$/, '').endsWith(STUDIE);
if (studie) {
  void fetch(`${location.pathname}${location.search}`, { credentials: 'same-origin', cache: 'no-store' })
    .catch(() => undefined)
    .finally(() => location.replace(`${location.pathname.replace(/\/studie\/?$/, UJI)}${location.search}`));
}

// ?update=1 verwirft die zwischengespeicherte app, danach lädt die seite neu
void freshStart().then((reloading) => {
  if (reloading || studie) return;
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
