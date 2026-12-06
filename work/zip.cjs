const fs=require('node:fs');
const table=Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
function crc32(buffer){let c=0xffffffff;for(const b of buffer)c=table[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
function zip(entries,target){
  const chunks=[],central=[];let offset=0;
  for(const [name,value] of entries){
    const filename=Buffer.from(name),data=Buffer.isBuffer(value)?value:Buffer.from(value),crc=crc32(data);
    const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt16LE(0x800,6);local.writeUInt32LE(crc,14);local.writeUInt32LE(data.length,18);local.writeUInt32LE(data.length,22);local.writeUInt16LE(filename.length,26);
    const cent=Buffer.alloc(46);cent.writeUInt32LE(0x02014b50);cent.writeUInt16LE(20,4);cent.writeUInt16LE(20,6);cent.writeUInt16LE(0x800,8);cent.writeUInt32LE(crc,16);cent.writeUInt32LE(data.length,20);cent.writeUInt32LE(data.length,24);cent.writeUInt16LE(filename.length,28);cent.writeUInt32LE(offset,42);
    // Valid DOS date: 1 January 1980. Some Office readers reject a zero date.
    local.writeUInt16LE(33,12);cent.writeUInt16LE(33,14);
    chunks.push(local,filename,data);central.push(cent,filename);offset+=local.length+filename.length+data.length;
  }
  const centralData=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(centralData.length,12);end.writeUInt32LE(offset,16);
  fs.writeFileSync(target,Buffer.concat([...chunks,centralData,end]));
}
module.exports={zip};
