'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {request}=require('../providers.cjs')

// Inspect the fully resolved launch contract and interrupt it before any client
// starts. No model response or network access is needed for these checks.
for(const id of ['cursor','gemini']){
  test(id+' 只读请求将信任限制在每次新建的空目录，并经标准输入交接内容',async t=>{
    const setting='PROBE_'+id.toUpperCase()+'_BIN'
    const before=process.env[setting]
    process.env[setting]=__filename
    t.after(()=>{if(before===undefined)delete process.env[setting];else process.env[setting]=before})
    const prompt='核对中文输入 & 文件路径\n只读检查，不运行命令'
    const dirs=new Set()
    const stop=new Error('stop before dispatch')
    for(const cancel of [false,true]){
      const controller=new AbortController()
      let cwd
      await assert.rejects(request(id,prompt,controller.signal,name=>name==='node'?process.execPath:null,
        async(bin,args,options)=>{
          assert.equal(bin,process.execPath)
          assert.equal(args[0],__filename)
          assert.equal(options.input,prompt)
          assert.equal(options.signal,controller.signal)
          cwd=options.cwd
          assert.equal(path.resolve(path.dirname(cwd)),path.resolve(os.tmpdir()))
          assert.match(path.basename(cwd),/^probe-review-.+/)
          assert.equal(fs.lstatSync(cwd).isSymbolicLink(),false)
          assert.deepEqual(fs.readdirSync(cwd),[])
          assert(!dirs.has(cwd))
          dirs.add(cwd)
          if(id==='cursor'){
            const flags=process.platform==='win32'?[]:['--sandbox','enabled']
            assert.deepEqual(args.slice(1),['--print','--mode','ask',...flags,'--trust','--output-format','text'])
          }else{
            const policy=path.resolve(__dirname,'..','no-tools.toml')
            assert.deepEqual(args.slice(1),['--approval-mode','plan','--admin-policy',policy,'--skip-trust','--output-format','text','-p','Read the request from stdin. Return JSON only.'])
            const rules=fs.readFileSync(policy,'utf8')
            assert.match(rules,/^toolName\s*=\s*"\*"\s*$/m)
            assert.match(rules,/^decision\s*=\s*"deny"\s*$/m)
          }
          if(cancel){controller.abort(stop);options.signal.throwIfAborted()}
          throw stop
        }),error=>error===stop)
      assert.equal(fs.existsSync(cwd),false)
    }
    assert.equal(dirs.size,2)
  })
}
