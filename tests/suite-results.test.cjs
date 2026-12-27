'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict')
const {suiteOutcome}=require('../engine.cjs')
test('没有可验收的测试、收集失败与断言失败分开判定',()=>{
 const cases=[
  ['python','s            [100%]\r\n1 skipped in 0.02s',0,'blocked'],
  ['python','100 skipped, 4 deselected, 2 warnings in 0.02s',0,'blocked'],
  ['python','1 xfailed in 0.02s',0,'blocked'],
  ['python','1 passed, 2 skipped in 0.01s',0,undefined],
  ['python','warning: your log says skipped\n2 passed in 0.4s',0,undefined],
  ['python','1 failed in 0.2s',0,'fail'],
  ['python','no tests ran',5,'blocked'],
  ['python','collection error',2,'blocked'],
  ['go','?   example [no test files]',0,'blocked'],
  ['go','?   sub [no test files]\nok   example 0.25s',0,undefined],
  ['cargo','test result: ok. 0 passed; 0 failed; 2 ignored;',0,'blocked'],
  ['cargo','test result: ok. 0 passed;\ntest result: ok. 1 passed;',0,undefined]
 ]
 for(const [kind,log,rc,expected] of cases)assert.equal(suiteOutcome(kind,log,rc),expected,log)
})
