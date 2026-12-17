import {loadDiagram,loadSlideScene,slideCone,shadeCone} from './slide16.js?v=cone-5'
import {prepareLine,makeRenderer} from './line-ink.js'
import {key as linesKey,clamp} from './line-scene.js'
import {outlinePaths,schedule} from './cone-render.js?v=cone-5'
import {track,bezier} from './circle.js?v=cone-5'
import {strokeProgress} from './marker.js'
import {stroke,timing} from './cone-scene.js'

export const focusKey='idep.slideCone.v1'
export const focusTiming=[timing[0],['settle','After shrink',.1,3,.05,'s'],timing[1],['fade','Fade fill',.1,6,.05,'s'],timing[2]]
export const firstCone=[['scale','Scale',15,100,1,'%'],['opacity','Opacity',0,100,1,'%'],['inkLevel','Ink strength',0,100,1,'%'],['shrink','Shrink',.1,6,.05,'s']]
export const focusGeometry=[['length','Length',480,1560,1,'px'],['opening','Opening',80,960,1,'px'],['depth','Depth',10,85,1,'%']]
export function focusShape({cone}){
 // Keep the narrow opening close to the height of the original lettering.
 return {tip:cone.tip,center:540,length:Math.round(cone.length+16),opening:300,depth:25}
}
export function focusDefaults(scene){
 return {...focusShape(scene),scale:54,opacity:25,fadeVersion:1,inkLevel:60,shrink:1.1,settle:.25,scaleCurve:1,perspectiveVersion:1,
  width:2.6,dash:13,gap:11,color:'#35404a',delay:.4,duration:2.4,fade:.85,hold:1.25}
}
// Let the fade trail the motion by a tenth of the shrink, then settle
// both before the pause. The drawing itself retains the pen's velocity.
const scaleEase=bezier(.65,0,.35,1)
export function shrinkProgress(t){
 return {scale:scaleEase(t),fade:scaleEase((t-.1)/.9)}
}
export function fitFocus(o){
 const maxLength=Math.floor(1906-o.tip[0]-o.opening*.05)
 o.length=Math.min(o.length,maxLength)
 const maxDepth=Math.min(85,Math.floor((1906-o.tip[0]-o.length)*200/o.opening))
 o.depth=Math.min(o.depth,maxDepth)
 return {maxLength,maxDepth}
}
export async function focusSource(){
 const [art,labels]=await Promise.all([loadDiagram('art'),loadDiagram('labels')])
 return ()=>{
  const saved=loadSlideScene(linesKey),cone=slideCone(saved.cone)
  const lines=saved.lines.map((l,i)=>i?l:{...l,first:true})
  const scene={...saved,cone,lines}
  const outline=focusDefaults(scene)
  try{
   const item=JSON.parse(localStorage.getItem(focusKey))
   if(item){
    for(const [id,,min,max] of [...firstCone,...focusGeometry,...stroke,...focusTiming]){
     // Update previous defaults while retaining custom settings.
     if(id==='depth'&&!item.perspectiveVersion&&item.depth===57)continue
     if(id==='opacity'&&!item.fadeVersion&&item.opacity===42)continue
     if(id==='shrink'&&!item.scaleCurve&&item.shrink===1.25)continue
     if(Number.isFinite(item[id])&&item[id]>=min&&item[id]<=max)outline[id]=item[id]
    }
    if(/^#[0-9a-f]{6}$/i.test(item.color))outline.color=item.color
   }
  }catch{}
  const prepared=lines.map(line=>prepareLine(line,scene.ink,cone))
  // A clear base keeps Lines' depth occlusion but lets the pigment fade
  // independently of the original wall, dashes and vertical lettering.
  const render=makeRenderer(new ImageData(1920,1080),prepared,true,cone,new ImageData(1920,1080))
  const drawing=render(lines,Math.max(...lines.map(l=>l.start+l.duration))+scene.hold)
  const layers={drawing,original:art(cone,true).base,labels:labels(cone,true).base}
  return {scene,outline,layers,warning:''}
 }
}

// The outline must close before the wall appears, even for older saved
// settings that drew the rim and sides together.
export function focusPhases(o,paths){
 const [sides,,rim]=schedule({...o,order:'sides'},paths)
 return {
  shrink:{start:o.delay,duration:o.shrink},
  settle:{start:o.delay+o.shrink,duration:o.settle},
  sides,rim,fill:{start:rim.start+rim.duration,duration:o.fade}
 }
}

// Fit complete dashes into each run. No short remnants at the ends and
// no changes to the spacing of marks that are already on screen.
function dashRun(from,to,dash,gap){
 const length=to-from
 if(length<=0)return []
 const n=Math.max(1,Math.round((length+gap)/(dash+gap)))
 const unit=length/(n*dash+(n-1)*gap)
 return Array.from({length:n},(_,i)=>{
  const start=from+i*(dash+gap)*unit
  return [start,start+dash*unit]
 })
}

export function focusDashes(o,paths){
 const [edge,,rim]=paths
 const {points,length}=rim
 const [x,y]=o.tip,[tx,ty]=edge.points[1].xy
 const dash=Math.min(o.dash,length/8)
 const gap=Math.max(o.gap,o.width*1.6)
 // The rear arc runs from upper tangent to lower tangent. Center a
 // single dash on each join, leaving a full gap at the ends of the sides.
 const ellipse=track(points.map(p=>p.xy))
 const bottom=ellipse.nearest(...paths[1].points[1].xy)
 const half=Math.min(dash/2,(length-bottom)/8)
 const sides=dashRun(0,edge.length-half-gap,o.dash,gap)
 const back=dashRun(-half,bottom+half,2*half,gap)
 // On the near arc the ellipse runs almost parallel to a side. Wait
 // until their perpendicular separation clears both round stroke caps.
 const clear=o.width*1.25+Math.min(gap*.35,4)
 let inset=half+gap
 for(let i=points.length-1;points[i].s>bottom;i--){
  const {xy:[u,v],s}=points[i]
  const distance=Math.abs((tx-x)*(v-y)-(ty-y)*(u-x))/edge.length
  if(distance>=clear){inset=Math.max(inset,length-s);break}
 }
 const front=dashRun(bottom+inset,length-inset,dash,gap)
 return {sides,back,front,ellipse}
}

// Traverse the sampled ellipse by arc length. Start just before the upper
// tangent so the seam falls in empty space, never inside a painted dash.
function traceRim(ctx,dashes,progress,width){
 const {ellipse,back,front}=dashes
 const first=back[0][0]
 const last=(front.at(-1)??back.at(-1))[1]
 const distance=first+(last-first)*progress
 const at=s=>ellipse.at(s<0?s+ellipse.length:s)
 for(const [run,alpha,weight] of [[dashes.back,.18,2.5],[dashes.front,.29,3.2]]){
  ctx.globalAlpha=alpha
  ctx.lineWidth=width*weight/2.6
  ctx.beginPath()
  for(const [start,end] of run){
   if(distance<=start)break
   const tip=Math.min(end,distance)
   const p=at(start)
   ctx.moveTo(p.x,p.y)
   for(let s=start+1;s<tip;s++){
    const q=at(s)
    ctx.lineTo(q.x,q.y)
   }
   const endPoint=at(tip)
   ctx.lineTo(endPoint.x,endPoint.y)
  }
  ctx.stroke()
 }
}

export function drawFocusOutline(ctx,o,paths,dashes,reach=1,arc=1){
 const [x,y]=o.tip,[ex,ey]=paths[0].points[1].xy
 // Match slide16.svg's round dashes and separate front/back weights.
 ctx.strokeStyle=o.color
 ctx.lineCap='round'
 ctx.lineJoin='round'
 ctx.globalAlpha=.24
 ctx.lineWidth=o.width
 ctx.beginPath()
 const length=paths[0].length
 const distance=reach*dashes.sides.at(-1)[1]
 for(const [start,end] of dashes.sides){
  if(start>=distance)break
  for(const sign of [-1,1]){
   const dx=(ex-x)/length,dy=sign*(y-ey)/length
   ctx.moveTo(x+dx*start,y+dy*start)
   ctx.lineTo(x+dx*Math.min(end,distance),y+dy*Math.min(end,distance))
  }
 }
 ctx.stroke()
 if(arc>0)traceRim(ctx,dashes,arc,o.width)
}

function surface(image){
 const canvas=new OffscreenCanvas(1920,1080)
 if(image)canvas.getContext('2d').putImageData(image,0,0)
 return canvas
}
// Keep the slide and its projected shading across timing and style edits.
const cache=new WeakMap()
export function focusRenderer(layers,o,transparent=false,paths=outlinePaths(o)){
 if(!cache.has(layers))cache.set(layers,{
  drawing:surface(layers.drawing),original:surface(layers.original),labels:surface(layers.labels),wall:surface()
 })
 const assets=cache.get(layers)
 const {drawing,original,labels,wall}=assets
 const dashes=focusDashes(o,paths)
 const phases=focusPhases(o,paths)
 const shape=[o.length,o.opening,o.depth].join('/')
 if(shape!==assets.shape){
  const ctx=wall.getContext('2d')
  ctx.clearRect(0,0,1920,1080)
  shadeCone(ctx,o,true)
  assets.shape=shape
 }
 const [x,y]=o.tip
 return (ctx,time)=>{
  const fraction=track=>clamp((time-track.start)/track.duration,0,1)
  const progress=shrinkProgress(fraction(phases.shrink))
  const scale=1+(o.scale/100-1)*progress.scale
  if(transparent)ctx.clearRect(0,0,1920,1080)
  else{ctx.fillStyle='#fff';ctx.fillRect(0,0,1920,1080)}
  ctx.save()
  ctx.globalAlpha=1+(o.opacity/100-1)*progress.fade
  ctx.translate(x,y)
  ctx.scale(scale,scale)
  ctx.drawImage(original,-x,-y)
  ctx.globalAlpha*=1+(o.inkLevel/100-1)*progress.fade
  ctx.drawImage(drawing,-x,-y)
  ctx.restore()
  const reach=strokeProgress(fraction(phases.sides))
  const arc=strokeProgress(fraction(phases.rim))
  const fade=fraction(phases.fill)
  if(reach>0){
   ctx.save()
   if(fade>0){
    ctx.globalAlpha=fade*fade*(3-2*fade)
    ctx.drawImage(wall,0,0)
   }
   drawFocusOutline(ctx,o,paths,dashes,reach,arc)
   ctx.restore()
  }
  ctx.drawImage(labels,0,0)
 }
}
