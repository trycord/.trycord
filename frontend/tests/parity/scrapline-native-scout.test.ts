import {describe,expect,it} from 'vitest';
import {scraplineNativeScout} from '../fixtures/scrapline-native-scout';
import {parseScraplineFineWorkspace,serializeScraplineFineWorkspace} from '../../src/features/activities/scraplineFineWorkspace';

describe('native fine-grid scout fixture',()=>{
  it('uses original angles and one connected assembly without a legacy archive',()=>{
    const scout=scraplineNativeScout();
    expect(scout.originalV1).toBeNull();
    expect(scout.grid.connectedTo('core')).toBe(scout.parts.length);
    expect(scout.parts.filter(part=>part.kind==='wheel')).toHaveLength(4);
    expect(scout.parts.filter(part=>part.kind==='corner'&&part.layout==='fine')).toHaveLength(4);
    expect(scout.parts.some(part=>part.kind==='thruster'&&part.layout==='retained')).toBe(true);
    expect(parseScraplineFineWorkspace(serializeScraplineFineWorkspace(scout))?.parts).toEqual(scout.parts);
  });
});
