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
