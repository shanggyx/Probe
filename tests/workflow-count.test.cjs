'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict'),L=require('../web/limits.js')
for(const k of [-1,NaN,1.25,'3',null,false,{},[]])test('invalid count '+JSON.stringify(k),()=>assert.throws(()=>L.batch(5,10,k)))
test('valid empty draft and maximum',()=>{assert.equal(L.batch(5,10,0),5);assert.equal(L.batch(1000,1000,20),1000);assert.throws(()=>L.batch(1000,1000,21));assert.equal(L.batch(2),2)})
