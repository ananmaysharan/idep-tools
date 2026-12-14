import assert from 'node:assert/strict'
import {initial,parse} from '../public/animation/line-scene.js'
import {coneGeometry,origin} from '../public/animation/line-path.js'
import {lineRenderer} from '../public/animation/line-ink.js'
import {defaults,finalFrame,outlinePaths,prepareOutline,schedule,drawOutline,coneRenderer,runtime} from '../public/animation/cone-render.js'

const ctx={
 createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
 putImageData(frame){this.frame=frame.data}
}
const output=ctx.createImageData(1920,1080)
const scene=initial()
const original=defaults(scene)
for(const option of [original,{...original,opening:960,depth:85,length:480,center:502},{...original,depth:10,opening:160,center:185}]){
 const {cx,center,rx,ry}=coneGeometry(option)
 const paths=outlinePaths(option)
 for(const side of paths.slice(0,2)){
  assert.deepEqual(side.points[0].xy,origin)
  const [x,y]=side.points.at(-1).xy
  const dot=(x-origin[0])*(x-cx)/rx**2+(y-origin[1])*(y-center)/ry**2
  assert(Math.abs(dot)<1e-9,'Each side meets the base at a tangent')
 }
 for(const {xy:[x,y]} of paths[2].points){
  assert(Math.abs(((x-cx)/rx)**2+((y-center)/ry)**2-1)<1e-9)
 }
}
for(const order of ['sides','base','together']){
 const o={...original,order}
 const [a,b,rim]=schedule(o,outlinePaths(o))
 assert.deepEqual(a,b)
 if(order==='sides')assert.equal(a.start+a.duration,rim.start)
 if(order==='base')assert.equal(rim.start+rim.duration,a.start)
 if(order==='together')assert.deepEqual(a,rim)
}
scene.lines=scene.lines.slice(0,2)
scene.lines[0].color='#3068bd'
scene.lines[0].dot=scene.lines[1].dot=true
scene.ink.jitter=54
scene.lines[0].freeEnd={reach:45,rim:213}
scene.lines[1].wrapEdits[1]=[22,43]
for(const mode of ['free','surface']){
 scene.cone.mode=mode
 const json=JSON.stringify(scene)
 const source=parse(json)
 const o={...defaults(source),color:'#b62010',hold:0}
 const total=runtime(o)
 const compiled=prepareOutline(o,source.ink)
 for(const {offsets} of compiled.prepared){
  assert(offsets.some((v,i)=>i&&v===offsets[i-1]),'Dash gaps contain no ink')
  assert(offsets.at(-1)>0)
 }
 for(const transparent of [false,true]){
  const lines={...source,transparent,total:10,format:'mp4',mp4Fps:60}
  lineRenderer(ctx,lines)(ctx,lines,1)
  const reference=ctx.frame
  const base=finalFrame(ctx,source,transparent)
  const draw=drawOutline(output,base,compiled,o)
  assert.deepEqual(draw(0).data,reference)
  assert.deepEqual(draw(o.delay).data,reference)
  const mid=draw(o.delay+1).data.slice()
  assert(mid.some((v,i)=>v!==reference[i]))
  const end=draw(total).data.slice()
  assert(end.some((v,i)=>v!==mid[i]))
  assert.deepEqual(draw(o.delay+1).data,mid)
  assert.deepEqual(draw(0).data,reference)
  assert.deepEqual(base.data,reference)
  const settings={...source,transparent,total,outline:o,format:transparent?'gif':'mp4',gifFps:25,mp4Fps:60}
  const exportFrame=coneRenderer(ctx,settings)
  exportFrame(ctx,settings,0)
  assert.deepEqual(ctx.frame,reference)
  const frames=Math.round(total*(transparent?25:60))
  exportFrame(ctx,settings,(frames-1)/frames)
  assert.deepEqual(ctx.frame,end)
 }
 assert.equal(JSON.stringify(source),json,'The saved Lines scene is unchanged')
}
