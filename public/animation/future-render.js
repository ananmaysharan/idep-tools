import {layer,coneGeometry,pathFor,stickerColors} from './line-path.js?v=future-5'
import {clamp} from './line-scene.js'
import {prepareLine,makeRenderer} from './line-ink.js?v=future-3'
import {outlinePaths,runtime} from './cone-render.js?v=cone-7'
import {focusRenderer,focusDashes,drawFocusOutline} from './cone-focus.js?v=future-1'
import {shadeCone} from './slide16.js?v=cone-5'
import {dotDrawing,flights,shotTime} from './dots-render.js?v=dots-11'

const smooth=u=>{const t=clamp(u,0,1);return t*t*(3-2*t)}
export const futureDefaults={seed:877,multicolor:true,opacity:16,delay:.25,fade:1.55,duration:3.8,interval:.34,hold:1.25}

export function expandedCone(original,o){
 const opening=Math.max(o.opening,Math.min(960,original.opening*1.08))
 const radius=Math.min(opening*o.depth/200,coneGeometry(original).rx,1906-o.tip[0]-o.length)
 return {...o,mode:'free',opening,depth:radius*200/opening,strokeOpening:opening*.675}
}

// Keep each pen's color through the whole stroke, even when shuffling.
const penColors=[1,0,5,4,6,3,2].map(i=>stickerColors[i])

export function futureColor(scene,settings,i){
 return settings.multicolor?penColors[i]:scene.lines[i%scene.lines.length].color
}

export function futureLines(scene,settings){
 let seed=settings.seed
 const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
 const bands=[[.38,.51],[.48,.85],[.7,-.62],[-.7,.23],[-.28,-.87],[.72,-.04],[-.52,-.34]]
 const targets=bands.map(([u,v])=>{
  const y=v+(rand()-.5)*.09
  const x=(u+(rand()-.5)*.32)*Math.sqrt(1-y*y)
  const freeEnd={rim:Math.atan2(y,x)*180/Math.PI,reach:100*Math.hypot(x,y)}
  return {freeEnd,seed:1+Math.floor(rand()*100000),loops:4+Math.floor(rand()*3),
   variation:72+rand()*14,scale:90+rand()*19+rand()}
 })
 // Keep the outer landings for the later strokes.
 return [3,6,0,5,2,4,1].map((target,i)=>({
  ...layer(i),...targets[i],freeEnd:targets[target].freeEnd,color:futureColor(scene,settings,i),
  start:settings.delay+i*settings.interval,duration:settings.duration
 }))
}
export const duration=(lines,s)=>Math.max(s.delay+s.fade,...lines.map(l=>l.start+l.duration))+s.hold

// One continuous opening over the drawing, with no pauses at the turns.
export function expansion(lines){
 const start=lines[0].start,end=Math.max(...lines.map(l=>l.start+l.duration))
 return time=>smooth((time-start)/(end-start))
}

export function projection(o,cone,p){
 const opening=o.opening+(cone.opening-o.opening)*p
 const radius=(o.depth*o.opening*(1-p)+cone.depth*cone.opening*p)/200
 const fullRise=Math.min(32,(cone.opening-o.opening)*.06)
 return {...o,opening,depth:200*radius/opening,rise:fullRise*p,fullRise}
}

// Keep the same pen speed across all seven strokes, measured after
// projection. The nib sampler uses distance in the unprojected path.
function pace(lines,paths,drawTime,shear){
 const lengths=paths.map(({points})=>{
  let projected=0,length=0
  for(let i=1;i<points.length;i++){
   const a=points[i-1].xy,b=points[i].xy,dx=b[0]-a[0],dy=b[1]-a[1]
   points[i].s=length+=Math.hypot(dx,dy)
   points[i].t=projected+=Math.hypot(dx,dy-shear*dx)
  }
  for(const point of points)point.t/=projected
  return projected
 })
 const speed=lengths.reduce((a,b)=>a+b,0)/(drawTime*lines.length)
 paths.forEach((path,i)=>{
  path.length=path.points.at(-1).s
  lines[i].duration=lengths[i]/speed
 })
}

// Ease back only the turns that would protrude. Share the correction
// across the arc so the pen rounds a bend instead of tracing the edge.
function fitTurns(path,line,cone,o,progress,margin){
 const [x,y]=o.tip,L=o.length
 const samples=path.points.map(({xy,t,s})=>{
  const shape=projection(o,cone,progress(line.start+t*line.duration))
  const dx=xy[0]-x,axis=y+(shape.fullRise-shape.rise)*dx/L
  const {rx,ry}=coneGeometry(shape)
  const half=dx*ry/Math.sqrt(L*L-rx*rx)
  const distance=Math.abs(xy[1]-axis)
  const excess=half<margin*2?0:Math.max(0,distance-half+margin)
  return {s,axis,amount:excess/Math.max(1,distance),pull:0}
 })
 const reach=path.length*.59/line.loops
 for(const [i,{s,amount}] of samples.entries()){
  if(!amount||amount<samples[i-1]?.amount||amount<samples[i+1]?.amount)continue
  for(const direction of [-1,1]){
   for(let j=i;samples[j]&&Math.abs(samples[j].s-s)<reach;j+=direction){
    const q=samples[j]
    q.pull=Math.max(q.pull,amount*(1-smooth(Math.abs(q.s-s)/reach)))
   }
  }
 }
 for(const [i,{axis,pull,amount}] of samples.entries()){
  const xy=path.points[i].xy
  xy[1]+=(axis-xy[1])*Math.max(amount,pull)
 }
}

export function futurePaths(lines,cone,o,drawTime,ink){
 const nominal=lines.map(line=>({...line,duration:drawTime}))
 const opening=expansion(nominal)
 const shear=projection(o,cone,1).rise/cone.length
 const paths=nominal.map(line=>{
  const loopScale=u=>{
   const p=opening(line.start+drawTime*u)
   return .63+.37*p
  }
  const path=pathFor(line,{...cone,loopScale})
  // Bind pressure changes to the same bends through the fit.
  const crowns=path.tips.map(([x,y])=>{
   const dist=({xy})=>(xy[0]-x)**2+(xy[1]-y)**2
   return path.points.reduce((a,b)=>dist(a)<dist(b)?a:b)
  })
  // Keep the last loops in the cone, reserving the face for the endings.
  const tail=path.points[path.tail].s
  const {rx}=coneGeometry(cone)
  for(const point of path.points){
   const [x,y]=point.xy,u=(x-o.tip[0])/o.length
   const release=smooth((point.s-tail)/(path.length-tail))
   const scale=1-rx/o.length*smooth((u-.58)/.42)*(1-release)
   point.xy=[o.tip[0]+(x-o.tip[0])*scale,o.tip[1]+(y-o.tip[1])*scale+shear*(x-o.tip[0])*(1-u)*(1-release)]
  }
  path.tips=crowns.map(point=>point.xy)
  return path
 })
 pace(lines,paths,drawTime,shear)
 // Fitting changes the length a little, so refine once at the new times.
 for(let k=0;k<2;k++){
  const progress=expansion(lines)
  paths.forEach((path,i)=>fitTurns(path,lines[i],cone,o,progress,ink.width*.52))
  pace(lines,paths,drawTime,shear)
 }
 return paths
}

export function drawFutureInk(ctx,strokes,shape){
 const [x,y]=shape.tip
 const {cx,center,rx,ry,mid,span}=coneGeometry(shape)
 ctx.save()
 ctx.translate(x,y)
 ctx.transform(1,-shape.rise/shape.length,0,1,0,0)
 ctx.translate(-x,-y)
 ctx.beginPath()
 ctx.moveTo(x,y)
 ctx.ellipse(cx,center,rx,ry,0,mid+span,mid-span+2*Math.PI)
 ctx.closePath()
 ctx.clip()
 ctx.translate(x,y)
 ctx.transform(1,(shape.rise-shape.fullRise)/shape.length,0,1,0,0)
 ctx.drawImage(strokes,-x,-y)
 ctx.restore()
}

// Keep the spacing fixed relative to each tangent as the rim opens.
// New marks enter at the midpoints of the two arcs, away from the joins.
function growingRun(initial,run){
 if(initial.length<2||!run.length)return run
 const from=run[0][0],to=run.at(-1)[1],mid=(from+to)/2
 const width=initial[0][1]-initial[0][0],step=initial[1][0]-initial[0][0]
 const left=[],right=[]
 for(let d=0;from+d<mid;d+=step){
  const length=Math.min(width,mid-from-d)
  left.push([from+d,from+d+length])
  right.push([to-d-length,to-d])
 }
 return left.concat(right.reverse())
}
export function movingOutline(o,initial){
 const paths=outlinePaths(o),dashes=focusDashes(o,paths)
 const scale=dashes.sides.at(-1)[1]/initial.sides.at(-1)[1]
 dashes.sides=initial.sides.map(([a,b])=>[a*scale,b*scale])
 for(const key of ['back','front'])dashes[key]=growingRun(initial[key],dashes[key])
 return {paths,dashes}
}
// Lose the orange early, while the dots still have enough opacity to read grey.
export function futureDotColor(color,time,fade){
 const t=smooth(2*time/fade)
 if(!t)return color
 if(t===1)return '#666666'
 return color.replace(/[0-9a-f]{2}/gi,pair=>
  Math.round(parseInt(pair,16)*(1-t)+102*t).toString(16).padStart(2,'0'))
}

const surface=()=>new OffscreenCanvas(1920,1080).getContext('2d')
export function futureRenderer(ctx,s,prepared){
 const {slideLayers,outline:o,shots,future,lines,cone,ink,transparent}=s
 const focus=focusRenderer(slideLayers,o,transparent)
 const start=surface(),plate=surface(),wall=surface(),strokes=surface()
 focus(start,runtime(o))
 focus(plate,o.delay+o.shrink)
 shadeCone(wall,cone,true)
 const tracks=flights(o,shots)
 const marks=shots.dots.map(dot=>({...dot}))
 const dots=dotDrawing(ctx,null,o,{dots:marks},tracks),settled=shotTime(tracks,shots)
 const inkPaths=prepared??futurePaths(lines,cone,o,future.duration,ink).map((path,i)=>prepareLine(lines[i],ink,cone,path))
 const progress=expansion(lines)
 let render,multicolor
 const initial=focusDashes(o,outlinePaths(o))
 const [x,y]=o.tip,{cx,rx,ry}=coneGeometry(cone)
 let last,frame
 function draw(time){
  const p=progress(time),shape=projection(o,cone,p)
  if(transparent)ctx.clearRect(0,0,1920,1080)
  ctx.drawImage(p?plate.canvas:start.canvas,0,0)
  if(p){
   const {opening}=shape,radius=shape.depth*opening/200
   if(last!==p){
    frame=movingOutline(shape,initial)
    last=p
   }
   ctx.save()
   ctx.translate(x,y)
   ctx.transform(1,-shape.rise/o.length,0,1,0,0)
   ctx.translate(-x,-y)
   // Project the baked shading in two pieces so the tip stays pinned
   // and the mouth keeps its elliptical perspective.
   const top=y-opening/2
   ctx.drawImage(wall.canvas,x,y-ry,o.length-rx,2*ry,x,top,o.length-radius,opening)
   ctx.drawImage(wall.canvas,cx-rx,y-ry,2*rx,2*ry,cx-radius,top,2*radius,opening)
   drawFocusOutline(ctx,o,frame.paths,frame.dashes)
   ctx.restore()
  }
  ctx.save()
  ctx.globalAlpha=1-(1-future.opacity/100)*smooth((time-future.delay)/future.fade)
  for(const [i,mark] of marks.entries())mark.color=futureDotColor(shots.dots[i].color,time-future.delay,future.fade)
  dots(settled)
  ctx.restore()
  if(time<=future.delay)return
  // The pigment buffer depends on color. Keep the sampled strokes and camera.
  if(!render||multicolor!==future.multicolor){
   multicolor=future.multicolor
   render=makeRenderer(new ImageData(1920,1080),inkPaths,true,cone,new ImageData(1920,1080))
  }
  strokes.putImageData(render(lines,time),0,0)
  drawFutureInk(ctx,strokes.canvas,shape)
 }
 return draw
}
