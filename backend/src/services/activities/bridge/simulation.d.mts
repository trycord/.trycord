export declare const stations: readonly ["captain", "navigation", "engineering", "tactical", "science", "comms"];
export type Station = typeof stations[number];
export type Assignment = Record<Station, 'crew' | 'player'>;
export type Phase = 'signal' | 'outbound' | 'rescue' | 'return' | 'docking' | 'won' | 'lost';
export type Bus = 'drive' | 'shield' | 'comms' | 'cooling';
export type Order = 'standby' | 'intercept' | 'recover' | 'return' | 'dock';
export type Action = {
    type: 'order';
    value: Order;
} | {
    type: 'course';
    value: 'direct' | 'sheltered' | 'hold';
} | {
    type: 'throttle';
    value: number;
} | {
    type: 'power';
    bus: Bus;
    delta: 1 | -1;
} | {
    type: 'scan';
} | {
    type: 'shield';
} | {
    type: 'analyze';
} | {
    type: 'repair';
} | {
    type: 'authenticate';
} | {
    type: 'transfer';
} | {
    type: 'clearance';
};
export type Ship = {
    phase: Phase;
    time: number;
    elapsed: number;
    order: Order;
    course: 'direct' | 'sheltered' | 'hold';
    leg: number;
    throttle: number;
    velocity: number;
    heat: number;
    hull: number;
    power: Record<Bus, number>;
    scanned: boolean;
    shield: boolean;
    authenticated: boolean;
    transfer: boolean;
    clearance: boolean;
    recovered: number;
    identified: boolean;
    sensorIntegrity: number;
    shieldIntegrity: number;
    repairKits: number;
    log: string[];
};
export declare const MISSION_SECONDS = 110;
export declare const availablePower = 9;
export declare const rescueDuration = 5;
export declare const defaults: Assignment;
export declare const usedPower: (s: Ship) => number;
export declare const terminal: (s: Ship) => boolean;
export declare function bridgeMission(): Ship;
export declare function bridgeAction(s: Ship, a: Action): Ship;
export declare function tickBridge(initial: Ship, assignment: Assignment, dt: number): Ship;

export declare function bridgeField(ship: Ship): {field:boolean;surging:boolean;seconds:number;observed:boolean};
