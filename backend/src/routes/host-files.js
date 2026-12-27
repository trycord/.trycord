'use strict';
const express=require('express'),multer=require('multer'),adminGuard=require('../middleware/adminGuard'),rateLimit=require('../middleware/ratelimit'),{wrap,fail}=require('../errors');
const {createHostFiles,FILE_LIMIT}=require('../services/host-files');
const defaultFiles=createHostFiles(),manager=req=>req.app.locals.hostFiles||defaultFiles;
const router=express.Router();router.use(adminGuard);
router.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();});
const readLimit=rateLimit({windowMs:60000,max:40,key:'host-files-read'}),writeLimit=rateLimit({windowMs:60000,max:8,key:'host-files-write'});
const audit=req=>details=>require('../services/audit').record(req.user.id,'manage_host_files','instance',null,JSON.stringify(details));
let writing=false;
function mutation(fn){return wrap(async(req,res)=>{if(writing)return fail(res,'CONFLICT','A host file operation is already in progress.');writing=true;try{await fn(req,res);}finally{writing=false;}});}
const parse=multer({storage:multer.memoryStorage(),limits:{fileSize:FILE_LIMIT,files:1,fields:1,parts:2}}).single('file');
let receiving=false;
function upload(req,res,next){
 Promise.resolve().then(()=>manager(req).roots()).then(roots=>{if(!roots.some(r=>r.id===req.query.root&&r.mode==='write'))return fail(res,'PERMISSION_DENIED','Select an enabled writable root.');
 if(receiving||writing)return fail(res,'CONFLICT','A host file operation is already in progress.');
 receiving=true;let released=false;const release=()=>{if(!released){released=true;receiving=false;}};res.once('close',release);
 parse(req,res,error=>{release();if(error)return fail(res,error.code==='LIMIT_FILE_SIZE'?'PAYLOAD_TOO_LARGE':'VALIDATION_ERROR','Select one file up to 8 MiB.');if(!req.file)return fail(res,'VALIDATION_ERROR','File required.');next();});
 }).catch(e=>{if(e?.code)return fail(res,e.code,e.message);next(e);});
}
router.get('/roots',readLimit,wrap(async(req,res)=>res.json({roots:await manager(req).roots()})));
router.get('/list',readLimit,wrap(async(req,res)=>res.json(await manager(req).list(req.query.root,req.query.path||''))));
router.get('/file',readLimit,wrap(async(req,res)=>{
 const result=await manager(req).read(req.query.root,req.query.path);await audit(req)({action:'read-host-file',root:req.query.root,path:req.query.path});res.json(result);
}));
router.get('/download',readLimit,wrap(async(req,res)=>{
 const result=await manager(req).download(req.query.root,req.query.path);await audit(req)({action:'download-host-file',root:req.query.root,path:req.query.path});
 res.set({'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="'+result.name+'"','Content-Length':String(result.bytes.length),'X-Content-Type-Options':'nosniff'}).send(result.bytes);
}));
router.post('/save',writeLimit,mutation(async(req,res)=>res.json(await manager(req).save(req.body.root,req.body.path,req.body,audit(req)))));
router.post('/directory',writeLimit,mutation(async(req,res)=>res.status(201).json(await manager(req).mkdir(req.body.root,req.body.path||'',req.body,audit(req)))));
router.post('/upload',writeLimit,upload,mutation(async(req,res)=>res.status(201).json(await manager(req).upload(req.query.root,req.query.path||'',req.file.originalname,req.file.buffer,req.body.confirmation,audit(req)))));
router.post('/delete',writeLimit,mutation(async(req,res)=>res.json(await manager(req).remove(req.body.root,req.body.path,req.body,audit(req)))));
module.exports=router;
