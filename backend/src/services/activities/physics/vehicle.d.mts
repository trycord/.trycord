export type DriveMode='eco'|'comfort'|'sport';
export type DriveLayout='fwd'|'rwd'|'awd';
export interface VehicleModeSetup {throttleLimit:number;throttleRate:number;shiftUpRpm:number;downshiftRpm:number;kickdownRpm:number;stallRpm:number;launchForcePerKg:number;rearBias:number;shiftSeconds:number}
export interface VehicleSpec {
  massKg:number;wheelbase:number;trackWidth:number;frontWeight:number;cgHeight:number;yawInertia:number;
  width:number;length:number;height:number;wheelRadius:number;travel:number;
  frontSpring:number;rearSpring:number;frontDamping:number;rearDamping:number;frontCornering:number;rearCornering:number;
  tyreGrip:number;steerAngle:number;steerFade:number;steerSpeed:number;frontBrakeBias:number;brakeForce:number;
  handbrakeForce:number;airDensity:number;dragArea:number;engineBrakeNm:number;drivetrain:DriveLayout;drivetrainEfficiency:number;
  powerHp:number;peakTorqueNm:number;idleRpm:number;redline:number;rpmRate:number;boostRise:number;boostFall:number;
  gearRatios:readonly number[];finalDrive:number;curve:readonly (readonly [number,number])[];modes:Readonly<Record<DriveMode,Readonly<VehicleModeSetup>>>;
}
export interface VehicleWheel {deflection:number;springVelocity:number;load:number;slipAngle:number;longitudinalUtilization:number}
export interface VehicleState {x:number;z:number;velocityX:number;velocityZ:number;heading:number;angle:number;yawRate:number;rpm:number;
  throttle:number;boost:number;ax:number;ay:number;distance:number;brake:number;gear:number;shift:number;mode:DriveMode;wheels:VehicleWheel[]}
export interface VehicleInput { throttle?:number; brake?:number; steer?:number; handbrake?:number; mode?:DriveMode;
  transmission?:'manual'|'automatic';shift?:-1|1;abs?:boolean;traction?:boolean }
export interface VehicleSurface {grip:number;rolling:number}
export const VEHICLE_HZ:120;
export const vehicleSurfaces:Readonly<Record<'dry'|'wet'|'gravel'|'grass',Readonly<VehicleSurface>>>;
export function createVehicleState(spec:VehicleSpec, heading?:number, mode?:DriveMode):VehicleState;
export function engineTorque(spec:VehicleSpec,rpm:number,boost?:number):number;
export function stepVehicle(s:VehicleState,spec:VehicleSpec,input?:VehicleInput,surfaces?:VehicleSurface|readonly VehicleSurface[]):VehicleState;
