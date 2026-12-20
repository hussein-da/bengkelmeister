import { Icon } from '../components/Icon';
import { Notice, PageTitle, Section, Skeleton } from '../components/ui';
import { BUILTIN_MODELS } from '../data/machines';
import { useInstructions } from '../data/repo';
import { navigate } from '../router';
import { useLearning } from '../state/learning';
import { useT } from '../state/settings';

// vr-training: je maschine eine liste der aufgaben, ein tipp startet. der direktlink /training/<maschine>/<aufgabe> überspringt die wahl
export function TrainingChooser() {
  const { t, tl } = useT();
  const { items, loading } = useInstructions();
  const { learning } = useLearning();
  // die vm-200 steht zuletzt, wie in „meine anleitungen“: im feld arbeiten die techniker an den anderen maschinen
  const models = [...BUILTIN_MODELS.slice(1), BUILTIN_MODELS[0]];
  return (
    <div className="space-y-6">
      <div className="flex items-start gap-1">
        <button type="button" className="icon-btn -ml-3" aria-label={t('common.back')} onClick={() => navigate('/learn')}>
          <Icon name="back" />
        </button>
        <div className="min-w-0 flex-1 pt-1">
          <PageTitle hint={t('training.chooseHint')}>{t('training.chooseTitle')}</PageTitle>
        </div>
      </div>
      {!learning.examPassedAt && (
        <Notice icon="badge">{t('training.examAny')}</Notice>
      )}
      {loading && <Skeleton lines={3} />}
      {!loading &&
        models.map((m) => {
          const tasks = items.filter((i) => i.machineId === m.id && i.source === 'builtin');
          if (tasks.length === 0) return null;
          return (
            <Section key={m.id} id={`tr-${m.id}`} title={`${tl(m.name)} · ${tl(m.type)}`}>
              <ul className="list">
                {tasks.map((ins) => (
                  <li key={ins.id}>
                    <button type="button" className="row-link" onClick={() => navigate(`/training/${m.id}/${ins.id}`)}>
                      <span className="icon-tile">
                        <Icon name="cube" size={22} />
                      </span>
                      <span className="min-w-0 flex-1 leading-snug font-semibold">{tl(ins.title)}</span>
                      <Icon name="forward" size={20} />
                    </button>
                  </li>
                ))}
              </ul>
            </Section>
          );
        })}
    </div>
  );
}
