import {test} from 'node:test'
import assert from 'node:assert/strict'
import {defaults,duration,frameAt,pieces,flightWindow,tracks,renderer} from '../public/animation/subsumption-scene.js'

test('slide 6 starts intact, even with a short shift and a long pull',()=>{
 assert.deepEqual([0,1,2].map(row=>pieces.filter(p=>p.row===row).length),[8,7,7])
 assert.equal(new Set(pieces.map(p=>p.rank)).size,22)
 for(const s of [defaults,{...defaults,shift:.45,draw:7,stagger:80}]){
  const f=frameAt(s.before,s)
  assert.equal(f.objects.length,22)
  assert.equal(f.labels,0)
  for(const o of f.objects){
   assert.equal(o.x,o.piece.x)
   assert.equal(o.y,o.piece.y)
   assert.equal(o.scale,1)
  }
  assert.ok(f.mac.x-153>1920)
  assert.ok(tracks(s).every(([,start,len])=>start>=s.before&&len>0))
 }
})
test('the entire title fade finishes before any movement',()=>{
 for(const s of [defaults,{...defaults,before:0,fade:2,shift:.45,draw:7}]){
  const opening=frameAt(0,s)
  const [,at]=tracks(s).find(([name])=>name==='Shift')
  assert.equal(at,s.before+s.fade)
  let last=0
  for(let i=1;i<=20;i++){
   const frame=frameAt(s.before+s.fade*(i/20),s)
   assert.deepEqual(frame.objects,opening.objects)
   assert.deepEqual(frame.mac,opening.mac)
   assert.ok(frame.labels>last)
   last=frame.labels
  }
  assert.equal(last,1)
  assert.ok(frameAt(at+.1,s).objects[0].x<opening.objects[0].x)
 }
})
test('the computer enters during the shared left sweep and the leading prints return',()=>{
 const s=defaults,at=s.before+s.fade
 const mid=frameAt(at+.85*s.shift,s)
 const earlier=frameAt(at+.75*s.shift,s)
 assert.ok(mid.mac.x<earlier.mac.x && mid.mac.x-152.5<1920)
 const shift=mid.objects[0].piece.x-mid.objects[0].x
 assert.ok(shift>0)
 for(const [i,o] of mid.objects.entries()){
  assert.ok(o.x<earlier.objects[i].x)
  assert.ok(Math.abs(o.piece.x-o.x-shift)<1e-6)
 }
 for(const row of [0,1,2]){
  const piece=pieces.find(p=>p.row===row)
  const {start,end}=flightWindow(piece,s)
  const objectAt=t=>frameAt(at+t,s).objects.find(o=>o.piece===piece)
  const left=objectAt(start)
  assert.ok(left.x+left.scale*Math.hypot(piece.w+6,piece.h+6)/2<0)
  assert.ok(objectAt((start+end)/2).x>0)
 }
})
test('each object ends behind the case, then the computer holds its Figma bounds',()=>{
 for(const s of [defaults,{...defaults,shift:.45,draw:7,settle:.2,stagger:80},{...defaults,shift:3,draw:1,settle:3,stagger:15}]){
  for(const piece of pieces){
   const {start,end}=flightWindow(piece,s)
   const t=s.before+s.fade+end-.001*(end-start)
   const f=frameAt(t,s),o=f.objects.find(p=>p.piece===piece)
   // A disk enclosing the tilted sprite must lie inside the opaque body.
   const radius=o.scale*Math.hypot(piece.w+6,piece.h+6)/2
   assert.ok(Math.abs(o.x-f.mac.x)+radius<92)
   assert.ok(Math.abs(o.y-f.mac.y+20)+radius<95)
   assert.ok(o.scale>.32)
   assert.ok(!frameAt(s.before+s.fade+end+.001,s).objects.some(p=>p.piece===piece))
  }
  for(const t of [duration(s)-s.after,duration(s)]){
   const f=frameAt(t,s)
   assert.equal(f.objects.length,0)
   assert.ok(Math.abs(f.mac.x-978.5)<1e-6&&Math.abs(f.mac.y-539.5)<1e-6)
  }
 }
})

test('the computer glides continuously without a second acceleration',()=>{
 for(const s of [defaults,{...defaults,shift:.45,draw:7,settle:.2},{...defaults,shift:3,draw:1,settle:3}]){
  const [,start,len]=tracks(s).find(([name])=>name==='Glide')
  let previous=frameAt(start,s).mac.x,speed=0,slowing=false
  for(let i=1;i<=480;i++){
   const x=frameAt(start+len*i/480,s).mac.x
   const step=previous-x
   assert.ok(step>0)
   if(step<speed-1e-7)slowing=true
   if(slowing)assert.ok(step<=speed+1e-7)
   speed=step
   previous=x
  }
 }
})
test('captions stay pinned as they fade and the computer is always in front',()=>{
 const slide={},computer={},tiles=new Map(pieces.map(p=>[p,{width:p.w,height:p.h}]))
 const s={...defaults,blur:0}
 const calls=[]
 const context={save(){},restore(){},scale(){},translate(){},rotate(){},
  fillRect(...args){calls.push({args,opacity:this.globalAlpha})},
  drawImage(img,...args){calls.push({img,args,opacity:this.globalAlpha})}}
 const draw=renderer({slide,computer,tiles},{getContext:()=>context})
 let opacity=0
 for(const fraction of [.1,.5,.9,1]){
  calls.length=0
  draw(context,s.before+fraction*s.fade,s)
  assert.equal(calls.filter(c=>c.img).length,1)
  assert.equal(calls.at(-2).img,slide)
  assert.deepEqual(calls.at(-2).args,[0,0])
  const mask=calls.at(-1)
  assert.deepEqual(mask.args,[60,100,122,880])
  assert.ok(mask.opacity>opacity)
  opacity=mask.opacity
 }
 assert.equal(opacity,1)
 for(const time of [1.6,2.3,2.7,3.2,3.7]){
  calls.length=0
  draw(context,time,s)
  assert.ok(calls.length>1)
  assert.ok(calls.every(call=>call.img!==slide))
  assert.equal(calls.at(-1).img,computer)
 }
})

test('prints reverse once without abrupt changes of velocity while the computer keeps moving',()=>{
 const s=defaults,at=s.before+s.fade
 const frames=Array.from({length:Math.ceil((s.shift+s.draw)*60)},(_,i)=>frameAt(at+i/60,s))
 for(const piece of pieces){
  const path=frames.map(f=>f.objects.find(o=>o.piece===piece)).filter(Boolean)
  let returning=false
  for(let i=2;i<path.length;i++){
   const [a,b,c]=path.slice(i-2,i+1)
   if(c.x>b.x)returning=true
   if(returning)assert.ok(c.x>b.x)
   // At 60 fps, a discontinuity shows up in the second difference.
   assert.ok(Math.hypot(c.x-2*b.x+a.x,c.y-2*b.y+a.y)<1.3)
   if(i>20)assert.ok(frames[i].mac.x<frames[i-1].mac.x)
  }
  assert.ok(returning)
 }
})

test('shutter samples stay centred on the sharp sprite through the turn',()=>{
 const s=defaults,slide={},computer={},buffer={}
 const tiles=new Map(pieces.map(p=>[p,{width:p.w+6,height:p.h+6}]))
 let samples=[]
 const base={save(){},restore(){},scale(){},rotate(){},fillRect(){},clearRect(){},translate(){}}
 buffer.getContext=()=>({...base,drawImage(){},translate(x,y){samples.push({x,y})}})
 const draw=renderer({slide,computer,tiles},buffer)
 let checked=0,frame
 const ctx={...base,drawImage(img,...args){
  if(img!==buffer)return
  const x=args[4]+samples.reduce((sum,q)=>sum+q.x,0)/samples.length
  const y=args[5]+samples.reduce((sum,q)=>sum+q.y,0)/samples.length
  assert.ok(frame.objects.some(o=>Math.hypot(o.x-x,o.y-y)<1e-6))
  samples=[]
  checked++
 }}
 for(let i=25;i<80;i++){
  const t=s.before+s.fade+i/60
  frame=frameAt(t,s)
  draw(ctx,t,s)
 }
 assert.ok(checked>100)
})
