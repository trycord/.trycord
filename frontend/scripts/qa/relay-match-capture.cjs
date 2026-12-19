const fs=require('node:fs/promises');
const path=require('node:path');
const {performance}=require('node:perf_hooks');

// Chrome compositor frames from the authenticated match, not a reconstruction.
// The per-frame capture timestamp is retained for optional variable-rate export.
async function startRelayMatchCapture(page,directory){
  const cdp=await page.context().newCDPSession(page);
  const frames=[];
  const files=[];
  const started=performance.now();
  await fs.mkdir(directory,{recursive:true});
  cdp.on('Page.screencastFrame',message=>{
    void cdp.send('Page.screencastFrameAck',{sessionId:message.sessionId}).catch(()=>{});
    if(frames.length>=240)return;
    const filename='frame-'+String(frames.length).padStart(4,'0')+'.jpg';
    files.push(fs.writeFile(path.join(directory,filename),Buffer.from(message.data,'base64')));
    frames.push({filename,seconds:message.metadata.timestamp??(performance.now()-started)/1000});
  });
  await cdp.send('Page.startScreencast',{format:'jpeg',quality:90,maxWidth:1120,maxHeight:700,everyNthFrame:1});
  return async()=>{
    await cdp.send('Page.stopScreencast').catch(()=>{});
    await cdp.detach().catch(()=>{});
    await Promise.all(files);
    if(frames.length<2)throw new Error('Chromium did not capture enough compositor frames.');
    const first=frames[0].seconds;
    const lines=['ffconcat version 1.0'];
    for(let i=0;i<frames.length;i++){
      const frame=frames[i];lines.push(`file '${frame.filename}'`);
      const next=frames[i+1]?.seconds??frame.seconds+1/30;
      lines.push('duration '+Math.max(.016,Math.min(1,next-frame.seconds)).toFixed(6));
    }
    lines.push(`file '${frames.at(-1).filename}'`);
    await fs.writeFile(path.join(directory,'recording.ffconcat'),lines.join('\n')+'\n');
    const capture={samples:frames.length,elapsedSeconds:frames.at(-1).seconds-first};
    await fs.writeFile(path.join(directory,'capture.json'),JSON.stringify(capture,null,2));
    return capture;
  };
}
module.exports={startRelayMatchCapture};
