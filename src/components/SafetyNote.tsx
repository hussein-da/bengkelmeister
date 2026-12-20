import { safetyLevel, stripSignal } from '../lib/safety';
import type { SafetyLevel } from '../lib/safety';
import type { L10n } from '../lib/types';
import { useT } from '../state/settings';
import { Icon } from './Icon';

// kopfzeile mit warndreieck und signalwort: gefahr rot, warnung gelb, hinweis werkstattblau
export function SignalBox({ level, children }: { level: SafetyLevel; children: React.ReactNode }) {
  const { t } = useT();
  return (
    <div className={`signal signal-${level}`} role="note">
      <p className="signal-head">
        <Icon name="warn" size={22} />
        <span>{t(`guide.signal.${level}`)}</span>
      </p>
      <div className="signal-body">{children}</div>
    </div>
  );
}

export function SafetyNote({ text }: { text: L10n }) {
  const { tl } = useT();
  return (
    <SignalBox level={safetyLevel(text)}>
      <p>{stripSignal(tl(text))}</p>
    </SignalBox>
  );
}
