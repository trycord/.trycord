export type AetherFixedClockOptions=Readonly<{hz?:number;maxElapsedMs?:number;maxSteps?:number}>;
export type AetherFixedClock={
  /** Returns the number of fixed simulation ticks to run. Use the same monotonic time source throughout. */
  advance(nowMs:number,active?:boolean):number;
  /** Clears partial progress. The next active frame starts a new timing window. */
  reset():void;
};

const DEFAULTS={hz:60,maxElapsedMs:100,maxSteps:6} as const;
// Correctly classifies a mathematically whole tick after floating-point
// arithmetic (e.g. sixth 60 Hz tick after 100ms). At most a nanosecond.
const STEP_EPSILON=1e-9;

export function createAetherFixedClock({
  hz=DEFAULTS.hz,maxElapsedMs=DEFAULTS.maxElapsedMs,maxSteps=DEFAULTS.maxSteps,
}:AetherFixedClockOptions={}):AetherFixedClock{
  if(!Number.isFinite(hz)||hz<1||hz>240)throw new RangeError('Fixed clock frequency must be 1–240 Hz');
  if(!Number.isFinite(maxElapsedMs)||maxElapsedMs<1||maxElapsedMs>1000)throw new RangeError('Fixed clock elapsed cap must be 1–1000 ms');
  if(!Number.isInteger(maxSteps)||maxSteps<1||maxSteps>120)throw new RangeError('Fixed clock work cap must be 1–120 ticks');
  let previous:number|null=null,remaining=0;
  function reset(){previous=null;remaining=0;}
  return {
    reset,
    advance(nowMs,active=true){
      if(!active||!Number.isFinite(nowMs)||nowMs<0){reset();return 0;}
      if(previous===null||nowMs<previous){reset();previous=nowMs;return 0;}
      const elapsed=Math.min(maxElapsedMs,nowMs-previous);
      previous=nowMs;
      const available=remaining+elapsed*hz/1000;
      const due=Math.floor(available+STEP_EPSILON);
      // Do not turn a single hitch into work spread across later frames.
      // Keep fractional time, but discard whole ticks beyond the work budget.
      remaining=Math.max(0,available-due);
      return Math.min(maxSteps,due);
    },
  };
}
