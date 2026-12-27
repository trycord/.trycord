'use strict';
// Minimal stored-entry ZIP fixture. These bytes are deliberately not executable
// Java bytecode; the validator must inspect metadata only, never load a class.
const {crc32}=require('node:zlib');
function zip(entries){
 let offset=0,local=[],central=[];
 for(const [name,value] of Object.entries(entries)){
  const n=Buffer.from(name),b=Buffer.from(value),crc=crc32(b),l=Buffer.alloc(30),c=Buffer.alloc(46);
  l.writeUInt32LE(0x04034b50);l.writeUInt16LE(20,4);l.writeUInt32LE(crc,14);l.writeUInt32LE(b.length,18);l.writeUInt32LE(b.length,22);l.writeUInt16LE(n.length,26);
  c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt32LE(crc,16);c.writeUInt32LE(b.length,20);c.writeUInt32LE(b.length,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(offset,42);
  local.push(l,n,b);central.push(c,n);offset+=l.length+n.length+b.length;
 }
 const directory=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(Object.keys(entries).length,8);end.writeUInt16LE(Object.keys(entries).length,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);return Buffer.concat([...local,directory,end]);
}
const jar=(version='1.0')=>zip({'plugin.yml':'name: Fixture\nmain: example.Plugin\nversion: "'+version+'"\n','example/Plugin.class':'not real bytecode'});
module.exports={zip,jar};
