'use strict'
// Use a real Probe window to run Probe's source tests. Never point it at the regular profile.
const { _electron }=require('playwright-core')
const assert=require('node:assert/strict')
const path=require('node:path'),fs=require('node:fs'),os=require('node:os')
async function main(){
  const source=path.resolve(__dirname,'..')
  const [binary,rounds='1']=process.argv.slice(2)
  const packaged=binary&&binary!=='.'
  const profile=fs.mkdtempSync(path.join(os.tmpdir(),'probe-self-'))
  const env={...process.env}
  delete env.ELECTRON_RUN_AS_NODE
  const flags=env.PROBE_TEST_BACKGROUND==='1'?['--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows']:[]
  const app=await _electron.launch({executablePath:packaged?path.resolve(binary):require('electron'),
    args:[...flags,'--user-data-dir='+profile,...(packaged?[]:[source])],env,timeout:25000})
  let diagnostics=''
  app.process().stderr?.on('data',chunk=>{diagnostics=(diagnostics+chunk).slice(-3000)})
  try{
    const p=await app.firstWindow(),errors=[]
    await require('./background.cjs')(app)
    p.on('pageerror',e=>errors.push(e.message))
    p.setDefaultTimeout(15000)
    assert.equal(await app.evaluate(({app})=>app.getPath('userData')),profile)
    await p.waitForSelector('.welcome')
    const click=op=>p.locator('[data-do="'+op+'"]').first().click()
    await click('add')
    await p.fill('#folder',source)
    await p.fill('#aliases','探针自测')
    await click('saveProject')
    await p.waitForSelector('#modal',{state:'hidden'})
    await p.waitForSelector('[data-key="test:tests/app.test.cjs"]')
    await p.fill('#request','探针自测')
    await p.selectOption('#rounds',rounds)
    const picked=await p.locator('input[data-key]:checked').evaluateAll(list=>list.map(el=>el.dataset.key))
    console.log('Probe',await p.innerText('#version'),rounds+' rounds:',picked)
    await click('start')
    await p.waitForSelector('#logtext')
    const file=path.join(profile,'workspace.json')
    const deadline=Date.now()+90000*Number(rounds)
    // Use the same status API as the UI. Read the saved snapshot only after the final write.
    while(await p.evaluate(async()=>!!(await window.probe.action('ping')).id)){
      assert(Date.now()<deadline,'Probe self-test timed out')
      await new Promise(resolve=>setTimeout(resolve,500))
    }
    if(process.env.PROBE_TEST_BACKGROUND!=='1')await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].focus())
    await p.waitForSelector('[data-do=again]',{timeout:10000}).catch(async error=>{
      console.error('Missing completion UI',errors,await p.locator('body').innerText())
      throw error
    })
    const {runs:[r],issues}=JSON.parse(fs.readFileSync(file,'utf8'))
    assert.equal(r.folder,source)
    assert.equal(r.items.length,picked.length*Number(rounds))
    const out=path.join(process.env.PROBE_SELF_OUTPUT||path.join(source,'.local'),'self-'+Date.now())
    fs.mkdirSync(out,{recursive:true})
    fs.copyFileSync(file,path.join(out,'workspace.json'))
    await p.screenshot({path:path.join(out,'result.png'),fullPage:true})
    console.log('Evidence:',out)
    for(const c of r.items)console.log(c.round,c.key,c.status,c.ms+' ms',c.status==='pass'?c.output.match(/ℹ tests \d+/)?.[0]||'':c.output.slice(-1350))
    console.log('Issues:',issues.map(i=>[i.title,i.frequency,i.failed,i.count]))
    assert.deepEqual(errors,[])
    assert.equal(r.status,'done',diagnostics||'Unexpected run status: '+r.status)
    assert(r.items.every(c=>c.status==='pass'),'Some checks did not pass')
  }finally{
    await app.close()
    fs.rmSync(profile,{recursive:true,force:true,maxRetries:6,retryDelay:250})
  }
}
main().catch(e=>{console.error(e);process.exitCode=1})
