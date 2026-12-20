import { CONSUMED_PARAMS, readLinkParams, stripParams } from '../lib/deeplink';
import { parseProfile } from '../lib/profile';
import { startTestFromLink } from './testmode';

// läuft vor allem anderen, auch vor i18n: sprache und rolle aus dem link übernehmen,
// damit ein qr-code auf einem frischen handy ohne onboarding zur maschine führt

function get(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function set(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // speicher gesperrt, dann gilt der link nur für diese seite nicht
  }
}

const { lang, role } = readLinkParams(location.search);
if (lang) set('bm.lang', lang);
if (role) {
  const profile = parseProfile(get('bm.profile'), { role: get('bm.role'), level: get('bm.level'), k3: get('bm.k3') });
  set('bm.profile', JSON.stringify({ ...profile, role }));
}

// ?test=T1-03 schaltet den testmodus ein
startTestFromLink(location.search);

const rest = stripParams(location.search, CONSUMED_PARAMS);
if (rest !== location.search) history.replaceState(history.state, '', `${location.pathname}${rest}${location.hash}`);
