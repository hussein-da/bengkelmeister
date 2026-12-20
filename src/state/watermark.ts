import { useEffect, useState } from 'react';
import { storedGet, storedSet } from '../i18n';
import { formatDate, formatTime } from '../lib/format';
import { isDeviceId, newDeviceId, watermarkText } from '../lib/knowhow';
import { useSettings, useT } from './settings';

// kennung entsteht einmal je gerät
export function deviceId(): string {
  const saved = storedGet('bm.device');
  if (isDeviceId(saved)) return saved;
  const id = newDeviceId();
  storedSet('bm.device', id);
  return id;
}

// rolle, gerät und zeit, jede minute neu
export function useWatermark(): string {
  const { t, lang } = useT();
  const { role } = useSettings();
  const [device] = useState(deviceId);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);
  return watermarkText({ role: role ? t(`roles.${role}`) : '-', device, date: formatDate(now, lang), time: formatTime(now, lang) });
}
