const {test}=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
test('悬浮消息透明传递点击，滚动和指针保持可用',()=>{
  const css=fs.readFileSync(path.join(__dirname,'../web/style.css'),'utf8')
  assert.match(css,/#toast\s*\{[^}]*pointer-events:\s*none\b/)
  assert.doesNotMatch(css,/cursor:\s*none\b/)
})