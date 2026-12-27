'use strict';
const [modulePath,id,command]=process.argv.slice(2),pm2=require(modulePath);
function finish(err){pm2.disconnect();if(err){process.exitCode=1;console.error('Minecraft console delivery failed');}}
pm2.connect(err=>err?finish(err):pm2.sendLineToStdin(Number(id),command,'\n',finish));
