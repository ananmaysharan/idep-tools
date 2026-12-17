import {track} from './circle.js'
import {bakeTiles} from './marker.js'
import {prepareLine} from './line-ink.js?v=future-3'
import {prepareOutline} from './cone-render.js'

export function prepare(job){
 if(job.kind==='circle'){
  const {points,style,stops,lane,count}=job
  return bakeTiles(track(points),style,stops,lane,count,job.version)
 }
 if(job.kind==='outline')return prepareOutline(job.outline,job.ink)
 return prepareLine(job.line,job.ink,job.cone,job.path)
}

if(typeof document==='undefined'&&typeof self!=='undefined'){
 self.onmessage=({data})=>{
  const result=prepare(data)
  const buffers=stroke=>[stroke.pixels.buffer,stroke.offsets.buffer,stroke.times.buffer,...(stroke.contrast?[stroke.contrast.buffer,stroke.depth.buffer,stroke.subpixels.buffer]:[])]
  const transfer=data.kind==='circle'?result.map(tile=>tile.canvas)
   :data.kind==='outline'?result.prepared.flatMap(buffers):buffers(result)
  self.postMessage(result,transfer)
 }
}
