'use strict'
const {test}=require('node:test'),assert=require('node:assert/strict'),locate=require('../web/match.js')
const list=[{id:'a',name:'Argo',keywords:['ship'],aliases:['星','航海']},{id:'b',name:'Lunar',aliases:['月']},{id:'c',name:'Argo Lab'}]
for(const [text,ids] of [['航海',['a']],['检查 星/月',['a','b']],['星+月',['a','b']],['星&月',['a','b']],['星|月',['a','b']],['月份的星星',[]],['ship',['a']],['Argo Lab',['c']],['Argo 和 Argo Lab',['a','c']]])test(text,()=>assert.deepEqual(locate(text,list).map(p=>p.id),ids))
