'use strict'
const {test}=require('node:test'), assert=require('node:assert/strict')
const {blocksWrite}=require('../web/route-engine.js')
for (const text of ['Please look for the cause without making any changes.','Keep the working tree untouched, diagnose the error.','Leave source files unchanged and list the issues.','保留现有源代码不变，分析延迟。','不要对仓库做任何修改，找出异常的来源','先帮我看看，不要去修改文件','请检查并保持项目原样','Only inspect the bug; do not write any files.']) test(text,()=>assert.equal(blocksWrite(text),true))
for (const text of ['Review the editor and fix the bug','修复导出按钮崩溃并回归','实现一个新的图表','修正保存文件失败','不要只登记工单，改好程序再验证'])test(text,()=>assert.equal(blocksWrite(text),false))
