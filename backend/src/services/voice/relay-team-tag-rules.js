'use strict';

const options=Object.freeze({
  durationSeconds:Object.freeze([60,90,120,180]),
  scoreLimit:Object.freeze([6,12,18,24]),
});
const defaults=Object.freeze({durationSeconds:90,scoreLimit:12});

function parseTeamTagRules(input){
  if(!input||typeof input!=='object'||Array.isArray(input) ||
    !options.durationSeconds.includes(input.durationSeconds)||!options.scoreLimit.includes(input.scoreLimit))return null;
  return {durationSeconds:input.durationSeconds,scoreLimit:input.scoreLimit};
}

module.exports={ options,defaults,parseTeamTagRules };
