'use strict';
// Single shared instance: the admin UI and scoped service-token routes use the
// same stopped-server gate, staged upload registry, and operation lock.
const {createSmpController}=require('./smp-control');
const {createServiceTokens}=require('./smp-service-tokens');
module.exports={controller:createSmpController(),tokens:createServiceTokens()};
