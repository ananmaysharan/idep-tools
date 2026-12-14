import {clamp} from './line-scene.js'
import {coneGeometry,stickerColors} from './line-path.js'
import {paperDot} from './line-dot.js'
import {runtime} from './cone-render.js'
import {longDrawing} from './long-cone.js'

export const maxDots=12
export const flightFields=[
 ['speed','Speed',.25,4,.05,'×'],['interval','Stagger',0,2,.01,'s'],
 ['delay','Start',0,10,.05,'s'],['hold','Hold',0,15,.05,'s']
]
export const dotFields=[
 ['u','End X',-100,100,1,'%'],['v','End Y',-100,100,1,'%'],
 ['size','Size',12,180,1,'px'],['rate','Dot speed',.25,3,.05,'×']
]
export function newDot(i,lines){
 const spots=[[-24,-71],[38,3],[-28,51],[28,-38],[19,75],[-60,-10],[60,40],
  [3,17],[66,-27],[-54,-46],[-66,30],[16,-9]]
 const [u,v]=spots[i]
 return {u,v,color:lines[i]?.dotColor??stickerColors[i%stickerColors.length],size:82,rate:1}
}
export function dotDefaults(lines){
 return {speed:1,interval:.29,delay:.4,hold:1.25,dots:lines.map((_,i)=>newDot(i,lines))}
}
export function validShots(s){
 const valid=(obj,fields)=>fields.every(([k,,min,max])=>Number.isFinite(obj?.[k])&&obj[k]>=min&&obj[k]<=max)
 return valid(s,flightFields)&&Array.isArray(s.dots)&&s.dots.length>=1&&s.dots.length<=maxDots&&
  s.dots.every(d=>valid(d,dotFields)&&Math.hypot(d.u,d.v)<=100&&/^#[0-9a-f]{6}$/i.test(d.color))
}

// Store positions in the circular face before projecting it into an ellipse.
// Keep the entire cutout inside the rim, including the brief impact expansion.
export function target(o,d){
 const {cx,center,ry,rx}=coneGeometry(o)
 const size=Math.min(d.size,ry*1.5),aspect=rx/ry
 const reach=ry-size*.56-2
 return {x:cx+d.u*reach*aspect/100,y:center+d.v*reach/100,reach,aspect,size}
}
export function place(o,d,x,y){
 const {cx,center}=coneGeometry(o)
 const {reach,aspect}=target(o,d)
 const u=(x-cx)/aspect,v=y-center,k=100/Math.max(reach,Math.hypot(u,v))
 d.u=Math.trunc(u*k)
 d.v=Math.trunc(v*k)
}
const settle=.13
export function flights(o,s){
 return s.dots.map((d,i)=>{
  const end=target(o,d)
  const start=s.delay+i*s.interval
  const duration=.62/(d.rate*s.speed)
  return {start,duration,land:start+duration,end}
 })
}
export function shotTime(tracks,s){
 return Math.max(...tracks.map(f=>f.land))+settle+s.hold
}
export function pose(tip,f,time){
 if(time<=f.start)return null
 const {x,y,aspect}=f.end
 if(time>=f.land){
  const k=clamp((time-f.land)/settle,0,1)
  const size=1+.11*Math.sin(k*Math.PI)*(1-k)
  return {x,y,sx:size,sy:size}
 }
 const u=(time-f.start)/f.duration,t=u*(.68+.32*u)
 const grow=.32+.68*Math.min(1,u*5)
 // A quick, straight flight and a hard stop. Only the paper changes
 // orientation on contact. The landing point never overshoots.
 return {x:tip[0]+(x-tip[0])*t,y:tip[1]+(y-tip[1])*t,sx:grow*.85/aspect,sy:grow*.86}
}
function sprite(d,end,i){
 const {size,aspect}=end
 const paper=paperDot({dotColor:d.color,dotSize:size,seed:317*i},null,
  {x:128,y:128,tilt:0,thin:aspect,wide:1,light:.94+.06*aspect})
 const canvas=new OffscreenCanvas(paper.w,paper.h),ctx=canvas.getContext('2d')
 const img=ctx.createImageData(paper.w,paper.h)
 img.data.set(paper.pixels)
 ctx.putImageData(img,0,0)
 return canvas
}
export function dotDrawing(ctx,base,o,s,tracks){
 const pieces=s.dots.map((d,i)=>sprite(d,tracks[i].end,i))
 const stamp=(piece,p)=>{
  const w=piece.width*p.sx,h=piece.height*p.sy
  ctx.drawImage(piece,p.x-w/2,p.y-h/2,w,h)
 }
 return time=>{
  ctx.putImageData(base,0,0)
  for(const [i,f] of tracks.entries()){
   const p=pose(o.tip,f,time)
   if(!p)continue
   if(time<f.land){
    // A short exposure traces the direction of travel and vanishes on impact.
    for(let j=5;j>=1;j--){
     const prev=pose(o.tip,f,time-j*Math.min(.004,f.duration*.009))
     if(prev){ctx.globalAlpha=(6-j)*.045;stamp(pieces[i],prev)}
    }
    ctx.globalAlpha=1
   }
   stamp(pieces[i],p)
  }
 }
}

export function extensionRenderer(ctx,s){
 const long=longDrawing(ctx,s)
 let draw=t=>ctx.putImageData(long(t),0,0)
 if(s.shots){
  const base=long(runtime(s.longCone))
  draw=dotDrawing(ctx,base,s.longCone,s.shots,flights(s.longCone,s.shots))
 }
 const frames=Math.max(2,Math.round(s.total*(s.format==='gif'?s.gifFps:s.mp4Fps)))
 return (_,settings,f)=>draw(f>=(frames-1)/frames?s.total:f*s.total)
}
