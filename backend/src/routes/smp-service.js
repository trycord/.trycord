'use strict';
const express=require('express'),multer=require('multer'),rateLimit=require('../middleware/ratelimit'),adminGuard=require('../middleware/adminGuard');
const {wrap,fail}=require('../errors'),{LIMIT}=require('../services/smp-plugin-staging');
const runtime=require('../services/smp-runtime'),roles=require('../services/platformRoles'),audit=require('../services/audit');
const controller=req=>req.app.locals.smpController||runtime.controller;
const tokens=req=>req.app.locals.smpServiceTokens||runtime.tokens;
const readLimit=rateLimit({windowMs:60000,max:30,key:'smp-plugin-read'});
const writeLimit=rateLimit({windowMs:60000,max:6,key:'smp-plugin-write'});
const parse=multer({storage:multer.memoryStorage(),limits:{fileSize:LIMIT,files:1,fields:1,parts:2}}).single('plugin');
let uploading=false;
function upload(req,res,next){if(!controller(req).pluginCapabilities().stage)return fail(res,'FEATURE_DISABLED','Plugin staging is disabled on this host.');if(uploading)return fail(res,'CONFLICT','A plugin upload is already in progress.');uploading=true;let released=false;const release=()=>{if(!released){released=true;uploading=false;}};res.once('finish',release);res.once('close',release);parse(req,res,error=>{if(error)return fail(res,error.code==='LIMIT_FILE_SIZE'?'PAYLOAD_TOO_LARGE':'VALIDATION_ERROR','Upload one plugin JAR, at most 16 MiB.');if(!req.file)return fail(res,'VALIDATION_ERROR','Select a plugin JAR.');next();});}
function adminAudit(req){return details=>audit.record(req.user.id,'manage_trycord_smp','instance',null,JSON.stringify(details));}
function serviceAudit(req){return details=>audit.record(req.smpToken.actor,'manage_trycord_smp','instance',null,JSON.stringify({...details,serviceTokenId:req.smpToken.id}));}
function tokenGuard(scope){
 return async(req,res,next)=>{try{
   if(!controller(req).pluginCapabilities().tokens)return fail(res,'FEATURE_DISABLED','Minecraft service credentials are disabled on this host.');
   const authorization=req.get('Authorization')||'';
   if(!authorization.startsWith('Bearer '))return fail(res,'AUTH_REQUIRED','Minecraft service credential required.');
   const token=tokens(req).authenticate(authorization.slice(7),scope);
   if(!await roles.hasPermission(token.actor,'platform.admin'))return fail(res,'PERMISSION_DENIED','Credential issuer no longer has administrator access.');
   req.smpToken=token;next();
 }catch(e){if(e?.code)return fail(res,e.code,e.message);next(e);}};
}
const admin=express.Router();
admin.use(adminGuard);
admin.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});
admin.get('/status',readLimit,wrap(async(req,res)=>res.json(await controller(req).pluginStatus())));
admin.post('/stage',writeLimit,upload,wrap(async(req,res)=>res.status(201).json(await controller(req).stagePlugin(req.file.originalname,req.file.buffer,adminAudit(req),req.user.id))));
admin.post('/install',writeLimit,wrap(async(req,res)=>res.json(await controller(req).installPlugin(req.body,adminAudit(req)))));
admin.get('/tokens',readLimit,wrap(async(req,res)=>res.json({tokens:tokens(req).list(),enabled:controller(req).pluginCapabilities().tokens})));
admin.post('/tokens',writeLimit,wrap(async(req,res)=>{
 const c=controller(req),cap=c.pluginCapabilities();if(!cap.tokens)return fail(res,'FEATURE_DISABLED','Set TRYCORD_SMP_SERVICE_TOKENS_ENABLED=true on the verified local host.');
 await c.pluginStatus();
 if(Array.isArray(req.body?.scopes)&&(req.body.scopes.includes('stage')&&!cap.stage||req.body.scopes.includes('install')&&!cap.install))return fail(res,'FEATURE_DISABLED','The requested plugin scope is disabled locally.');
 await adminAudit(req)({action:'issue-smp-service-token'});res.status(201).json(tokens(req).issue(req.body,req.user.id));
}));
admin.delete('/tokens/:id',writeLimit,wrap(async(req,res)=>{
 if(!/^[a-f0-9]{24}$/.test(req.params.id))return fail(res,'VALIDATION_ERROR','Invalid service token ID.');
 await adminAudit(req)({action:'revoke-smp-service-token',id:req.params.id});res.json(tokens(req).revoke(req.params.id));
}));
const service=express.Router();
service.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});
service.get('/status',readLimit,tokenGuard('read'),wrap(async(req,res)=>res.json(await controller(req).pluginStatus())));
service.post('/stage',writeLimit,tokenGuard('stage'),upload,wrap(async(req,res)=>res.status(201).json(await controller(req).stagePlugin(req.file.originalname,req.file.buffer,serviceAudit(req),req.smpToken.actor))));
service.post('/install',writeLimit,tokenGuard('install'),wrap(async(req,res)=>res.json(await controller(req).installPlugin(req.body,serviceAudit(req)))));
module.exports={admin,service};
