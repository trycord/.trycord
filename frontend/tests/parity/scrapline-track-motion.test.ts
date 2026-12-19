import {describe,expect,it} from 'vitest';
import {createScraplineDriveMotion,scraplineDriveTravel,scraplineTreadAt} from '../../src/features/activities/scraplineTrackMotion';

describe('Scrapline state-derived rolling presentation',()=>{
  it('comes from chassis displacement and does not invent travel at idle, under pure sidestep or on reset',()=>{
    const p={x:0,z:0,yaw:0};
    expect(scraplineDriveTravel(p,p)).toEqual({advance:0,heading:0});
    expect(scraplineDriveTravel(p,{...p,x:.8})?.advance).toBe(0);
    expect(scraplineDriveTravel(p,{...p,z:12})).toBeNull();
    expect(scraplineDriveTravel(p,{...p,z:1})?.advance).toBe(1);
  });
  it('opposite tracks move oppositely during a zero-distance pivot',()=>{
    const turn=scraplineDriveTravel({x:0,z:0,yaw:0},{x:0,z:0,yaw:.14})!;
    const left=createScraplineDriveMotion('track').advance(turn.advance+turn.heading);
    const right=createScraplineDriveMotion('track').advance(turn.advance-turn.heading);
    expect(left.tread).toBeGreaterThan(0);
    expect(right.tread).toBeGreaterThan(.8);
    expect(left.tread+right.tread).toBeCloseTo(1);
    expect(scraplineTreadAt(.25)).not.toEqual(scraplineTreadAt(.3));
    expect(scraplineTreadAt(.25)).toEqual(scraplineTreadAt(1.25));
  });
});
