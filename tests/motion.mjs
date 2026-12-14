import assert from 'node:assert/strict'
import {center} from '../public/animation/motion.js'

for(const ease of ['sine','smooth','linear']){
 const s={size:300,travel:100,ease}
 assert.equal(center(s,0),150)
 assert.equal(center(s,.5),1770)
 assert.equal(center(s,1),150)
 for(const fps of [25,60]){
  const n=fps*2
  for(let i=1;i<=fps;i++){
   const x=center(s,i/n)
   assert.ok(x>center(s,(i-1)/n))
   assert.ok(Math.abs(x-center(s,1-i/n))<1e-8)
  }
  if(ease!=='linear'){
   const step=1/n
   assert.ok(center(s,step)-150<center(s,.25)-center(s,.25-step))
  }
 }
 assert.equal(center({...s,travel:0},.5),960)
}

// At Bézier parameter 0.5, x = 0.479375 and y = 0.5.
const quart={width:1920,size:40,travel:60,ease:'quart'}
assert.equal(center(quart,0),396)
assert.equal(center(quart,.5),1524)
assert.equal(center(quart,1),396)
for(const phase of [.479375/2,.5+.479375/2]){
 assert.ok(Math.abs(center(quart,phase)-960)<1e-7)
}

import {sample,timing} from '../public/animation/motion.js'
const s={...quart,ease:'sine',initial:1,middle:7.5,finish:16,ramp:4}
s.timing=timing(s)
assert.equal(s.timing.total,15)
for(const t of [0,4,8,12,12.25,15])assert.equal(sample(s,t).x,396)
for(const t of [2,6,12.125])assert.equal(sample(s,t).x,1524)
for(const initial of [.5,1,4,32])for(const middle of [1,7.5,24])for(const finish of [.5,4,16,32]){
 const test={...s,initial,middle,finish}
 test.timing=timing(test)
 const {slow,total}=test.timing
 for(const [time,value] of [[0,initial],[slow,initial],[slow+2,middle],[slow+4,finish]]){
  assert.ok(Math.abs(sample(test,time).speed*4-value)<1e-7)
 }
 assert.ok(Math.abs(sample(test,total-1e-7).x-396)<1e-5)
}
