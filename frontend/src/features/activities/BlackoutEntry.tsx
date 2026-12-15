import { lazy } from 'react';
import SoloActivityEntry from './SoloActivityEntry';

const config = {
  id: 'blackout', mode: 'scenario', title: 'Blackout', summary: 'Solo extraction',
  Game: lazy(() => import('./BlackoutActivity')),
};
export default function BlackoutEntry() {
  return <SoloActivityEntry config={config} />;
}
