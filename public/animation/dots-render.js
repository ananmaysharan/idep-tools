import {clamp} from './line-scene.js'
import {coneGeometry} from './line-path.js'
import {runtime} from './cone-render.js'
import {longDrawing} from './long-cone.js'

export const flightFields=[
 ['speed','Speed',.25,4,.05,'×'],['interval','Stagger',0,2,.01,'s'],
 ['delay','Start',0,10,.05,'s'],['hold','Hold',0,15,.05,'s']
]
export const dotFields=[
 ['u','End X',-100,100,1,'%'],['v','End Y',-100,100,1,'%'],
 ['size','Size',12,180,1,'px'],['rate','Dot speed',.25,3,.05,'×']
]
// Aim around the center first, then build up the cluster in alternating
// directions. Leave the outer ends of the opening visible.
const spots=[[-15,-2],[38,-24],[-12,42],[-56,-10],[15,3],[-24,-36],
 [55,14],[-42,22],[9,-44],[23,39],
 [-5,70],[-44,-59],[68,-21],[-1,-72],[50,54],[-73,17]]
export const maxDots=spots.length
export function newDot(i){
 const [u,v]=spots[i]
 return {u,v,color:'#ff6b0b',size:34,rate:1}
}
export function dotDefaults(){
 return {speed:1,interval:.11,delay:.3,hold:1,dots:Array.from({length:10},(_,i)=>newDot(i))}
}
export function validShots(s,allowEmpty=false){
 const valid=(obj,fields)=>fields.every(([k,,min,max])=>Number.isFinite(obj?.[k])&&obj[k]>=min&&obj[k]<=max)
 return valid(s,flightFields)&&Array.isArray(s.dots)&&(allowEmpty||s.dots.length>=1)&&s.dots.length<=maxDots&&
  s.dots.every(d=>valid(d,dotFields)&&Math.hypot(d.u,d.v)<=100&&/^#[0-9a-f]{6}$/i.test(d.color))
}

// Project settled marks and their positions onto the same tilted face.
export function target(o,d){
 const {cx,center,ry,rx}=coneGeometry(o)
 const size=Math.min(d.size,ry*1.5),aspect=rx/ry
 const dy=ry-size/2-2,dx=dy*aspect
 return {x:cx+d.u*dx/100,y:center+d.v*dy/100,dx,dy,size,aspect}
}
export function place(o,d,x,y){
 const {cx,center}=coneGeometry(o)
 const {dx,dy}=target(o,d)
 const u=(x-cx)/dx,v=(y-center)/dy,k=100/Math.max(1,Math.hypot(u,v))
 d.u=Math.trunc(u*k)
 d.v=Math.trunc(v*k)
}
const settle=.12
export function flights(o,s){
 return s.dots.map((d,i)=>{
  const end=target(o,d)
  const start=s.delay+i*s.interval
  const duration=.26/(d.rate*s.speed)
  return {start,duration,land:start+duration,end}
 })
}
export function shotTime(tracks,s){
 if(!tracks.length)return Math.max(.05,s.hold)
 return Math.max(...tracks.map(f=>f.land))+settle+s.hold
}
export function pose(tip,f,time){
 if(time<=f.start)return null
 const {x,y}=f.end
 if(time>=f.land){
  // Compress horizontally over two frames, keeping the center fixed.
  const press=clamp((time-f.land)/.033,0,1)
  const k=clamp((time-f.land)/settle,0,1)
  const sx=f.end.aspect+(1-f.end.aspect)*(1-press)**2
  return {x,y,sx,sy:1-.06*6.75*k*(1-k)**2}
 }
 const u=(time-f.start)/f.duration
 // Ease the last stretch of travel without changing the impact time.
 const travel=u*(1.08-.08*u)
 const approach=.21,remaining=(1-travel)/approach
 const t=remaining<1?1-approach*remaining**2*(2-remaining):travel
 const size=u*(1.4-.4*u)
 return {x:tip[0]+(x-tip[0])*t,y:tip[1]+(y-tip[1])*t,sx:size,sy:size}
}

// Hand the dot from the inside of the cone to its face at the near
// rim. The two clips leave the dashed border visible throughout.
function clipDot(ctx,face,tip,inset,p,w,h){
 const {cx,center,rx,ry,mid,span}=face
 const dy=Math.abs(p.y-center)
 const near=cx-rx*Math.sqrt(Math.max(0,1-(dy/ry)**2))
 const inside=p.x>=near
 if(inside&&Math.hypot((Math.abs(p.x-cx)+w)/(rx-inset),(dy+h)/(ry-inset))<=1)return
 ctx.beginPath()
 if(inside){
  ctx.ellipse(cx,center,rx-inset,ry-inset,0,0,2*Math.PI)
 }else{
  ctx.moveTo(...tip)
  ctx.ellipse(cx,center,rx+inset,ry+inset,0,mid+span,mid-span,true)
  ctx.closePath()
 }
 ctx.clip()
}

export function dotDrawing(ctx,base,o,s,tracks){
 const face=coneGeometry(o)
 const inset=Math.min(face.rx/2,(o.width??2.6)*1.6/2.6+.75)
 return time=>{
  if(base)ctx.putImageData(base,0,0)
  for(const [i,f] of tracks.entries()){
   const p=pose(o.tip,f,time)
   if(!p)continue
   const r=f.end.size/2,color=s.dots[i].color
   ctx.save()
   clipDot(ctx,face,o.tip,inset,p,r*p.sx,r*p.sy)
   ctx.fillStyle=color
   ctx.beginPath()
   ctx.ellipse(p.x,p.y,r*p.sx,r*p.sy,0,0,2*Math.PI)
   ctx.fill()
   ctx.restore()
  }
 }
}

export function extensionRenderer(ctx,s){
 let draw
 if(s.shots){
  const outline=s.longCone??s.outline
  const base=s.base??longDrawing(ctx,s)(runtime(s.longCone))
  draw=dotDrawing(ctx,base,outline,s.shots,flights(outline,s.shots))
 }else{
  const long=longDrawing(ctx,s)
  draw=t=>ctx.putImageData(long(t),0,0)
 }
 const frames=Math.max(2,Math.round(s.total*(s.format==='gif'?s.gifFps:s.mp4Fps)))
 return (_,settings,f)=>draw(f>=(frames-1)/frames?s.total:f*s.total)
}
