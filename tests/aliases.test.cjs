'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const locate=require('../web/match.js')

test('单汉字项目名和别名可独立出现，也可用空白或括号分隔',()=>{
  const cloud={name:'云'},ha={name:'项目甲',aliases:['哈']}
  const rows=[cloud,ha]
  for(const text of ['云','修复 云','【云】报错','检查（云）日志','修复\t云 又失败']){
    assert.deepEqual(locate(text,rows),[cloud],text)
  }
  assert.deepEqual(locate('哈 又打不开',rows),[ha])
})

test('单汉字两侧都需要明确边界，单个英文字母和数字仍跳过',()=>{
  const rows=[{name:'项目乙',keywords:['云','哈','X','1']}]
  for(const text of ['云端','白云','哈哈','A云','云2','X','1']){
    assert.deepEqual(locate(text,rows),[],text)
  }
})

test('同名项目都保留，同一项目重复命中只返回一次',()=>{
  const rows=[{id:1,name:'云'},{id:2,name:'云'},{id:3,name:'项目丙',keywords:['云']}]
  assert.deepEqual(locate('云端 【云】 云',rows),rows)
})

test('长名只覆盖同一处的短名，独立提及仍按出现顺序返回',()=>{
  const cloud={name:'云'},map={name:'云图'},rows=[cloud,map]
  assert.deepEqual(locate('云图报错',rows),[map])
  assert.deepEqual(locate('云 图报错',rows),[map])
  assert.deepEqual(locate('云图 和 云',rows),[map,cloud])
})
