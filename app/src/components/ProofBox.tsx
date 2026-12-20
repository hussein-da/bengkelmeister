import { useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { formatTime } from '../lib/format';
import { DEMO_PIN, checkSignOff, isValidProof, proofOptions } from '../lib/proof';
import type { Requirement, StepProof } from '../lib/proof';
import { useT } from '../state/settings';
import { Icon } from './Icon';

interface Props {
  requirement: Requirement;
  // regel des werks aus der reparatursitzung
  phoneBan: boolean;
  proof?: StepProof;
  disabled: boolean;
  // letzte gerätenummer dieser reparatur als vorschlag
  deviceNumber: string;
  onDeviceNumber: (v: string) => void;
  onPhoto: (file: File) => void;
  onSignOff: (name: string) => void;
  // der knopf „foto aufnehmen“ steht unten in der leiste der anleitung (daumenbereich), nicht in der box
  photoInBar?: boolean;
}

function Done({ proof }: { proof: StepProof }) {
  const { t, lang } = useT();
  const time = formatTime(new Date(proof.createdAt), lang);
  const text =
    proof.kind === 'signoff'
      ? t('proof.signed', { name: proof.signedBy, time })
      : proof.deviceNumber
        ? t('proof.photoDoneDevice', { device: proof.deviceNumber, time })
        : t('proof.photoDone', { time });
  return (
    <p role="status" className="banner banner-ok proof-done">
      <Icon name="checkCircle" size={22} />
      <span>{text}</span>
    </p>
  );
}

// abzeichnung: die pin wird nur geprüft, gespeichert werden name und zeit
function SignOff({ disabled, onSign }: { disabled: boolean; onSign: (name: string) => void }) {
  const { t } = useT();
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<'name' | 'pin' | null>(null);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const problem = checkSignOff(name, pin);
    setError(problem);
    if (problem) return;
    setPin('');
    onSign(name.trim());
  };
  return (
    <form className="space-y-2" onSubmit={submit} noValidate>
      <p className="font-semibold">{t('proof.signTitle')}</p>
      <div>
        <label htmlFor="sign-name" className="mb-1 block text-sm font-semibold">
          {t('proof.signName')}
        </label>
        <input id="sign-name" className="field" autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div>
        <label htmlFor="sign-pin" className="mb-1 block text-sm font-semibold">
          {t('proof.signPin', { pin: DEMO_PIN })}
        </label>
        <input
          id="sign-pin"
          className="field"
          type="password"
          inputMode="numeric"
          autoComplete="off"
          maxLength={4}
          value={pin}
          onChange={(e) => setPin(e.target.value)}
        />
      </div>
      {error && (
        <p role="alert" className="alert-text">
          {error === 'name' ? t('proof.signNameError') : t('proof.signPinError')}
        </p>
      )}
      <button type="submit" className="btn w-full" disabled={disabled}>
        <Icon name="sign" />
        {t('proof.sign')}
      </button>
    </form>
  );
}

// foto-knopf als label um ein datei-feld: öffnet am handy direkt die rückkamera
export function PhotoButton({ disabled, label, primary, onPhoto, className = '' }: { disabled: boolean; label: string; primary: boolean; onPhoto: (file: File) => void; className?: string }) {
  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // dasselbe foto darf erneut gewählt werden
    e.target.value = '';
    if (file) onPhoto(file);
  };
  return (
    <label className={`btn ${primary ? 'btn-primary' : ''} ${disabled ? 'cursor-not-allowed opacity-45' : 'cursor-pointer'} ${className}`}>
      <Icon name="camera" />
      <span>{label}</span>
      <input type="file" accept="image/*" capture="environment" className="sr-only" disabled={disabled} onChange={pick} />
    </label>
  );
}

// nachweis eines schritts: foto, foto mit werksgerät oder abzeichnung. lockout immer rot umrandet
export function ProofBox({ requirement, phoneBan, proof, disabled, deviceNumber, onDeviceNumber, onPhoto, onSignOff, photoInBar = false }: Props) {
  const { t } = useT();
  const options = proofOptions(requirement, phoneBan);
  const valid = proof !== undefined && isValidProof(requirement, proof);
  // normale schritte: das freiwillige foto steht in der werkzeugleiste, hier nur die bestätigung danach
  if (requirement === 'none' && !valid) return null;

  const needsDevice = options.plantDevice;
  const photoDisabled = disabled || (needsDevice && !deviceNumber.trim());
  const lockout = requirement === 'lockout';

  return (
    <section className={`card space-y-3 ${lockout ? 'proof-lockout' : ''}`} aria-label={t('proof.title')}>
      {requirement !== 'none' && (
        <div className="flex items-start gap-3">
          <span className={`icon-tile ${lockout ? 'proof-lockout-icon' : ''}`}>
            <Icon name={lockout ? 'lock' : 'camera'} size={22} />
          </span>
          <div className="min-w-0">
            <p className="font-bold leading-tight">{t(`proof.${requirement}Title`)}</p>
            <p className="text-sm text-ink-soft">{lockout ? t('proof.lockoutText') : options.signoff ? t('proof.criticalTextBan') : t('proof.criticalText')}</p>
          </div>
        </div>
      )}
      {valid && <Done proof={proof} />}
      {needsDevice && !valid && (
        <div>
          <label htmlFor="device-no" className="mb-1 block text-sm font-semibold">
            {t('proof.deviceLabel')}
          </label>
          <input id="device-no" className="field" autoComplete="off" value={deviceNumber} placeholder="WG-07" onChange={(e) => onDeviceNumber(e.target.value)} />
          {!deviceNumber.trim() && <p className="mt-1 text-sm text-ink-soft">{t('proof.deviceHint')}</p>}
        </div>
      )}
      {/* vor dem nachweis steht der knopf unten in der leiste, danach hier zum ersetzen */}
      {(valid || !photoInBar) && (
        <PhotoButton
          disabled={photoDisabled}
          primary={!valid}
          className="w-full"
          label={valid && proof.kind === 'photo' ? t('proof.retake') : needsDevice ? t('proof.takePhotoPlant') : t('proof.takePhoto')}
          onPhoto={onPhoto}
        />
      )}
      {options.signoff && !valid && (
        <>
          <p className="flex items-center gap-3 text-sm font-semibold text-ink-soft before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">{t('proof.or')}</p>
          <SignOff disabled={disabled} onSign={onSignOff} />
        </>
      )}
    </section>
  );
}
