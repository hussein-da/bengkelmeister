import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, ReactNode } from 'react';
import { AcceptanceBadge, AcceptanceDetails, AcceptanceRow, useAcceptanceInfo, useMeasureName, useNoteText } from '../../components/AcceptanceParts';
import { Icon } from '../../components/Icon';
import { PartnerPicker } from '../../components/PartnerPicker';
import { Disclosure, EmptyState, Notice, PageTitle, Section, Skeleton } from '../../components/ui';
import { addAcceptancePhoto, getSession, submitAcceptance } from '../../db/store';
import { canPartnerEdit, isClosed, lastCorrection, rejection, submissionGaps } from '../../lib/acceptance';
import type { Acceptance, Measurement, Submission, SubmissionGap } from '../../lib/acceptance';
import type { Instruction } from '../../lib/instruction';
import { showToast } from '../../lib/toast';
import { navigate } from '../../router';
import { ALL_PARTNERS, sealOf, setSealPartner, useAcceptances, useCurrentPartner, useEnsurePartnerDemo, usePartnerFilter } from '../../state/acceptances';
import { sealAllowsWork } from '../../lib/seal';
import { usePartnerWork } from '../../state/partnerData';
import { useT } from '../../state/settings';

// kontrollen der gewählten werkstatt in abschnitten, die genau den kacheln der übersicht entsprechen
export function PartnerAcceptances() {
  const { t } = useT();
  const [filter, setFilter] = usePartnerFilter();
  useEnsurePartnerDemo();
  const { ready, acceptances, work } = usePartnerWork(filter);
  const all = filter === ALL_PARTNERS;
  const row = (a: Acceptance) => <AcceptanceRow key={a.id} acceptance={a} todo={canPartnerEdit(a)} showWorkshop={all} onOpen={() => navigate(`/partner/acceptance/${a.id}`)} />;
  const done = acceptances.filter(isClosed).sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return (
    <div className="space-y-6">
      <PageTitle hint={t('accept.partnerIntroShort')}>{t('nav.acceptances')}</PageTitle>
      <PartnerPicker allowAll value={filter} onChange={setFilter} />
      {!ready && <Skeleton lines={2} />}
      {ready && acceptances.length === 0 && <EmptyState icon="check">{t('accept.none')}</EmptyState>}
      {ready && acceptances.length > 0 && (
        <Section title={`${t('overview.todoChecks')} · ${work.todo.length}`}>
          {work.todo.length > 0 ? <ul className="list">{work.todo.map(row)}</ul> : <p className="text-ink-soft">{t('overview.nothing')}</p>}
        </Section>
      )}
      {ready && work.waiting.length > 0 && (
        <Section title={`${t('overview.atMaster')} · ${work.waiting.length}`}>
          <ul className="list">{work.waiting.map(row)}</ul>
        </Section>
      )}
      {ready && done.length > 0 && (
        <Disclosure plain icon="check" summary={`${t('accept.done')} · ${done.length}`}>
          <ul className="list">{done.map(row)}</ul>
        </Disclosure>
      )}
    </div>
  );
}

// je kat.-c-aufgabe sind die beiden wichtigsten messwerte vorgegeben
const PRESETS: Record<string, Measurement[]> = {
  'vm-200-heating': [
    { key: 'jawTemperature', value: '', unit: '°C' },
    { key: 'elementResistance', value: '', unit: 'Ω' },
  ],
  'bs-1-contactor': [
    { key: 'insulation', value: '', unit: 'MΩ' },
    { key: 'earthResistance', value: '', unit: 'Ω' },
  ],
  'ra-6-brake': [
    { key: 'brakeCurrent', value: '', unit: 'A' },
    { key: 'insulation', value: '', unit: 'MΩ' },
  ],
};
const presetsFor = (instructionId: string): Measurement[] => PRESETS[instructionId]?.map((m) => ({ ...m })) ?? [{ key: 'custom', label: '', value: '', unit: '' }];

// teilenummern aus der anleitung als vorschlag
const partsOf = (ins: Instruction | undefined): string[] => ins?.steps.flatMap((s) => (s.partNumber ? [s.partNumber] : [])) ?? [];

function SubmitForm({ acceptance: a, ins, partnerId, children }: { acceptance: Acceptance; ins?: Instruction; partnerId: string; children?: ReactNode }) {
  const { t, tl } = useT();
  const measureName = useMeasureName();
  const [measurements, setMeasurements] = useState<Measurement[]>(a.submission?.measurements ?? presetsFor(a.instructionId));
  const [parts, setParts] = useState((a.submission?.parts ?? partsOf(ins)).join(', '));
  const [k3, setK3] = useState(a.submission?.k3LicenceNumber ?? '');
  const [gaps, setGaps] = useState<SubmissionGap[]>([]);
  const [failed, setFailed] = useState(false);
  const [stepId, setStepId] = useState(ins?.steps[0]?.id ?? '');
  const [device, setDevice] = useState('');
  const [phoneBan, setPhoneBan] = useState(false);
  const [added, setAdded] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    let alive = true;
    void getSession(a.id).then((s) => alive && setPhoneBan(s?.phoneBan ?? false), () => undefined);
    return () => {
      alive = false;
    };
  }, [a.id]);

  const set = (i: number, p: Partial<Measurement>) => {
    setMeasurements((list) => list.map((m, n) => (n === i ? { ...m, ...p } : m)));
    setGaps([]);
  };
  const submit = async () => {
    const submission: Submission = { partnerId, measurements, parts: parts.split(/[,;\n]/), k3LicenceNumber: k3 };
    const missing = submissionGaps(submission);
    setGaps(missing);
    if (missing.length > 0 || busy.current) return;
    busy.current = true;
    try {
      await submitAcceptance(a.id, submission);
      showToast(t('toast.checkSent'));
    } catch {
      setFailed(true);
    } finally {
      busy.current = false;
    }
  };
  const onPhoto = async (e: ChangeEvent<HTMLInputElement>) => {
    const blob = e.target.files?.[0];
    e.target.value = '';
    if (!blob) return;
    try {
      await addAcceptancePhoto(a.id, stepId, blob, phoneBan ? device.trim() : undefined);
      setAdded(true);
    } catch {
      setFailed(true);
    }
  };
  const photoDisabled = phoneBan && !device.trim();

  return (
    <div className="flex flex-1 flex-col gap-4">
      <section className="card space-y-3" aria-labelledby="meas-h">
        <h2 id="meas-h" className="font-bold">
          {t('accept.measurements')}
        </h2>
        {measurements.map((m, i) => (
          <div key={i} className="space-y-2 border-t border-line pt-3 first-of-type:border-t-0 first-of-type:pt-0">
            {m.key === 'custom' ? (
              <div>
                <label htmlFor={`m-label-${i}`} className="mb-1 block text-sm font-semibold">
                  {t('accept.measureName')}
                </label>
                <input id={`m-label-${i}`} className="field" value={m.label ?? ''} onChange={(e) => set(i, { label: e.target.value })} />
              </div>
            ) : (
              <p className="font-semibold">{measureName(m)}</p>
            )}
            <div className="grid grid-cols-[1fr_6rem] gap-2">
              <div>
                <label htmlFor={`m-value-${i}`} className="mb-1 block text-sm font-semibold">
                  {t('accept.value')}
                </label>
                <input id={`m-value-${i}`} className="field tabular" inputMode="decimal" value={m.value} onChange={(e) => set(i, { value: e.target.value })} />
              </div>
              <div>
                <label htmlFor={`m-unit-${i}`} className="mb-1 block text-sm font-semibold">
                  {t('accept.unit')}
                </label>
                <input id={`m-unit-${i}`} className="field" value={m.unit} onChange={(e) => set(i, { unit: e.target.value })} />
              </div>
            </div>
          </div>
        ))}
        <button type="button" className="btn btn-ghost -ml-2" onClick={() => setMeasurements((l) => [...l, { key: 'custom', label: '', value: '', unit: '' }])}>
          <Icon name="plus" />
          {t('accept.addMeasure')}
        </button>
      </section>

      <section className="card space-y-3" aria-labelledby="parts-h">
        <h2 id="parts-h" className="font-bold">
          {t('accept.partsAndLicence')}
        </h2>
        <div>
          <label htmlFor="a-parts" className="mb-1 block text-sm font-semibold">
            {t('accept.parts')}
          </label>
          <input id="a-parts" className="field" value={parts} onChange={(e) => (setParts(e.target.value), setGaps([]))} />
        </div>
        <div>
          <label htmlFor="a-k3" className="mb-1 block text-sm font-semibold">
            {t('accept.k3')}
          </label>
          <input id="a-k3" className="field" autoComplete="off" value={k3} placeholder="K3-2025-0412" onChange={(e) => (setK3(e.target.value), setGaps([]))} />
        </div>
      </section>

      {/* fotos der reparatur hängen schon an. ergänzen nur bei bedarf */}
      {ins && (
        <Disclosure icon="camera" summary={t('accept.addPhotoShort')} open={added || undefined}>
          <div className="space-y-3">
            <p className="text-sm text-ink-soft">{t('accept.attached')}</p>
            <div>
              <label htmlFor="a-step" className="mb-1 block text-sm font-semibold">
                {t('accept.photoStep')}
              </label>
              <select id="a-step" className="field" value={stepId} onChange={(e) => setStepId(e.target.value)}>
                {ins.steps.map((s, i) => (
                  <option key={s.id} value={s.id}>
                    {t('accept.step', { n: i + 1, title: tl(s.title) })}
                  </option>
                ))}
              </select>
            </div>
            {phoneBan && (
              <div>
                <label htmlFor="a-device" className="mb-1 block text-sm font-semibold">
                  {t('proof.deviceLabel')}
                </label>
                <input id="a-device" className="field" autoComplete="off" value={device} placeholder="WG-07" onChange={(e) => setDevice(e.target.value)} />
              </div>
            )}
            <label className={`btn w-full ${photoDisabled ? 'cursor-not-allowed opacity-55' : 'cursor-pointer'}`}>
              <Icon name="camera" />
              <span>{phoneBan ? t('proof.takePhotoPlant') : t('proof.takePhoto')}</span>
              <input type="file" accept="image/*" capture="environment" className="sr-only" disabled={photoDisabled} onChange={(e) => void onPhoto(e)} />
            </label>
            {added && (
              <p role="status" className="flex items-center gap-2 font-semibold text-ok-strong">
                <Icon name="check" size={20} />
                {t('accept.photoAdded')}
              </p>
            )}
          </div>
        </Disclosure>
      )}

      {children}

      {/* die eine hauptaktion im daumenbereich, fehlende angaben direkt darüber */}
      <div className="guide-nav sticky -bottom-6 -mx-4 mt-auto -mb-6 space-y-2 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        {gaps.length > 0 && (
          <div role="alert">
            <Notice tone="warn">
              {t('accept.gapsTitle')} {gaps.map((g) => t(`accept.gaps.${g}`)).join(' ')}
            </Notice>
          </div>
        )}
        {failed && <Notice tone="warn">{t('common.error')}</Notice>}
        <button type="button" className="btn btn-primary btn-lg w-full" onClick={() => void submit()}>
          <Icon name="send" />
          {t('accept.submit')}
        </button>
      </div>
    </div>
  );
}

export function PartnerAcceptance({ id }: { id: string }) {
  const { t, tl } = useT();
  const [current] = useCurrentPartner();
  const all = useAcceptances();
  const info = useAcceptanceInfo();
  const noteText = useNoteText();
  const a = all?.find((x) => x.id === id);
  if (!a) return all === null ? <Skeleton lines={3} /> : <Notice tone="warn">{t('accept.unknown')}</Notice>;
  const x = info(a);
  if (x.loading) return <Skeleton lines={3} />;
  const correction = a.status === 'correction' ? lastCorrection(a) : a.status === 'rejected' ? rejection(a) : undefined;
  const noteTitle = t(a.status === 'rejected' ? 'accept.rejected' : 'accept.correctionTitle');
  const editable = canPartnerEdit(a);
  const head = (
    <>
      <div className="flex items-start gap-1">
        <button type="button" className="icon-btn -ml-3" aria-label={t('common.back')} onClick={() => navigate('/partner/acceptances')}>
          <Icon name="back" />
        </button>
        <div className="min-w-0 flex-1 pt-1">
          <PageTitle hint={[x.machine, x.plant].filter(Boolean).join(' · ')}>{x.title}</PageTitle>
        </div>
      </div>
      <p className="flex flex-wrap gap-1">
        <AcceptanceBadge acceptance={a} />
      </p>
      {correction?.notes && (
        <section className="safety" aria-label={noteTitle}>
          <Icon name="warn" size={28} />
          <div>
            <p className="font-bold">{noteTitle}</p>
            <ul className="list-disc pl-5">
              {correction.notes.map((n, i) => (
                <li key={i}>{noteText(n)}</li>
              ))}
            </ul>
          </div>
        </section>
      )}
      {a.status === 'submitted' && <Notice>{t('accept.submitted')}</Notice>}
    </>
  );
  // ohne gültiges siegel geht keine kontrolle an den meister, der ausweg ist die auffrischung
  const workshop = x.partner ?? current;
  const seal = sealOf(workshop, all ?? []).status;
  if (editable && !sealAllowsWork(seal))
    return (
      <div className="flex flex-1 flex-col gap-4">
        {head}
        <Disclosure plain icon="list" summary={t('accept.showProofs')}>
          <AcceptanceDetails acceptance={a} />
        </Disclosure>
        <div className="guide-nav sticky -bottom-6 -mx-4 mt-auto -mb-6 space-y-2 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <Notice tone="warn" icon="lock">
            {t('accept.sealBlocked', { name: tl(workshop.name), status: t(`seal.status.${seal}`) })}
          </Notice>
          <button
            type="button"
            className="btn btn-primary btn-lg w-full"
            onClick={() => {
              setSealPartner(workshop.id);
              navigate('/learn');
            }}
          >
            <Icon name="learn" />
            {t('seal.renewTitle')}
          </button>
        </div>
      </div>
    );
  // solange der partner ergänzt, stehen die nachweise zugeklappt unter dem formular
  if (editable)
    return (
      <div className="flex flex-1 flex-col gap-4">
        {head}
        <SubmitForm key={`${a.id}:${a.history.length}`} acceptance={a} ins={x.ins} partnerId={x.partner?.id ?? current.id}>
          <Disclosure plain icon="list" summary={t('accept.showProofs')}>
            <AcceptanceDetails acceptance={a} />
          </Disclosure>
        </SubmitForm>
      </div>
    );
  return (
    <div className="space-y-4">
      {head}
      <AcceptanceDetails acceptance={a} />
    </div>
  );
}
