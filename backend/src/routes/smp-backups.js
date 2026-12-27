'use strict';
const express=require('express'),adminGuard=require('../middleware/adminGuard'),rateLimit=require('../middleware/ratelimit'),{wrap}=require('../errors'),{pipeline}=require('node:stream/promises');
const controller=req=>req.app.locals.smpController||require('../services/smp-runtime').controller;
const audit=req=>details=>require('../services/audit').record(req.user.id,'manage_trycord_smp','instance',null,JSON.stringify(details));
const router=express.Router();router.use(adminGuard);
router.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});
const read=rateLimit({windowMs:60000,max:24,key:'smp-backup-read'}),write=rateLimit({windowMs:60000,max:4,key:'smp-backup-write'}),downloads=rateLimit({windowMs:60000,max:2,key:'smp-backup-download'});
router.get('/',read,wrap(async(req,res)=>res.json(await controller(req).backupStatus())));
router.post('/',write,wrap(async(req,res)=>res.status(202).json(await controller(req).createBackup(req.body,audit(req)))));
router.delete('/:id',write,wrap(async(req,res)=>res.json(await controller(req).removeBackup(req.params.id,req.body,audit(req)))));
router.get('/:id/download',downloads,wrap(async(req,res)=>{
 const {a,f,size}=await controller(req).downloadBackup(req.params.id,audit(req));
 try{res.set({'Content-Type':'application/gzip','Content-Length':String(size),'Content-Disposition':'attachment; filename="'+req.params.id+'"','X-Content-Type-Options':'nosniff'});await pipeline(require('../services/smp-world-backups').fileStream(f,size),res);}finally{await f.close().catch(()=>{});await a.dir.close().catch(()=>{});}
}));
module.exports=router;
