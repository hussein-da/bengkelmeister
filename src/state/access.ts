import { canOpen, openForStaff } from '../lib/access';
import type { Access, TaskRules } from '../lib/access';
import { useSettings } from './settings';

// meister und hersteller verwalten die anleitungen, alle anderen sind an stufe und lizenz gebunden
export function useAccess(): (task: TaskRules) => Access {
  const { role, profile } = useSettings();
  return (task) => (role === 'master' || role === 'manufacturer' ? openForStaff(task) : canOpen(profile, task));
}
