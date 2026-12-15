import { lazy } from 'react';
import SoloActivityEntry from './SoloActivityEntry';

const config = {
  id: 'sovereign', mode: 'scenario', title: 'Sovereign', summary: 'Civic strategy',
  Game: lazy(() => import('./SovereignActivity')),
};
export default function SovereignEntry() {
  return <SoloActivityEntry config={config} />;
}
