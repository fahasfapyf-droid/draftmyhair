/* Starts a new password-only loopback cluster. Never accepts an external connection string. */
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const crypto = require("node:crypto"), net = require("node:net");
const {execFileSync} = require("node:child_process");
const {Client} = require("pg");
(async()=>{
 const bin=path.resolve(process.argv[2]),dir=fs.mkdtempSync(path.join(os.tmpdir(),"dmh-pg-")), data=path.join(dir,"data");
 const pw=crypto.randomBytes(24).toString("hex"),pwFile=path.join(dir,"init-password");
 fs.writeFileSync(pwFile,pw,{flag:"wx",mode:0o600});
 const pg=(exe,args)=>execFileSync(path.join(bin,exe+".exe"),args,{windowsHide:true,encoding:"utf8",stdio:"ignore",timeout:60000});
 const port=await new Promise(resolve=>{const s=net.createServer();s.listen(0,"127.0.0.1",()=>{const p=s.address().port;s.close(()=>resolve(p))})});
 let started=false;
 try {
  pg("initdb",["-D",data,"-U","fixture_owner","--auth=scram-sha-256","--encoding=UTF8","--locale=C","--pwfile",pwFile]);
  fs.unlinkSync(pwFile);
  pg("pg_ctl",["start","-D",data,"-l",path.join(dir,"postgres.log"),"-o","-h 127.0.0.1 -p "+port,"-w"]);started=true;
  const url="postgresql://fixture_owner:"+pw+"@127.0.0.1:"+port+"/postgres";
  const db=new Client({connectionString:url});await db.connect();
  try{
   const q=await db.query("select current_setting('data_directory') as dir,version() as version");
   if(path.resolve(q.rows[0].dir)!==path.resolve(data))throw Error("cluster identity mismatch");
   console.log(q.rows[0].version.split(",")[0], "verified disposable cluster");
   await db.query("create database dmh_recovery_fixture");
  }finally{await db.end()}
  const fixture=url.replace(/postgres$/,"dmh_recovery_fixture");
  const env={...process.env,DATABASE_URL:fixture,CHECKPOINT_DISABLE:"1",PRISMA_HIDE_UPDATE_MESSAGE:"1"};
  execFileSync(process.execPath,[require.resolve("prisma/package.json").replace(/package\.json$/, "build/index.js"),"db","push","--skip-generate","--schema","prisma/schema.prisma"],{env,windowsHide:true,timeout:90000,stdio:["ignore","pipe","pipe"]});
  await require("./validate-fresh-pilot-design.postgres.cjs")(fixture);
 }finally{
  if(fs.existsSync(pwFile))fs.unlinkSync(pwFile);
  if(started){pg("pg_ctl",["stop","-D",data,"-m","fast","-w"]);console.log("Disposable PostgreSQL stopped");}
 }
})().catch(e=>{console.error(String(e.message).replace(/postgres(?:ql)?:\/\/[^\s]+/gi,"[local database]"));process.exitCode=1});
