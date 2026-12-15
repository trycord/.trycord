const movement=new Set(['w','a','s','d','arrowleft','arrowright']);
const vertical=new Set(['arrowup','arrowdown']);

export function relayKeyAction(key:string,enhanced:boolean):'move'|'jump'|'tag'|null {
  const name=key.toLowerCase();
  if(name===' '||name==='spacebar')return enhanced?'jump':null;
  if(name==='f'||name==='enter')return 'tag';
  return movement.has(name)||(enhanced&&vertical.has(name))?'move':null;
}
