import assert from 'node:assert/strict'
import {test} from 'node:test'
import {currentBlocks,defaults,textStoreKey,textSettings} from '../public/animation/blocks.js'
import {zoomBlocks} from '../public/animation/zoom-shot.js'
import {lineTime} from '../public/animation/tilt.js'

test('Produce uses Demo in new and previously saved blocks',()=>{
 const blocks=defaults.map(([heading,...words])=>({heading,words}))
 assert.equal(blocks[0].words.at(-1),'Demo')
 const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
 try{
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
   getItem:key=>key===textStoreKey?JSON.stringify({blocks}):null
  }})
  for(const old of ['Demon','Demonstrate']){
   blocks[0].words[2]=old
   assert.equal(currentBlocks()[0].at(-1),'Demo')
  }
 }finally{
  if(previous)Object.defineProperty(globalThis,'localStorage',previous)
  else delete globalThis.localStorage
 }
})

test('the final frames hold one complete word per heading through the cut',()=>{
 const blocks=defaults.map(([heading,...words],i)=>({heading,words,x:i*200,y:0,height:100,line:40,gap:40}))
 const shot={circle:{blocks},printed:blocks.map(()=>0),total:66.7,
  cues:[50.476,39.864,29.440,19.172,8.496],text:textSettings()}
 for(const effects of [['blur'],['mask'],['roll'],[]]){
  shot.text.effects=effects
  for(const total of [66.7,66.45,66.24,65.2]){
   shot.total=total
   const end=zoomBlocks(shot,total)
   assert.equal(end.length,10)
   assert.ok(end.every(item=>item.alpha===1&&!item.dy&&!item.blur&&!item.clip))
   for(const fps of [30,60]){
    for(let i=1;i<=4;i++)assert.deepEqual(zoomBlocks(shot,total-i/fps),end)
   }
   assert.deepEqual(zoomBlocks(shot,total+1),end)
  }
 }
})


test('the pen starts before the turn ends and continues through the fade and cut',()=>{
 const o={tiltHold:.3,fadeText:.8,turn:2.6,fadeDiagram:.8}
 const turn=o.tiltHold+o.fadeText+o.turn
 const cut=turn+o.fadeDiagram
 assert.equal(lineTime(turn-.3,o),0)
 assert.ok(lineTime(turn-.05,o)>0)
 for(const fps of [24,30,60]){
  const t=Math.round(cut*fps)/fps
  const offset=lineTime(t,o)
  for(const k of [-2,-1,0,1,2]){
   assert.ok(Math.abs(lineTime(t+k/fps,o)-(offset+k/fps))<1e-9)
  }
 }
})
