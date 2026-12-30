'use strict'
// Release staging uses a positive file list. Never copy the working tree.
const fs=require('node:fs'),path=require('node:path')
const {execFileSync}=require('node:child_process')
const {NtExecutable,NtExecutableResource,Data,Resource}=require('resedit')
const pkg=require('./package.json')
// A candidate must not replace the installed app's local update feed during QA.
const out=process.env.PROBE_BUILD_OUTPUT||path.join(__dirname,'dist'),base='Probe-'+pkg.version+'-win-x64'
if(!path.isAbsolute(out))throw Error('Use an absolute build output directory')
const stage=path.join(out,base)
const output=name=>path.join(stage,name)
const run=(exe,args,opts={})=>execFileSync(exe,args,{windowsHide:true,stdio:'inherit',...opts})
async function build(){
  if(process.platform!=='win32'||process.arch!=='x64')throw Error('Build on Windows x64')
  if(fs.existsSync(stage))throw Error('Existing stage: '+stage+' . Move it before rebuilding.')
  const runtime=path.dirname(require('electron'))
  fs.mkdirSync(out,{recursive:true})
  fs.cpSync(runtime,stage,{recursive:true,filter:f=>!['default_app.asar','electron.exe'].includes(path.basename(f))})
  const app=output('resources/app')
  fs.mkdirSync(path.join(app,'web'),{recursive:true})
  const files=['updater.cjs','publisher.pem','main.cjs','preload.cjs','workspace.cjs','user-paths.cjs','repair-review.cjs','test-evidence.cjs','workflow.cjs','casebook.cjs','web/cases.js','engine.cjs','providers.cjs','project-scope.cjs','api-providers.cjs','api-settings.cjs','web/runner-routing.js','web/runners.js','web/connections.js','web/connections.css','no-tools.toml','catalog.cjs','probes.cjs','answer.json','CHANGELOG.md','web/update-schedule.js','web/shell.js','web/shell.css','web/index.html','web/icon.svg','web/icon.png','web/style.css','web/ui.js','web/flows.js','web/match.js','web/limits.js','web/gallery.js','web/gallery.css','web/shots.js','web/route-weights.js','web/route-engine.js']
  for(const file of files)fs.copyFileSync(path.join(__dirname,file),path.join(app,file))
  const {name,version,main,productName}=pkg
  fs.writeFileSync(path.join(app,'package.json'),JSON.stringify({name,version,main,productName}))
  fs.cpSync(path.join(__dirname,'node_modules/playwright-core'),path.join(app,'node_modules/playwright-core'),{recursive:true})
  const ico=await (await import('png-to-ico')).default(path.join(app,'web/icon.png'))
  fs.writeFileSync(output('Probe.ico'),ico)
  const exe=NtExecutable.from(fs.readFileSync(path.join(runtime,'electron.exe')),{ignoreCert:true})
  const res=NtExecutableResource.from(exe)
  Resource.IconGroupEntry.replaceIconsForResource(res.entries,1,1033,Data.IconFile.from(ico).icons.map(i=>i.data))
  const info=Resource.VersionInfo.fromEntries(res.entries)[0]
  info.setFileVersion(version+'.0')
  info.setProductVersion(version+'.0')
  info.setStringValues({codepage:1200,lang:1033},{CompanyName:'shanggyx',FileDescription:'Probe 桌面调试工作台',InternalName:'Probe',ProductName:productName,OriginalFilename:'Probe.exe'})
  info.outputToResourceEntries(res.entries)
  res.outputResource(exe)
  fs.writeFileSync(output('Probe.exe'),Buffer.from(exe.generate()))
  if(process.argv.includes('--installer')){
    const hash=f=>require('node:crypto').createHash('sha256').update(fs.readFileSync(f)).digest('hex')
    const reused=[]
    function collect(dir){
      for(const ent of fs.readdirSync(dir,{withFileTypes:true})){
        const file=path.join(dir,ent.name)
        if(file===app){collect(path.join(app,'node_modules'));continue}
        if(file===output('Probe.exe')||file===output('Probe.ico'))continue
        if(ent.isDirectory())collect(file)
        else if(ent.isFile())reused.push(hash(file)+'  '+path.relative(stage,file))
        else throw Error('Unexpected runtime entry: '+ent.name)
      }
    }
    collect(stage)
    const manifest=path.join(out,'Probe-'+version+'-runtime.sha256')
    fs.writeFileSync(manifest,reused.sort().join('\r\n')+'\r\n')
    const args=['/Q','/O'+out,'/DAppVersion='+version,'/DStage='+stage]
    const compile=extra=>run(process.env.ISCC_PATH||'iscc.exe',[...args,...extra,path.join(__dirname,'installer.iss')])
    compile([])
    compile(['/DDelta','/DManifest='+manifest,'/DLauncherHash='+hash(output('Probe.exe'))])
    run('pwsh.exe',['-NoProfile','-File',path.join(__dirname,'sign-update.ps1'),'-Output',fs.realpathSync.native(out),'-Version',version])
  }
  run('tar.exe',['-a','-cf',base+'.zip',base],{cwd:out})
  console.log('Ready: '+stage)
}
build().catch(e=>{console.error(e);process.exitCode=1})
