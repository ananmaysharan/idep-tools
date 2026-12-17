import {test} from 'node:test'
import assert from 'node:assert/strict'
import {initial} from '../public/animation/line-scene.js'
import {pathFor,coneGeometry,stickerColors} from '../public/animation/line-path.js'
import {slideCone} from '../public/animation/slide16.js'
import {focusDefaults,focusDashes} from '../public/animation/cone-focus.js'
import {outlinePaths} from '../public/animation/cone-render.js'
import {expandedCone,futureLines,futureDotColor,futureDefaults,duration,expansion,movingOutline,futurePaths,projection,drawFutureInk} from '../public/animation/future-render.js'

const scene=initial(),original=slideCone(scene.cone),o=focusDefaults({cone:original})
const cone=expandedCone(original,o),lines=futureLines(scene,futureDefaults)
test('Future uses all seven palette colors and fades the original dots to grey',()=>{
 assert.deepEqual(new Set(lines.map(l=>l.color)),new Set(stickerColors))
 const orange='#ff6b0b',fade=futureDefaults.fade
 assert.equal(futureDotColor(orange,0,fade),orange)
 assert.equal(futureDotColor(orange,fade/4,fade),'#b36939')
 assert.equal(futureDotColor(orange,fade/2,fade),'#666666')
 assert.equal(futureDotColor(orange,fade*2,fade),'#666666')
 assert.equal(futureDotColor('#123456',0,fade),'#123456')
})
test('switching the palette changes only ink colors',()=>{
 const original=futureLines(scene,{...futureDefaults,multicolor:false})
 assert.deepEqual(original,lines.map((line,i)=>({...line,color:scene.lines[i%scene.lines.length].color})))
})
test('Future preserves the anchored tip and leaves room for outcome',()=>{
 const {cx,rx}=coneGeometry(cone)
 assert.deepEqual(cone.tip,o.tip)
 assert.equal(cone.length,o.length)
 assert.ok(cone.opening>original.opening&&cone.opening<original.opening*1.1)
 assert.ok(cx+rx<1600)
})
test('the new gestures replay exactly and land across the opening',()=>{
 assert.deepEqual(lines,futureLines(scene,futureDefaults))
 const {cx,center,rx,ry}=coneGeometry(cone)
 for(const seed of [0,23,32913,futureDefaults.seed]){
  const take=futureLines(scene,{...futureDefaults,seed})
  if(seed!==futureDefaults.seed)assert.notDeepEqual(take.map(l=>l.seed),lines.map(l=>l.seed))
  const heights=take.map(line=>{
   assert.ok(!line.first&&!line.dot)
   const {points}=pathFor(line,cone)
   assert.deepEqual(points[0].xy,o.tip)
   const [x,y]=points.at(-1).xy
   assert.ok(Math.hypot((x-cx)/rx,(y-center)/ry)<1)
   return (y-center)/ry
  })
  assert.ok(Math.min(...heights)<-.8&&Math.max(...heights)>.8)
  heights.sort((a,b)=>a-b)
  assert.ok(heights.slice(1).every((v,i)=>v-heights[i]>.1))
 }
})
test('the cone widens in one smooth motion until the last stroke lands',()=>{
 for(const interval of [0,.34,.57,1.5]){
  const take=futureLines(scene,{...futureDefaults,interval})
  futurePaths(take,cone,o,futureDefaults.duration,scene.ink)
  const progress=expansion(take),start=take[0].start
  const end=Math.max(...take.map(l=>l.start+l.duration))
  assert.equal(progress(start),0)
  assert.equal(progress(end),1)
  let previous=0,speed=0
  for(let i=1;i<=360;i++){
   const p=progress(start+(end-start)*i/360)
   const step=p-previous
   assert.ok(step>0&&step<.0043)
   assert.ok(Math.abs(step-speed)<.00005)
   speed=step
   previous=p
  }
  assert.ok(speed<.00005)
  assert.equal(duration(take,futureDefaults),end+futureDefaults.hold)
 }
})

test('each pen keeps the same screen speed through turns and edge contacts',()=>{
 const ink={...scene.ink,width:7},shear=projection(o,cone,1).rise/cone.length
 for(const seed of [futureDefaults.seed,0,23,32913]){
  const take=futureLines(scene,{...futureDefaults,seed})
  const paths=futurePaths(take,cone,o,futureDefaults.duration,ink)
  const progress=expansion(take),sides=new Set()
  let speed
  for(const [i,{points,tips}] of paths.entries()){
   const line=take[i]
   assert.deepEqual(points[0].xy,o.tip)
   assert.equal(tips.length,line.loops)
   assert.equal(points.at(-1).t,1)
   for(let j=1;j<points.length;j++){
    const {xy,t,s}=points[j],prev=points[j-1]
    const dx=xy[0]-prev.xy[0],dy=xy[1]-prev.xy[1]
    const dt=(t-prev.t)*line.duration
    assert.ok(s>=prev.s&&dt>=0)
    const distance=Math.hypot(dx,dy-shear*dx)
    if(dt>1e-8)speed??=distance/dt
    assert.ok(Math.abs(distance-speed*dt)<1e-6)
    const along=xy[0]-o.tip[0]
    if(along<110||along>cone.length*.9)continue
    const shape=projection(o,cone,progress(line.start+t*line.duration))
    const {rx,ry}=coneGeometry(shape)
    const offset=xy[1]-o.tip[1]-(shape.fullRise-shape.rise)*along/shape.length
    const gap=along*ry/Math.sqrt(shape.length**2-rx**2)-Math.abs(offset)
    if(gap<ink.width*.7)sides.add(Math.sign(offset))
   }
  }
  if(seed===futureDefaults.seed)assert.deepEqual(sides,new Set([-1,1]))
 }
})
test('the painted nib is clipped to the current cone before compositing',()=>{
 for(const p of [0,.1,.35,.75,1]){
  const shape=projection(o,cone,p)
  const {cx,center,rx,ry,mid,span}=coneGeometry(shape)
  let clipped=false,drawn=false
  const ctx={
   save(){},restore(){},translate(){},transform(a,b,c,d){assert.equal(a,1);assert.equal(d,1)},beginPath(){},closePath(){},
   moveTo(...tip){assert.deepEqual(tip,shape.tip)},
   ellipse(...args){assert.deepEqual(args,[cx,center,rx,ry,0,mid+span,mid-span+2*Math.PI])},
   clip(){clipped=true},drawImage(){assert.ok(clipped);drawn=true}
  }
  drawFutureInk(ctx,{},shape)
  assert.ok(drawn)
 }
})
test('side dashes keep their positions along the edge as the rim grows',()=>{
 const initial=focusDashes(o,outlinePaths(o))
 for(let opening=o.opening;opening<=cone.opening;opening+=8){
  const shape={...o,opening,depth:Math.min(o.depth,cone.depth*cone.opening/opening)}
  const {dashes}=movingOutline(shape,initial)
  assert.equal(dashes.sides.length,initial.sides.length)
  for(const run of [dashes.sides,dashes.front,dashes.back]){
   for(const [i,[start,end]] of run.entries()){
    assert.ok(end>start)
    if(i)assert.ok(start>=run[i-1][1]-1e-8)
   }
  }
 }
})
