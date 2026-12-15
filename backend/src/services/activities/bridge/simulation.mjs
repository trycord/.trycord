export const stations = ['captain', 'navigation', 'engineering', 'tactical', 'science', 'comms'];
export const MISSION_SECONDS = 110;
export const availablePower = 9;
export const rescueDuration = 5;
export const defaults = { captain: 'player', navigation: 'crew', engineering: 'crew', tactical: 'crew', science: 'crew', comms: 'crew' };
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const announce = (s, line) => ({ ...s, log: [line, ...s.log].slice(0, 8) });
export const usedPower = (s) => Object.values(s.power).reduce((a, b) => a + b, 0);
export const terminal = (s) => s.phase === 'won' || s.phase === 'lost';
const FIELD_START = .24;
const FIELD_END = .85;
const SURGE_PERIOD_SECONDS = 12;
const SURGE_SECONDS = 3;
const SURGE_WARNING_SECONDS = 2;
const isTransit = phase => phase === 'outbound' || phase === 'return';

export function bridgeField(ship) {
    const field = isTransit(ship.phase) && ship.leg > FIELD_START && ship.leg < FIELD_END;
    const clock = (ship.time + SURGE_SECONDS) % SURGE_PERIOD_SECONDS;
    const surging = clock < SURGE_SECONDS;
    const seconds = surging ? SURGE_SECONDS - clock : SURGE_PERIOD_SECONDS - clock;
    const observed = ship.identified && ship.sensorIntegrity >= 35 && ship.power.comms >= 1;
    return { field, surging, seconds, observed };
}
export function bridgeMission() {
    return { identified: false, sensorIntegrity: 100, shieldIntegrity: 100, repairKits: 2, phase: 'signal', order: 'standby', time: 0, elapsed: 0, leg: 0, course: 'hold', throttle: 0, velocity: 0,
        heat: 12, hull: 100, power: { drive: 2, shield: 1, comms: 1, cooling: 2 },
        scanned: false, shield: false, authenticated: false, transfer: false, clearance: false, recovered: 0,
        log: ['Distress signal received. Source unverified.'] };
}
export function bridgeAction(s, a) {
    if (terminal(s))
        return s;
    switch (a.type) {
        case 'order': {
            const eligible = { standby: true, intercept: s.phase === 'signal' && s.authenticated && s.scanned, recover: s.phase === 'rescue',
                return: s.phase === 'rescue' && s.recovered >= rescueDuration, dock: s.phase === 'docking' && s.clearance };
            if (!eligible[a.value] || s.order === a.value)
                return s;
            const phase = a.value === 'intercept' ? 'outbound' : a.value === 'return' ? 'return' : s.phase;
            return announce({ ...s, order: a.value, phase, elapsed: phase === s.phase ? s.elapsed : 0, leg: phase === s.phase ? s.leg : 0 }, `Captain: ${a.value} ordered.`);
        }
        case 'power': {
            const next = s.power[a.bus] + a.delta;
            if (next < 0 || next > 4 || usedPower(s) + a.delta > availablePower)
                return s;
            return { ...s, power: { ...s.power, [a.bus]: next } };
        }
        case 'course': return a.value === 'sheltered' && (!s.scanned || !s.identified) ? s : { ...s, course: a.value };
        case 'throttle': return Number.isFinite(a.value) ? { ...s, throttle: clamp(a.value, 0, 1) } : s;
        case 'scan': return s.scanned || s.power.shield < 1 || s.sensorIntegrity < 25 ? s :
            announce({ ...s, scanned: true }, 'Tactical: passage geometry mapped; Science must identify the radiation.');
        case 'analyze': return !s.scanned || s.identified || s.power.comms < 2 || s.sensorIntegrity < 35 ? s :
            announce({ ...s, identified: true }, 'Science: mapped radiation signatures. Sheltered course available.');
        case 'repair': return !s.repairKits || s.power.cooling < 2 || s.velocity > .15 || (s.sensorIntegrity >= 100 && s.shieldIntegrity >= 100) ? s : announce({ ...s, sensorIntegrity: Math.min(100, s.sensorIntegrity + 42), shieldIntegrity: Math.min(100, s.shieldIntegrity + 42), repairKits: s.repairKits - 1 }, 'Engineering: restored sensor and shield hardware using a repair kit.');
        case 'shield': return (s.power.shield >= 1 && s.shieldIntegrity >= 20) || s.shield ? announce({ ...s, shield: !s.shield }, s.shield ? 'Tactical: shields lowered.' : 'Tactical: shields raised.') : s;
        case 'authenticate': return s.phase !== 'signal' || s.power.comms < 2 || s.authenticated ? s :
            announce({ ...s, authenticated: true }, 'Comms: distress beacon authenticated.');
        case 'transfer': return s.phase !== 'rescue' || s.order !== 'recover' || s.power.comms < 2 || s.velocity > .08 || s.transfer ? s :
            announce({ ...s, transfer: true }, 'Comms: rescue transfer link open.');
        case 'clearance': return s.phase !== 'docking' || s.power.comms < 2 || s.clearance ? s :
            announce({ ...s, clearance: true }, 'Comms: harbor granted docking clearance.');
    }
}
function crew(s, assignments) {
    if (assignments.engineering === 'crew') {
        const transfer = s.phase === 'signal' || s.phase === 'rescue' || s.phase === 'docking';
        s = { ...s, power: transfer || !s.identified ? { drive: 1, shield: 2, comms: 3, cooling: 3 }
                : s.heat > 71 ? { drive: 2, shield: 2, comms: 1, cooling: 4 } : { drive: 3, shield: 3, comms: 1, cooling: 2 } };
        if (Math.min(s.sensorIntegrity, s.shieldIntegrity) < 55)
            s = bridgeAction(s, { type: 'repair' });
    }
    if (assignments.tactical === 'crew' && s.elapsed > .55) {
        if (!s.scanned)
            s = bridgeAction(s, { type: 'scan' });
        if (!s.shield && s.phase !== 'signal')
            s = bridgeAction(s, { type: 'shield' });
    }
    if (assignments.science === 'crew' && s.elapsed > .7)
        s = bridgeAction(s, { type: 'analyze' });
    if (assignments.comms === 'crew' && s.elapsed > .9) {
        for (const type of ['authenticate', 'transfer', 'clearance'])
            s = bridgeAction(s, { type });
    }
    if (assignments.captain === 'crew' && s.elapsed > 1.3) {
        const value = s.phase === 'signal' ? 'intercept' : s.phase === 'docking' ? 'dock' :
            s.phase === 'rescue' ? (s.recovered >= rescueDuration ? 'return' : 'recover') : 'standby';
        if (value !== 'standby')
            s = bridgeAction(s, { type: 'order', value });
    }
    if (assignments.navigation === 'crew') {
        const moving = s.identified && ((s.phase === 'outbound' && s.order === 'intercept') || (s.phase === 'return' && s.order === 'return'));
        const weather = bridgeField(s);
        const waiting = weather.observed && s.leg >= .13 && s.leg < .20 &&
            (weather.surging || weather.seconds < SURGE_WARNING_SECONDS);
        s = { ...s, course: moving ? 'sheltered' : s.phase === 'docking' && s.order === 'dock' ? 'direct' : 'hold',
            throttle: moving ? (waiting ? 0 : s.leg < .87 ? .9 : .35) : s.phase === 'docking' && s.order === 'dock' ? .24 : 0 };
    }
    return s;
}
export function tickBridge(initial, assignment, dt) {
    if (terminal(initial) || !Number.isFinite(dt) || dt <= 0)
        return initial;
    dt = Math.min(.05, dt);
    const s = crew(initial, assignment);
    const moving = (s.phase === 'outbound' && s.order === 'intercept') || (s.phase === 'return' && s.order === 'return');
    const permitted = moving || (s.phase === 'docking' && s.order === 'dock');
    const velocity = s.velocity + ((permitted && s.course !== 'hold' ? s.throttle : 0) - s.velocity) * Math.min(1, dt * 3);
    const shield = s.shield && s.power.shield >= 2 && s.shieldIntegrity >= 20;
    const weather = bridgeField(s);
    const hazard = weather.field;
    const intensity = weather.surging ? 2 : 1;
    const load = (hazard ? (s.course === 'sheltered' ? 5 : 15) * intensity : 0) + (velocity * s.power.drive * 3) + (shield ? 2 : 0);
    const heat = clamp(s.heat + dt * (load - s.power.cooling * 3.1), 0, 100);
    const hull = clamp(s.hull - dt * ((hazard ? (s.course === 'sheltered' ? 2 : 8) * (shield ? .08 : 1) * intensity : 0) + (heat > 85 ? (heat > 96 ? 8 : 3) : 0)), 0, 100);
    const time = s.time + dt;
    const leg = s.leg + (moving ? velocity * s.power.drive * (s.course === 'sheltered' ? .038 : .057) * dt : 0);
    const recovering = s.phase === 'rescue' && s.order === 'recover' && s.transfer && s.power.comms >= 2 && velocity < .08;
    const recovered = clamp(s.recovered + (recovering ? dt : 0), 0, rescueDuration);
    const sensorStress = (hazard ? (s.course === 'sheltered' ? 1.5 : 5) * (shield ? .36 : 1) * intensity : 0) + (heat > 87 ? 2.5 : 0);
    const shieldStress = (hazard && shield ? (s.course === 'sheltered' ? .8 : 3.3) * intensity : 0) + (heat > 95 ? 2 : 0);
    const sensorIntegrity = clamp(s.sensorIntegrity - dt * sensorStress, 0, 100);
    const shieldIntegrity = clamp(s.shieldIntegrity - dt * shieldStress, 0, 100);
    let next = { ...s, velocity, heat, hull, leg, time, recovered, sensorIntegrity, shieldIntegrity, elapsed: s.elapsed + dt };
    if (hazard && weather.surging && !bridgeField({ ...s, time: Math.max(0, s.time - dt) }).surging)
        next = announce(next, 'Tactical: radiation surge. Shield and cooling load increased.');
    if (s.sensorIntegrity >= 35 && sensorIntegrity < 35)
        next = announce(next, 'Science: sensor integrity too low for new analysis.');
    if (s.shieldIntegrity >= 20 && shieldIntegrity < 20)
        next = announce(next, 'Tactical: shield emitters are below operating limits.');
    if (hull <= 0 || time >= MISSION_SECONDS)
        return announce({ ...next, phase: 'lost' }, hull <= 0 ? 'Hull integrity lost.' : 'The debris corridor closed.');
    if (moving && leg >= 1)
        return announce({ ...next, phase: s.phase === 'outbound' ? 'rescue' : 'docking', elapsed: 0, course: 'hold', throttle: 0, leg: 1 }, s.phase === 'outbound' ? 'Pod alongside. Cut thrust for transfer.' : 'Harbor reached. Request docking clearance.');
    if (s.phase === 'docking' && s.clearance && s.order === 'dock' && s.course !== 'hold' && velocity > .12 && velocity <= .3 && s.power.drive >= 1 && s.elapsed > 2)
        return announce({ ...next, phase: 'won' }, 'Docking complete. Survivors delivered safely.');
    if (s.phase === 'docking' && velocity > .39)
        return announce({ ...next, phase: 'lost' }, 'Docking aborted: approach speed exceeded harbor limits.');
    if (recovered >= rescueDuration && s.recovered < rescueDuration)
        return announce(next, 'Survivors aboard. Ready to return.');
    return next;
}
