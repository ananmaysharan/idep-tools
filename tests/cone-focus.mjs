import {test} from 'node:test'
import assert from 'node:assert/strict'
import {initial} from '../public/animation/line-scene.js'
import {slideCone} from '../public/animation/slide16.js'
import {focusDefaults,fitFocus,focusPhases,focusDashes,shrinkProgress} from '../public/animation/cone-focus.js'
import {outlinePaths,runtime} from '../public/animation/cone-render.js'
import {coneGeometry} from '../public/animation/line-path.js'

const cone=slideCone(initial().cone)
test('the new cone shares the original tip and preserves the narrow opening',()=>{
 const o=focusDefaults({cone})
 const {cx,rx,ry}=coneGeometry(o)
 for(const edge of outlinePaths(o).slice(0,2))assert.deepEqual(edge.points[0].xy,cone.tip)
 assert.ok(o.opening<cone.opening*o.scale/100)
 assert.ok(o.length>cone.length*o.scale/100)
 assert.ok(cx+rx<1610)
 // The vertical label stays with the first cone. The second rim can
 // follow its perspective without moving the end of the cone.
 assert.equal(cx,cone.tip[0]+1155)
 assert.equal(ry*2,300)
 assert.equal(rx/ry,.25)
 assert.ok(Math.abs(rx/ry-cone.depth/100)<.03)
 const wide={...o,length:1560,opening:960,depth:85}
 fitFocus(wide)
 assert.ok(coneGeometry(wide).cx+coneGeometry(wide).rx<=1906)
})

test('shrink, sides, rim and fill run in sequence even with an old drawing order',()=>{
 for(const order of ['base','sides','together']){
  const o={...focusDefaults({cone}),order}
  const {shrink,settle,sides,rim,fill}=focusPhases(o,outlinePaths(o))
  assert.equal(shrink.start,o.delay)
  assert.equal(settle.start,shrink.start+shrink.duration)
  assert.ok(settle.duration>0)
  assert.equal(sides.start,settle.start+settle.duration)
  assert.equal(rim.start,sides.start+sides.duration)
  assert.equal(fill.start,rim.start+rim.duration)
  assert.ok(fill.duration>0)
  assert.ok(Math.abs(fill.start+fill.duration+o.hold-runtime(o))<1e-8)
 }
})

test('full dashes clear the sides and leave one mark at each tangent',()=>{
 for(const shape of [{},{opening:260,depth:42},{opening:440,depth:70,width:4}]){
  const o={...focusDefaults({cone}),...shape}
  const paths=outlinePaths(o)
  const {sides,back,front,ellipse}=focusDashes(o,paths)
  for(const run of [sides,back,front]){
   const width=run[0][1]-run[0][0]
   assert.ok(Math.abs(width-o.dash)<1)
   for(const [i,[a,b]] of run.entries()){
    assert.ok(Math.abs(b-a-width)<1e-8)
    if(i)assert.ok(a-run[i-1][1]>o.width)
   }
  }
  assert.ok(ellipse.length+back[0][0]-front.at(-1)[1]>o.width)
  const [x,y]=o.tip
  for(const edge of paths.slice(0,2)){
   const [tx,ty]=edge.points[1].xy
   const tangent=ellipse.nearest(tx,ty)
   assert.equal(back.filter(([a,b])=>a<tangent&&b>tangent).length,1)
   assert.ok(edge.length-sides.at(-1)[1]>=o.gap)
   for(const dash of front)for(const distance of dash){
    const p=ellipse.at(distance)
    assert.ok(Math.abs((tx-x)*(p.y-y)-(ty-y)*(p.x-x))/edge.length>o.width*1.25)
   }
  }
 }
})

test('the first cone eases symmetrically and its fade settles before the pause',()=>{
 const o=focusDefaults({cone})
 assert.equal(o.shrink,1.1)
 assert.equal(o.settle,.25)
 assert.deepEqual(shrinkProgress(0),{scale:0,fade:0})
 assert.equal(shrinkProgress(.1).fade,0)
 assert.deepEqual(shrinkProgress(1),{scale:1,fade:1})
 for(let i=1;i<100;i++){
  const t=i/100,{scale,fade}=shrinkProgress(t)
  assert.ok(scale>shrinkProgress(t-.01).scale)
  assert.ok(fade>=0&&fade<scale)
  assert.ok(Math.abs(scale+shrinkProgress(1-t).scale-1)<1e-8)
 }
})

test('Dots starts on the saved Cone frame and restores it after seeking',async()=>{
 const {dotDefaults,extensionRenderer,flights,shotTime}=await import('../public/animation/dots-render.js')
 const outline=focusDefaults({cone})
 const shots=dotDefaults()
 const tracks=flights(outline,shots)
 const base={data:new Uint8ClampedArray([37,54,69,255])}
 const ctx={
  putImageData(frame){assert.equal(frame,base);this.dots=0},
  save(){},restore(){},beginPath(){},ellipse(){},fill(){this.dots++}
 }
 const settings={outline,base,shots,total:shotTime(tracks,shots),format:'mp4',mp4Fps:60}
 const draw=extensionRenderer(ctx,settings)
 for(const t of [0,shots.delay,settings.total,0]){
  draw(ctx,settings,t/settings.total)
  assert.equal(ctx.dots,t===settings.total?shots.dots.length:0)
 }
})

test('an empty Dots shot holds the finished cone throughout',async()=>{
 const {dotDefaults,validShots,shotTime,extensionRenderer}=await import('../public/animation/dots-render.js')
 const shots={...dotDefaults(),dots:[]}
 assert.ok(validShots(shots,true))
 const total=shotTime([],shots)
 assert.equal(total,shots.hold)
 const settings={outline:focusDefaults({cone}),base:{},shots,total,format:'mp4',mp4Fps:60}
 const ctx={putImageData(frame){assert.equal(frame,settings.base)}}
 const draw=extensionRenderer(ctx,settings)
 for(const fraction of [0,.5,1])draw(ctx,settings,fraction)
})

test('orange dots fly round and flatten onto the cone face without overlapping',async()=>{
 const {dotDefaults,flights,pose}=await import('../public/animation/dots-render.js')
 const o=focusDefaults({cone}),s=dotDefaults()
 const {cx,center,rx,ry}=coneGeometry(o)
 const tracks=flights(o,s)
 assert.equal(tracks.length,10)
 for(const [i,f] of tracks.entries()){
  assert.equal(s.dots[i].color,'#ff6b0b')
  assert.equal(f.end.size,34)
  assert.ok(f.duration<.3)
  const launch=pose(o.tip,f,f.start+1e-9)
  assert.ok(Math.hypot(launch.x-o.tip[0],launch.y-o.tip[1])<.00001)
  const start=pose(o.tip,f,f.start+.001)
  assert.ok(start.sx<.01&&Math.hypot(start.x-o.tip[0],start.y-o.tip[1])<6)
  const mid=pose(o.tip,f,f.start+f.duration/2)
  assert.ok(mid.sx>start.sx&&mid.sx<1&&mid.sx===mid.sy)
  const hit=pose(o.tip,f,f.land)
  const pulse=pose(o.tip,f,f.land+.03)
  const mark=pose(o.tip,f,f.land+.15)
  assert.equal(hit.sx,1)
  assert.ok(pulse.sy<1&&pulse.sy>=.94)
  assert.ok(pulse.sx<pulse.sy)
  assert.equal(mark.sx,rx/ry)
  assert.equal(mark.sy,1)
  assert.equal(mark.x,hit.x)
  assert.equal(mark.y,hit.y)
  assert.ok(Math.hypot((mark.x-cx)/rx,(mark.y-center)/ry)<.5)
  for(let a=0;a<Math.PI*2;a+=.05){
   const r=f.end.size/2
   assert.ok(Math.hypot((mark.x+r*mark.sx*Math.cos(a)-cx)/rx,(mark.y+r*Math.sin(a)-center)/ry)<1)
  }
  for(const {end} of tracks.slice(0,i)){
   assert.ok(Math.hypot((mark.x-end.x)/mark.sx,mark.y-end.y)>f.end.size)
  }
 }
})

test('each visible dot draws a single ellipse with no trail during flight',async()=>{
 const {dotDefaults,flights,dotDrawing,shotTime}=await import('../public/animation/dots-render.js')
 const o=focusDefaults({cone}),s=dotDefaults(),tracks=flights(o,s)
 let count=0
 const ctx={putImageData(){count=0},save(){},restore(){},beginPath(){},moveTo(){},
  ellipse(){},closePath(){},clip(){},fill(){count++}}
 const draw=dotDrawing(ctx,{},o,s,tracks)
 for(let i=0;i<shotTime(tracks,s)*60;i++){
  draw(i/60)
  assert.equal(count,tracks.filter(f=>i/60>f.start).length)
 }
})

test('Dots masks each crossing on the correct side of the near rim',async()=>{
 const {dotDefaults,flights,dotDrawing}=await import('../public/animation/dots-render.js')
 const o=focusDefaults({cone}),s=dotDefaults(),tracks=flights(o,s)
 const {cx,center,rx,ry}=coneGeometry(o)
 let mask,path,body=0,face=0
 const ctx={
  save(){mask=null},restore(){},beginPath(){},moveTo(){},closePath(){},
  ellipse(...args){path=args},clip(){mask=path},
  fill(){
   const [x,y,w,h]=path
   const near=cx-rx*Math.sqrt(1-((y-center)/ry)**2)
   if(x<near){
    assert.ok(mask[2]>rx&&mask[3]>ry&&mask[7]===true)
    body++
   }else if(Math.hypot((Math.abs(x-cx)+w)/rx,(Math.abs(y-center)+h)/ry)>1){
    assert.ok(mask[2]<rx&&mask[3]<ry)
    face++
   }
  }
 }
 const draw=dotDrawing(ctx,null,o,s,tracks)
 for(let i=0;i<=1000;i++)draw(i/600)
 assert.ok(body>0&&face>0)
})
