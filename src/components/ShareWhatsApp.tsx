import { useT } from '../state/settings';
import { Icon } from './Icon';

// teilt einen text mit link über whatsapp, in indonesien der übliche kanal. öffnet wa.me erst nach einem tipp,
// es geht nichts automatisch hinaus
export function ShareWhatsApp({ text, url, className = '' }: { text: string; url: string; className?: string }) {
  const { t } = useT();
  const href = `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`;
  return (
    <a className={`btn w-full no-print ${className}`} href={href} target="_blank" rel="noopener noreferrer">
      <Icon name="whatsapp" size={22} />
      {t('share.whatsapp')}
    </a>
  );
}
