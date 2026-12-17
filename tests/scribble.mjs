import assert from 'node:assert/strict'
import {circlePath,inkBox} from '../public/animation/circle.js'
import {scribblePath,scribbleTiming,perLap} from '../public/animation/scribble.js'
import {defaultLayout} from '../public/animation/layouts.js'

const measure=(text,weight,size)=>text.length*size*(weight>500?.6:.53)
const base={x:167,y:516,size:36,radius:300,thickness:7,wobble:50}
base.leftEdge=175;base.centerY=516+36*.66;base.lineX=175+138+16

// With the default circle, and with Zoom's default sketched layout.
for(const layout of [undefined,defaultLayout]){
 const circle=circlePath({...base,layout},measure)
 const [cx,cy]=circle.center
 const settings={laps:12,spread:16,startSpeed:.35,topSpeed:2.5,speedUp:70}
 const points=scribblePath(circle,settings)
 assert.equal(points.length,12*perLap+1)

 // It picks up where the circle ends and turns the same way.
 const end=circle.at(circle.length)
 assert.ok(Math.hypot(points[0][0]-end.x,points[0][1]-end.y)<2.5,'starts at the end of the circle')
 const [x1,y1]=points[20]
 assert.ok((x1-end.x)*end.tx+(y1-end.y)*end.ty>0,'keeps turning the same way')

 // The laps stray in and out of the drawn ring, but stay close to it.
 const ring=circle.points.slice(-3001)
 const ringAt=a=>{
  let best=Infinity,r=0
  for(const [x,y] of ring){
   const b=Math.atan2(y-cy,x-cx),d=Math.abs(Math.atan2(Math.sin(b-a),Math.cos(b-a)))
   if(d<best){best=d;r=Math.hypot(x-cx,y-cy)}
  }
  return r
 }
 let inside=0,outside=0
 for(let i=0;i<points.length;i+=97){
  const [x,y]=points[i],a=Math.atan2(y-cy,x-cx),d=Math.hypot(x-cx,y-cy)
  const r=ringAt(a)
  inside=Math.max(inside,r-d);outside=Math.max(outside,d-r)
 }
 assert.ok(inside>circle.R*.04&&outside>circle.R*.03,'laps wander both ways')
 assert.ok(inside<circle.R*.35&&outside<circle.R*.35,'laps stay near the ring')

 // Slow at first, then faster. Each lap is quicker than the one before
 // until the top speed, and the totals follow the settings.
 const plan=scribbleTiming(points,settings)
 const lapTimes=[]
 let previous=0
 for(let lap=1;lap<=12;lap++){
  let lo=0,hi=plan.duration
  const target=plan.length*lap/12
  for(let k=0;k<60;k++){const mid=(lo+hi)/2;if(plan.pen(mid)<target)lo=mid;else hi=mid}
  lapTimes.push(hi-previous)
  previous=hi
 }
 for(let i=1;i<lapTimes.length;i++)assert.ok(lapTimes[i]<=lapTimes[i-1]*1.12,'a later lap is slower')
 assert.ok(lapTimes[0]>2.2&&lapTimes[0]<3,'first lap at about the start speed')
 assert.ok(Math.abs(lapTimes.at(-1)-1/2.5)<.06,'last laps at the top speed')
 assert.equal(plan.pen(0),0)
 assert.equal(plan.pen(plan.duration+1),plan.length)
 let last=0
 for(let t=0;t<=plan.duration;t+=plan.duration/500){
  const d=plan.pen(t)
  assert.ok(d>=last)
  last=d
 }
 // Reaching the top speed at once makes every lap the same length of time.
 const flat=scribbleTiming(points,{...settings,startSpeed:1,topSpeed:1,speedUp:0})
 assert.ok(Math.abs(flat.duration-12)<1e-6)
}
// The Perspective version matches the first loop of the Lines tab's first
// line: tall and narrow, leaning up to the right, low on the left.
const {firstLoop,linesTarget,strokeOnLines,handover,ease,tiltAt}=await import('../public/animation/tilt.js')
const {layer,pathFor}=await import('../public/animation/line-path.js')
const first=firstLoop(pathFor(layer(0)).points.map(p=>p.xy))
assert.ok(first.angle>50&&first.angle<75,'leans up to the right')
assert.ok(first.squash>.15&&first.squash<.35,'narrow')
assert.ok(first.x<500&&first.y>350&&first.y<600)
let e=0
for(let u=0;u<=1;u+=.01){assert.ok(ease(u)>=e);e=ease(u)}
assert.equal(ease(0),0);assert.equal(ease(1),1)
assert.ok(ease(.1)<.1,'sets off gently')
const from={from:[900,500],r:300,target:[350,470],length:260,angle:64,squash:.23,depth:1200}
const still=tiltAt(0,from),done=tiltAt(1,from)
assert.ok(still.dx===0&&still.dy===0&&still.scale===1&&still.tilt===0)
assert.ok(Math.abs(done.dx+550)<1e-9&&Math.abs(done.scale*600-260)<1e-9)
assert.ok(Math.abs(Math.cos(done.tilt*Math.PI/180)-.23)<1e-9)
// Zoom's stroke ends laid exactly on that line: the lead-in on the stretch
// before the loop, one turn of the circle on the loop, and its end where
// Lines' first line picks up.
const linePoints=pathFor(layer(0)).points.map(p=>p.xy)
const target=linesTarget(linePoints)
const onLines=strokeOnLines(300,1900*384/360,target)
const near=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])<1e-6
assert.ok(near(onLines(0),linePoints[0]),'starts where the line starts')
assert.ok(near(onLines(300),linePoints[target.start]),'the circle starts at the first crossing')
const closed=onLines(2200)
assert.ok(Math.hypot(closed[0]-linePoints[target.start][0],closed[1]-linePoints[target.start][1])<4,'one turn closes the loop')
assert.ok(near(onLines(300+1900*384/360),target.at(handover(target))),'the stroke ends where Lines picks up')
// Lines' first line opens drawn just that far, and still ends on the same frame.
const {prepareLine,makeRenderer}=await import('../public/animation/line-ink.js')
const one=layer(0),plain=prepareLine(one,{width:5}),opened=prepareLine({...one,first:true},{width:5})
const reach=handover(target)
assert.equal(opened.drawn,pathFor(one).points.find(p=>p.s>=reach).t)
const frame=(prepared,seconds)=>makeRenderer({data:new Uint8ClampedArray(1920*1080*4)},[prepared])([one],seconds).data
const same=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i])
assert.ok(same(frame(opened,0),frame(plain,opened.drawn*one.duration)),'opens where Transition ends')
assert.ok(same(frame(opened,one.duration),frame(plain,one.duration)),'ends on the same frame')
console.log('scribble ok')
