import {circlePath,schedule,follow,blockItems,printAt,overview,soak} from './circle.js'
import {textSettings} from './blocks.js'
import {pose,handheld,focal} from './camera.js'
import {strokeDefaults} from './marker.js'
import {lanes,runInk} from './ink-jobs.js'

// The Zoom shot without its page: its clock, camera and frames. The Zoom
// tab, Transition and the sequence export all build the shot from here.

export const zoomStrokeDefaults={...strokeDefaults,split:35}

// The shot's timings, in playing order. Drawing the circle also pauses
// at each of the five blocks.
export const zoomHolds={dwell:9.5,after:5}
export const zoomTimings=['before','duration','pause','drawTime','pullOut','after']
export function timeline(s){
 s.drawSpan=s.drawTime+5*s.dwell
 s.starts={}
 s.total=0
 for(const id of zoomTimings){
  s.starts[id]=s.total
  s.total+=id==='drawTime'?s.drawSpan:s[id]
 }
 s.zoomEnd=s.starts.pause
 s.drawStart=s.starts.drawTime
 s.outStart=s.starts.pullOut
 s.end=s.starts.after
}
// Where the word sits, from its size and position.
export function place(s,type){
 s.leftEdge=s.x+8
 s.centerY=s.y+s.size*.66
 s.lineX=s.leftEdge+type.prepare(s)+16
}
// The circle through the five blocks, with Text morph's words.
export function outline(s,type){
 s.text=textSettings()
 s.circle=circlePath(s,type.measure)
 s.stopLengths=s.circle.blocks.map(b=>b.stop)
}
// The camera's path along the circle, and when each block is printed and
// starts changing its word.
export function frameCamera(s){
 const landing=pose(s,1).frame
 s.follow=follow(s.circle,s.plan,landing,s.pullOut+s.after,[960/s.scale,540/s.scale])
 s.printed=printAt(s.circle,time=>{
  const [x,y,z]=pose(s,positionAt(time,s)).frame
  return {x,y,w:960*z/focal,h:540*z/focal}
 },s.starts.duration,s.outStart)
 s.cues=s.circle.blocks.map(b=>s.drawStart+s.plan.timeAt(b.stop-25))
}
// The whole shot from its settings.
export function buildShot(settings,type){
 const s={...settings}
 timeline(s)
 place(s,type)
 outline(s,type)
 s.wide=overview(s.circle,s,s.margin)
 s.plan=schedule(s.circle,s.drawTime,s.dwell)
 frameCamera(s)
 return s
}

const clamp=t=>Math.max(0,Math.min(1,t))
// The camera's place along the shot: -1 to 1 moving in, 1 to 2 drawing,
// 2 to 3 pulling out.
export function positionAt(time,shot){
 if(time>shot.outStart)return 2+clamp((time-shot.outStart)/shot.pullOut)
 if(time>shot.drawStart)return 1+clamp((time-shot.drawStart)/shot.drawSpan)
 return 2*clamp((time-shot.starts.duration)/shot.duration)-1
}
const shutterSamples=8
// Both sides of the cut use the same words, even with custom timings.
export function zoomBlocks(shot,time){
 return blockItems(shot.circle,shot.printed,Math.min(time,shot.total),shot.text,shot.cues,shot.total-.15)
}

// Everything needed to draw one moment of the shot. The lettering and the
// stroke are sampled at the same shutter times.
export function frameAt(time,shot){
 const position=positionAt(time,shot)
 const path=pose(shot,position)
 const view=handheld(shot,time,path)
 const shutter=Number.isInteger(position)?0:shot.blur/1000
 const count=shutter?shutterSamples:1
 const views=[],strokes=[]
 for(let i=0;i<count;i++){
  const when=shutter?time+(i/(count-1)-.5)*shutter:time
  const at=shutter?positionAt(when,shot):position
  const sample=shutter?handheld(shot,when,pose(shot,at)):view
  views.push(sample)
  // The dot spreads fast as the fibres soak, then settles.
  const soaked=Math.max(0,Math.min(1,(when-shot.drawStart)/soak))
  strokes.push({view:sample,tip:at>1?shot.plan.pen(when-shot.drawStart):-Infinity,grow:1-(1-soaked)**3})
 }
 // The word, plus the five blocks with their words morphing at each stop.
 const items=[{text:shot.word,weight:500,size:shot.size,tracking:-.02,x:shot.leftEdge,y:shot.centerY,align:'left',alpha:1,blur:0,dy:0},
  ...zoomBlocks(shot,time)]
 return {position,path,view,views,strokes,items}
}

// The circle's ink, baked in tiles across the ink workers.
export async function bakeCircle(shot){
 const style={thickness:shot.thickness}
 for(const key in strokeDefaults)style[key]=shot[key]
 const batches=await Promise.all(Array.from({length:lanes},(_,lane)=>runInk({
  kind:'circle',version:shot.geometryVersion,points:shot.circle.points,style,stops:shot.stopLengths,lane,count:lanes
 },lane)))
 return batches.flat().sort((a,b)=>a.from-b.from)
}
export function circleStroke(shot,tiles){
 return {tiles,key:shot.inkVersion,path:shot.circle,style:{
  thickness:shot.thickness,pressure:shot.pressure,taper:shot.taper,stopLengths:shot.stopLengths
 }}
}
