import {origin,baseAspect,coneGeometry,defaultColor} from './line-path.js'
import {prepareLine,prepareStroke,makeRenderer} from './line-ink.js'
import {strokeProgress} from './marker.js'

export function matchLines(scene){
 return {length:scene.cone.length,opening:scene.cone.opening,depth:baseAspect*100,center:540}
}
export function defaults(scene){
 return {...matchLines(scene),width:4,dash:24,gap:15,color:defaultColor,order:'sides',
  delay:.45,duration:3.4,hold:1.25}
}
export const runtime=o=>Math.round((o.delay+(o.shrink??0)+(o.settle??0)+o.duration+(o.fade??0)+o.hold)*100)/100

// Use the actual Lines compositor once at pen-up, including every sticker.
// The resulting pixels are immutable for the entire second animation.
export function finalFrame(ctx,scene,transparent=false){
 const image=ctx.createImageData(1920,1080)
 const prepared=scene.lines.map(l=>prepareLine(l,scene.ink,scene.cone))
 const render=makeRenderer(image,prepared,transparent,scene.cone)
 return render(scene.lines,Math.max(...scene.lines.map(l=>l.start+l.duration))+scene.hold)
}
function sample(count,at){
 const points=[]
 let length=0
 for(let i=0;i<=count;i++){
  const xy=at(i/count)
  if(i){
   const [x,y]=points[i-1].xy
   length+=Math.hypot(xy[0]-x,xy[1]-y)
  }
  points.push({xy,s:length})
 }
 for(const p of points)p.t=p.s/length
 return {points,length}
}
export function outlinePaths(o){
 const {mid,span,point,ry}=coneGeometry(o)
 const top=mid+span,bottom=mid-span
 const tip=o.tip??origin
 const edge=([x,y])=>sample(1,t=>[tip[0]+(x-tip[0])*t,tip[1]+(y-tip[1])*t])
 // Positive angles follow the screen's clockwise rotation, beginning
 // precisely where the upper tangent meets the base.
 const base=sample(Math.ceil(Math.PI*2*ry),t=>point(top+Math.PI*2*t))
 return [edge(point(top)),edge(point(bottom)),base]
}
export function schedule(o,paths){
 const sides=Math.max(paths[0].length,paths[1].length)
 const split=sides/(sides+paths[2].length)
 const edgeTime=o.duration*split,baseTime=o.duration-edgeTime
 const both=o.order==='together'
 const start=o.delay+(o.shrink??0)+(o.settle??0)
 const edge={start:start+(o.order==='base'?baseTime:0),duration:both?o.duration:edgeTime,color:o.color}
 const base={start:start+(o.order==='sides'?edgeTime:0),duration:both?o.duration:baseTime,color:o.color}
 return [edge,edge,base]
}
export function prepareOutline(o,ink){
 const paths=outlinePaths(o)
 const style={...ink,width:o.width,taper:0,pressure:ink.pressure*.55,split:ink.split*.55}
 const prepared=paths.map((path,i)=>prepareStroke(path,style,123+i*317,o))
 return {paths,prepared}
}
export function drawOutline(output,base,compiled,o){
 const tracks=schedule(o,compiled.paths)
 const render=makeRenderer(output,compiled.prepared,false,undefined,base)
 // Ease the advancing tip, leaving completed dashes fixed in place.
 const ease=t=>strokeProgress(Math.max(0,Math.min(1,t)))
 const strokes=tracks.map(track=>({...track,ease}))
 return seconds=>render(strokes,seconds)
}
export function coneRenderer(ctx,s){
 const base=finalFrame(ctx,s,s.transparent)
 const draw=drawOutline(ctx.createImageData(1920,1080),base,prepareOutline(s.outline,s.ink),s.outline)
 const frames=Math.max(2,Math.round(s.total*(s.format==='gif'?s.gifFps:s.mp4Fps)))
 return (_,settings,f)=>ctx.putImageData(draw(f>=(frames-1)/frames?s.total:f*s.total),0,0)
}
