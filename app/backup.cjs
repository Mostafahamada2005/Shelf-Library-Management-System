'use strict';
const {DatabaseSync}=require('node:sqlite');
const fs=require('node:fs');
const path=require('node:path');
function backupSnapshot(dataFile=path.join(__dirname,'data','library.sqlite'),backupDir=path.join(__dirname,'backups')) {
  if(!fs.existsSync(dataFile))throw new Error('Start the application once before making a backup.');
  fs.mkdirSync(backupDir,{recursive:true});
  const target=path.join(backupDir,`library-${new Date().toISOString().replace(/[:.]/g,'-')}.sqlite`);
  const db=new DatabaseSync(dataFile);
  try { db.prepare('VACUUM INTO ?').run(target); } finally { db.close(); }
  return target;
}
if(require.main===module)console.log('Consistent snapshot saved to '+backupSnapshot()+'\nKeep this file private; it is not encrypted.');
module.exports={backupSnapshot};
