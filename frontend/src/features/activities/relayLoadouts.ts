import loadoutTable from '../../../../backend/src/services/voice/relay-loadouts.json';
import type { Tagger } from './relayModels';

export const loadoutProfile=(type:Tagger|undefined)=>loadoutTable[type??'carbine'];
