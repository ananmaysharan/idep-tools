import assert from 'node:assert/strict'
import {circlePath,schedule,follow,blockItems,printAt,overview,touchdown,inkBox} from '../public/animation/circle.js'
import {pose,focal} from '../public/animation/camera.js'

// Approximate Areal widths; the layout only needs a plausible measure.
const measure=(text,weight,size)=>text.length*size*(weight>500?.6:.53)
const s={x:167,y:516,size:36,scale:5,left:14,radius:300,thickness:7,wobble:50,dwell:1.6,drawTime:8,drawSpan:16,pullOut:2.4,after:1.5,margin:10,path:[]}
s.leftEdge=175;s.centerY=516+36*.66;s.lineX=175+138+16
const circle=circlePath(s,measure)
const plan=schedule(circle,s.drawTime,s.dwell)

// Close to a circle, not a perfect one: it starts right of the word, heads
// down to Absorb first, and its end runs past the start a little inside it.
const start=circle.at(0),end=circle.at(circle.length)
assert.ok(start.x>s.lineX&&Math.abs(start.y-s.centerY)<1e-9)
assert.ok(circle.at(20).y>start.y,'heads down first')
assert.deepEqual(circle.order.map(k=>circle.blocks[k].heading),['Absorb','Reflect','Synthesize','Probe','Produce'])
assert.ok(circle.radius(circle.span)<circle.radius(0)-4)
assert.ok(end.y>start.y,"closes coming down past the start")

// The five blocks clear the word, each other, the stroke and the slide.
const word={x0:175,x1:313,y0:s.centerY-18,y1:s.centerY+18}
const box=b=>({x0:b.x-b.width/2,x1:b.x+b.width/2,y0:b.y-b.height/2,y1:b.y+b.height/2})
const hit=(a,b)=>a.x0<b.x1&&b.x0<a.x1&&a.y0<b.y1&&b.y0<a.y1
circle.blocks.forEach((b,i)=>{
 const a=inkBox(b)
 assert.ok(!hit(a,word),b.heading+' touches the word')
 assert.ok(a.x0>0&&a.y0>0&&a.x1<1920&&a.y1<1080)
 circle.blocks.forEach((o,j)=>{if(i!==j)assert.ok(!hit(a,inkBox(o)))})
 for(let d=0;d<circle.length;d+=4){
  const p=circle.at(d)
  assert.ok(p.x<a.x0-s.thickness||p.x>a.x1+s.thickness||p.y<a.y0-s.thickness||p.y>a.y1+s.thickness)
 }
})

// The pen never stops or goes back, slows near each block, and ends on time.
let last=0,slowest=Infinity,fastest=0
for(let i=1;i<=s.drawSpan*240;i++){
 const d=plan.pen(i/240)
 assert.ok(d>last||i/240<=touchdown||i/240>=s.drawSpan-.05,'pen stalls at '+i/240)
 if(i>240&&i<s.drawSpan*240-240){slowest=Math.min(slowest,d-last);fastest=Math.max(fastest,d-last)}
 last=d
}
assert.ok(slowest>0&&fastest/slowest<14,'speed changes smoothly, without stopping')
for(const b of circle.blocks){
 const at=plan.timeAt(b.stop)
 assert.ok(plan.pen(at+.03)-plan.pen(at-.03)<plan.pen(plan.timeAt(b.stop+150)+.03)-plan.pen(plan.timeAt(b.stop+150)-.03))
}
assert.equal(plan.pen(s.drawSpan),circle.length)
// Each block gets exactly its pause on top of the travel time.
assert.ok(Math.abs(plan.duration-s.drawSpan)<1e-6)
for(const pause of [0,.5,3,7.25,60]){
 const p=schedule(circle,s.drawTime,pause)
 assert.ok(Math.abs(p.duration-(s.drawTime+5*pause))<1e-6)
}

// The shot clock: zoom in from 1 s for 1.8 s, draw from 3.8 s, zoom out at 13.8 s.
s.follow=follow(circle,plan,pose(s,1).frame,s.pullOut+s.after)
s.wide=overview(circle,s,s.margin)
const draw=3.8,out=draw+s.drawSpan
const position=t=>t>out?2+Math.min(1,(t-out)/s.pullOut):t>draw?1+Math.min(1,(t-draw)/s.drawSpan):2*Math.max(0,Math.min(1,(t-1)/1.8))-1
const view=t=>{const [x,y,z]=pose(s,position(t)).frame;return {x,y,w:960*z/focal,h:540*z/focal}}
const inView=(b,v)=>b.x+b.width/2>v.x-v.w&&b.x-b.width/2<v.x+v.w&&b.y+b.height/2>v.y-v.h&&b.y-b.height/2<v.y+v.h
const printed=printAt(circle,view,1,out)

// No block shows in the wide opening, and none switches on while in frame.
circle.blocks.forEach((b,k)=>{
 assert.ok(printed[k]<draw+plan.timeAt(b.stop)-1,b.heading+' prints before the pen arrives')
 assert.ok(!inView(b,view(printed[k])))
 for(let t=0;t<printed[k];t+=.05)assert.ok(blockItems(circle,printed,t).every(i=>i.text!==b.heading))
})

// The nib stays in frame, and each block is fully framed as the pen passes.
for(let t=draw;t<=out;t+=1/60){
 const v=view(t),p=circle.at(plan.pen(t-draw))
 assert.ok(Math.abs(p.x-v.x)<v.w*.97&&Math.abs(p.y-v.y)<v.h*.97,'nib leaves the frame at '+t)
}
for(const b of circle.blocks){
 const t0=draw+plan.timeAt(b.stop)
 let held=0
 for(let t=t0-.8;t<=t0+.8;t+=1/60){
  const v=view(t)
  if(b.x-b.width/2>v.x-v.w&&b.x+b.width/2<v.x+v.w&&b.y-b.height/2>v.y-v.h&&b.y+b.height/2<v.y+v.h)held+=1/60
 }
 assert.ok(held>.6,b.heading+' framed for '+held)
}
// While a block is fully in frame, no other block is in frame.
for(let t=draw;t<=out;t+=1/60){
 const v=view(t)
 const shown=circle.blocks.filter((b,k)=>t>=printed[k]&&inView(b,v))
 const whole=shown.filter(b=>b.x-b.width/2>v.x-v.w&&b.x+b.width/2<v.x+v.w&&b.y-b.height/2>v.y-v.h&&b.y+b.height/2<v.y+v.h)
 if(whole.length)assert.equal(shown.length,1,'two blocks at '+t.toFixed(2))
}

// The zoom out ends on the whole diagram, without showing the sheet's edge.
const wide=view(out+s.pullOut)
circle.blocks.forEach(b=>assert.ok(b.x-b.width/2>wide.x-wide.w&&b.x+b.width/2<wide.x+wide.w&&b.y-b.height/2>wide.y-wide.h&&b.y+b.height/2<wide.y+wide.h))
assert.ok(wide.x-wide.w>=-1e-6&&wide.x+wide.w<=1920+1e-6&&wide.y-wide.h>=-1e-6&&wide.y+wide.h<=1080+1e-6)
// The camera moves continuously into the zoom out.
const a=view(out-1/120),b=view(out),c=view(out+1/120)
assert.ok(Math.abs((c.x-b.x)-(b.x-a.x))<.5&&Math.abs((c.y-b.y)-(b.y-a.y))<.5)

// Words change on a steady beat with the Text morph blur.
// Text morph's settings drive the words: a 1.2 s hold and a 0.35 s morph by default.
import {textSettings,wordStyle} from '../public/animation/blocks.js'
const style=textSettings()
assert.ok(Math.abs(style.cycle-1.55)<1e-9&&style.size===36)
const k=circle.order[0],t=printed[k]+style.cycle+.05
const morphing=effects=>blockItems(circle,printed,t,{...style,effects}).filter(i=>i.weight===wordStyle.weight&&i.x===circle.blocks[k].x)
const blurred=morphing(['blur'])
assert.equal(blurred.length,2)
assert.ok(blurred.every(i=>i.blur>0&&i.dy!==0))
// Mask slides the words through a band one line tall; roll turns them over.
const masked=morphing(['mask'])
assert.ok(masked.every(i=>i.clip&&Math.abs(i.clip[1]-i.clip[0]-36*1.12)<1e-9&&!i.blur))
const rolled=morphing(['roll'])
assert.ok(rolled.every(i=>i.scaleY<1))
assert.equal(morphing([]).length,1,'no effect swaps the word at once')
// Speed scales the beat, and a wider type makes wider blocks.
const quick={...style,cycle:style.cycle/2}
assert.ok(blockItems(circle,printed,printed[k]+quick.cycle+.05,quick).filter(i=>i.weight===wordStyle.weight&&i.x===circle.blocks[k].x).length===2)
const big=circlePath({...s,text:{...style,size:48}},measure)
assert.ok(big.blocks[0].width>circle.blocks[0].width&&big.blocks[0].height>circle.blocks[0].height)

// With the hand-placed layout, the sketch sets a smooth circle: the pen
// leaves the word on a tangent, then goes round anticlockwise from Absorb.
import {defaultLayout} from '../public/animation/layouts.js'
const placed={...s,layout:defaultLayout}
const loop=circlePath(placed,measure)
assert.ok(Math.abs(loop.center[0]-910)<25&&Math.abs(loop.center[1]-562)<25&&Math.abs(loop.R-309)<25)
assert.ok(Math.abs(loop.at(0).x-(s.lineX+12))<1e-9)
assert.deepEqual(loop.order.map(k=>loop.blocks[k].heading),['Absorb','Reflect','Synthesize','Probe','Produce'])
// Rough positions set only the direction of each block from the centre.
loop.blocks.forEach(b=>{
 const [rx,ry]=defaultLayout.blocks[b.heading]
 const want=Math.atan2(ry-loop.center[1],rx-loop.center[0]),got=Math.atan2(b.y-loop.center[1],b.x-loop.center[0])
 assert.ok(Math.abs(Math.atan2(Math.sin(want-got),Math.cos(want-got)))<1e-6)
})
// The lead-in meets the circle without a corner.
let turn=0
for(let d=4;d<loop.length-4;d+=2){
 const a=loop.at(d-2),b=loop.at(d+2)
 turn=Math.max(turn,Math.abs(Math.atan2(a.tx*b.ty-a.ty*b.tx,a.tx*b.tx+a.ty*b.ty)))
}
assert.ok(turn<.05,'sharpest bend '+turn)
// On the hand-placed layout the nib keeps a margin inside the frame, and
// each block is fully framed as the pen passes it.
{
 const p2={...placed}
 const plan2=schedule(loop,p2.drawTime,p2.dwell)
 p2.follow=follow(loop,plan2,pose(p2,1).frame,p2.pullOut+p2.after,[960/p2.scale,540/p2.scale])
 p2.wide=overview(loop,p2,p2.margin)
 const view2=t=>{const [x,y,z]=pose(p2,position(t)).frame;return {x,y,w:960*z/focal,h:540*z/focal}}
 for(let t=draw;t<=out;t+=1/60){
  const v=view2(t),q=loop.at(plan2.pen(t-draw))
  assert.ok(Math.abs(q.x-v.x)<v.w*.9&&Math.abs(q.y-v.y)<v.h*.9,'nib near the edge at '+t)
 }
 for(const b of loop.blocks){
  const t0=draw+plan2.timeAt(b.stop)
  let held=0
  for(let t=t0-.8;t<=t0+.8;t+=1/60){
   const v=view2(t)
   if(b.x-b.width/2>v.x-v.w&&b.x+b.width/2<v.x+v.w&&b.y-b.height/2>v.y-v.h&&b.y+b.height/2<v.y+v.h)held+=1/60
  }
  assert.ok(held>.6,b.heading+' framed for '+held)
 }
}

// The line, lead-in included, never touches a word, even mid-morph when a
// word rises or drops by up to 0.44 em. Every block keeps the same gap.
for(const shape of [circle,loop]){
 const gaps=shape.blocks.map(b=>{
  let least=Infinity
  for(let d=-10;d<=shape.length+10;d+=1){
   const p=shape.at(d)
   const k=inkBox(b)
   least=Math.min(least,Math.hypot(Math.max(k.x0-p.x,0,p.x-k.x1),Math.max(k.y0-8-p.y,0,p.y-k.y1-8)))
  }
  return least
 })
 gaps.forEach((g,k)=>assert.ok(g>s.thickness/2+2,shape.blocks[k].heading+' is '+g.toFixed(1)+' px from the line'))
}
{
 const gaps=loop.blocks.map(b=>{
  let least=Infinity
  const k=inkBox(b)
  for(let d=0;d<=loop.length;d+=1){const p=loop.at(d);least=Math.min(least,Math.hypot(Math.max(k.x0-p.x,0,p.x-k.x1),Math.max(k.y0-p.y,0,p.y-k.y1)))}
  return least
 })
 const even=gaps.filter((_,i)=>loop.blocks[i].heading!=='Synthesize')
 assert.ok(Math.max(...even)-Math.min(...even)<2,'gaps '+gaps.map(g=>g.toFixed(1)))
 // The word itself stays clear of the lead-in.
 for(let d=0;d<200;d++)assert.ok(loop.at(d).x>313+8)
 // The end runs back onto the circle rather than stopping short of it.
 const e=loop.at(loop.length)
 let near=Infinity
 for(let d=0;d<loop.length-300;d++){const p=loop.at(d);near=Math.min(near,Math.hypot(p.x-e.x,p.y-e.y))}
 assert.ok(near<1.5,'the end is '+near.toFixed(2)+' px off the circle')
}

// Words sit close to the line: the same small gap for every block.
{
 for(const b of loop.blocks){
  let least=Infinity
  const k=inkBox(b)
  for(let d=0;d<=loop.length;d+=1){const p=loop.at(d);least=Math.min(least,Math.hypot(Math.max(k.x0-p.x,0,p.x-k.x1),Math.max(k.y0-p.y,0,p.y-k.y1)))}
  // Letters sit 12 px off the stroke's edge; Synthesize a little further.
  assert.ok(Math.abs(least-(s.thickness/2+12+(b.heading==='Synthesize'?8:0)))<1.5,b.heading+' gap '+least.toFixed(1))
 }
}
// No block starts changing words until it is fully in frame and the pen
// has slowed beside it; before its cue it shows its first word, still.
{
 const p3={...placed}
 const plan3=schedule(loop,p3.drawTime,p3.dwell)
 p3.follow=follow(loop,plan3,pose(p3,1).frame,p3.pullOut+p3.after,[960/p3.scale,540/p3.scale])
 p3.wide=overview(loop,p3,p3.margin)
 const view3=t=>{const [x,y,z]=pose(p3,position(t)).frame;return {x,y,w:960*z/focal,h:540*z/focal}}
 const printed3=printAt(loop,view3,1,out)
 const cues=loop.blocks.map(b=>draw+plan3.timeAt(b.stop-25))
 const speed=t=>(plan3.pen(t-draw+.05)-plan3.pen(t-draw-.05))/.1
 let top=0
 for(let t=draw;t<out;t+=1/30)top=Math.max(top,speed(t))
 loop.blocks.forEach((b,k)=>{
  const v=view3(cues[k])
  assert.ok(b.x-b.width/2>v.x-v.w&&b.x+b.width/2<v.x+v.w&&b.y-b.height/2>v.y-v.h&&b.y+b.height/2<v.y+v.h,b.heading+' not framed at its cue')
  assert.ok(speed(cues[k])<top*.4,b.heading+' cue while the pen is fast')
  for(let t=printed3[k];t<cues[k];t+=.05){
   const words=blockItems(loop,printed3,t,style,cues).filter(i=>i.weight===wordStyle.weight&&i.x===b.x)
   assert.ok(words.length===1&&words[0].text===b.words[0]&&!words[0].blur&&!words[0].dy)
  }
 })
}

// The pen rests on the paper first, then sets off gently from the dot.
assert.equal(plan.pen(touchdown*.9),0)
assert.ok(touchdown<.2&&plan.pen(touchdown+.1)>0&&plan.pen(touchdown+.1)<15)
assert.ok(Math.abs(plan.duration-s.drawSpan)<1e-6)
