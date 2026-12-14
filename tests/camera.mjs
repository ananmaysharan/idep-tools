import assert from 'node:assert/strict'
import {pose,footprint,focal,movePoint,knots,snapTime} from '../public/animation/camera.js'

const shot={leftEdge:175,centerY:539.76,scale:2.2,left:14}
const opening=pose(shot,0)
assert.deepEqual(opening.eye,[960,540,focal])
assert.deepEqual(footprint(opening),[[0,0,0],[1920,0,0],[1920,1080,0],[0,1080,0]])
assert.deepEqual(pose({...shot,scale:6,left:42},0),opening)
let previous=opening
for(let i=1;i<=240;i++){
 const view=pose(shot,i/240)
 assert.ok(view.eye[2]<previous.eye[2],'camera descends throughout the move')
 const [a,b,c,d]=footprint(view)
 assert.ok([a,b,c,d].flat().every(Number.isFinite))
 assert.equal(a[1],b[1])
 assert.equal(b[0],c[0])
 assert.equal(c[1],d[1])
 assert.equal(d[0],a[0])
 previous=view
}
assert.ok(previous.eye[0]<opening.eye[0])
assert.ok(Math.abs(previous.eye[2]-focal/shot.scale)<1e-6)
const flat=footprint(previous)
assert.ok(Math.abs((shot.leftEdge-flat[0][0])/(flat[1][0]-flat[0][0])-shot.left/100)<1e-6)

const edited={...shot,path:[]}
const mid=pose(edited,.5).eye
movePoint(edited,.5,[800,500,1200])
assert.deepEqual(pose(edited,.5).eye,[800,500,1200])
assert.deepEqual(pose(edited,0),opening)
assert.deepEqual(pose(edited,1),previous)
assert.deepEqual(pose(edited,.25).eye,pose(shot,.25).eye.map((v,i)=>v+([800,500,1200][i]-mid[i])/2))
assert.equal(snapTime(edited.path,.50000000000017),.5)
movePoint(edited,.25,[900,505,1250])
assert.deepEqual(knots(edited.path),[0,.25,.5,1])
movePoint(edited,.5,[900,540,1100])
assert.deepEqual(pose(edited,.25).eye,[900,505,1250])
assert.deepEqual(pose(edited,.5).eye,[900,540,1100])
assert.deepEqual(pose(edited,1),previous)

import {strokeProgress,baseline,nibRadius,strokeDefaults} from '../public/animation/marker.js'
const ink={...shot,length:1000,lineX:330,path:[]}
let last=pose(ink,1)
assert.deepEqual(last,previous)
for(let frame=1;frame<=144;frame++){
 const d=strokeProgress(frame/144)
 const sample=pose(ink,1+d)
 assert.ok(sample.eye[0]>last.eye[0])
 assert.equal(sample.eye[2],previous.eye[2])
 const [left,right]=footprint(sample)
 assert.ok(ink.lineX+d*ink.length>left[0]&&ink.lineX+d*ink.length<right[0])
 last=sample
}
movePoint(ink,1.5,[875,500,710])
assert.deepEqual(pose(ink,1.5).eye,[875,500,710])
assert.deepEqual(pose(ink,1),previous)
assert.deepEqual(pose(ink,.5),pose(shot,.5))

// Preserve a visible hand-drawn bow without introducing speed pulses.
const step=strokeProgress(.51)-strokeProgress(.5)
for(let i=20;i<75;i++){
 assert.ok(Math.abs(strokeProgress((i+1)/100)-strokeProgress(i/100)-step)<1e-12)
}
const line=Array.from({length:1001},(_,x)=>baseline(x,1000))
assert.ok(Math.max(...line)-Math.min(...line)>3)
for(let x=1;x<1000;x++){
 assert.ok(Math.abs(line[x-1]+line[x+1]-2*line[x])<.01)
 const radius=nibRadius(x,1000,7)
 assert.ok(radius>0&&radius<4.5)
 assert.ok(Math.abs(radius-nibRadius(x-1,1000,7))<.08)
 assert.equal(nibRadius(x,1000,7,{pressure:0,taper:0}),3.5)
 assert.equal(Math.abs(baseline(x,1000,{bend:0})),0)
}

assert.ok(nibRadius(1000,1000,7)<1)
assert.ok(nibRadius(1000,1000,7,{...strokeDefaults,taper:0})>2.5)

// A single rise and fall in apparent zoom speed, with no early pan stop.
for(const scale of [1.25,3,10]){
 const settings={...shot,scale}
 let prev=opening,rate=0
 for(let frame=1;frame<=60;frame++){
  const t=(1-Math.cos(Math.PI*frame/60))/2
  const view=pose(settings,t)
  const nextRate=Math.log(prev.eye[2]/view.eye[2])
  assert.ok(frame<=30?nextRate>=rate:nextRate<=rate+1e-12)
  const inset=({eye:[x,,z]})=>960+(shot.leftEdge-x)*focal/z
  assert.ok(inset(view)>inset(prev))
  prev=view
  rate=nextRate
 }
}
