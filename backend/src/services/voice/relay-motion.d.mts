export type Body = { x: number; y: number; lift: number; vx: number; vy: number; vz: number };
export const pitchLimit: number;
export const eyeHeight: number;
export function makeBody(x: number, y: number): Body;
export function moveBody(body: Body, seconds: number, x: number, y: number, jump: boolean, open: (x: number,y: number)=>boolean): void;
export function sight(yaw: number, pitch: number): [number,number,number];
