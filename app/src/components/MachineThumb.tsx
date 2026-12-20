import { useState } from 'react';
import { withBase } from '../router';
import { Icon } from './Icon';

// bild der maschine in listenzeilen (public/machines/<id>/poster.jpg). ohne bild oder offline bleibt das würfel-symbol
export function MachineThumb({ modelId }: { modelId?: string }) {
  const [failed, setFailed] = useState<string>();
  if (!modelId || failed === modelId)
    return (
      <span className="machine-thumb icon-tile">
        <Icon name="cube" size={26} />
      </span>
    );
  return <img className="machine-thumb" src={withBase(`/machines/${modelId}/poster.jpg`)} alt="" onError={() => setFailed(modelId)} />;
}
