import type { ReactNode } from 'react';

export type RelayRoomPage='versus'|'quick';
export type RelayRoomScreens=Partial<Record<RelayRoomPage,{
  label:string;
  title:string;
  render:(back:()=>void)=>ReactNode;
}>>;
export type RelaySeat={channelId:string;matchId:string;viewerId:string};
