import { useEffect, useState } from 'react';
import { DATA_EVENT, listRecordings } from '../db/store';
import type { Instruction } from '../lib/instruction';
import { LIBRARY } from './library';

// eingebaute und neu aufgenommene anleitungen zusammen, aufnahmen zuerst
export function useInstructions(): { items: Instruction[]; loading: boolean } {
  const [recorded, setRecorded] = useState<Instruction[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    const load = () =>
      listRecordings().then(
        (r) => {
          if (alive) {
            setRecorded(r);
            setLoading(false);
          }
        },
        () => alive && setLoading(false),
      );
    void load();
    window.addEventListener(DATA_EVENT, load);
    return () => {
      alive = false;
      window.removeEventListener(DATA_EVENT, load);
    };
  }, []);

  return { items: [...recorded, ...LIBRARY], loading };
}
