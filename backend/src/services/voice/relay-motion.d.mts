export type Relief = { x:number; y:number; w:number; h:number; run:number; rise:number };
export type Body = { x: number; y: number; lift: number; vx: number; vy: number; vz: number };
export const pitchLimit: number;
export const eyeHeight: number;
export function makeBody(x: number, y: number): Body;
export function moveBody(body: Body, seconds: number, x: number, y: number, jump: boolean, open: (x: number,y: number)=>boolean, relief?:Relief): void;
export function sight(yaw: number, pitch: number): [number,number,number];
export function terrainHeight(relief:Relief|undefined,x:number,y:number):number;
export function terrainOccludes(relief:Relief|undefined,a:{x:number;y:number;z:number},b:{x:number;y:number;z:number}):boolean;
