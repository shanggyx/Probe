'use strict'
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {test}=require('node:test')
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8')
test('the previous installed release is eligible for a verified incremental upgrade',()=>{
  const versions=[...read('CHANGELOG.md').matchAll(/^## v(\d+\.\d+\.\d+)\s*$/gm)].map(m=>m[1])
  const iss=read('installer.iss')
  assert.equal(require('../package.json').version,versions[0])
  assert(iss.includes("(Version = '"+versions[1]+"')"))
  assert.match(iss,/A99F3D022D2E771FF9453F940C3EA808068A98F7CE28F513B34289F649AA2114/)
  assert.match(iss,/592AB1CC32D2FAE208C7FEB2633F48033479A484DAA21B4CF5B038FE76223277/)
  assert.match(iss,/GetSHA256OfFile\(Item\)/)
  assert.match(iss,/CompareText\(AddBackslash\(Registered\), Folder\)/)
})
