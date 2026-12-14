import assert from 'node:assert/strict'
import {initial} from '../public/animation/line-scene.js'
import {defaults,coneRenderer,runtime} from '../public/animation/cone-render.js'
import {zoomDefaults,sideOffset,framing,zoomRenderer} from '../public/animation/line-zoom-render.js'

const z=zoomDefaults
assert.deepEqual(framing(z,0),{scale:1,x:0,y:0})
assert.deepEqual(framing(z,z.delay),{scale:1,x:0,y:0})
assert.deepEqual(framing(z,runtime(z)),{scale:.5,x:0,y:270})
for(const side of [-1,0,1]){
 for(const easing of ['linear','sine','quart']){
  const move={...z,easing,panX:sideOffset(z.zoom,side)}
  let prev=1
  for(let i=0;i<=20;i++){
   const {scale,x}=framing(move,z.delay+z.duration*i/20)
   assert(scale<=prev && scale>=.5)
   assert(Math.abs(x-(1+side)*960*(1-scale))<1e-9)
   prev=scale
  }
  assert.deepEqual(framing(move,runtime(move)),{scale:.5,x:480*(side+1),y:270})
 }
}
const pan={...z,zoom:1,delay:0,duration:2,panX:170,panY:-120,easing:'linear'}
assert.deepEqual(framing(pan,1),{scale:1,x:85,y:-60})

// Use real ink for the handoff and record the transform calls to the browser's canvas.
const ctx={
 createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
 putImageData(frame){this.frame=frame.data},
 save(){},restore(){},
 clearRect(){this.draws=[];this.white=false},
 drawImage(plate,...coords){this.draws.push(coords)},
 fillRect(){this.white=true}
}
globalThis.OffscreenCanvas=class {
 getContext(){return {putImageData(){}}}
}
const scene=initial()
scene.lines=scene.lines.slice(0,2)
scene.lines[0].dot=true
scene.lines[0].color='#dc1047'
scene.ink.jitter=65
const outline={...defaults(scene),width:7,color:'#0369ab',order:'base',depth:43}
for(const transparent of [false,true]){
 scene.cone.mode=transparent?'surface':'free'
 const source={...scene,outline,transparent,format:transparent?'gif':'mp4',mp4Fps:60,gifFps:25,total:runtime(outline)}
 const json=JSON.stringify(source)
 coneRenderer(ctx,source)(ctx,source,1)
 const lastCone=ctx.frame
 ctx.frame=null
 const lineZoom={...z,blur:32,hold:0}
 const s={...source,lineZoom,total:runtime(lineZoom)}
 const render=zoomRenderer(ctx,s)
 render(ctx,s,0)
 assert.deepEqual(ctx.frame,lastCone)
 render(ctx,s,.5)
 assert.equal(ctx.draws.length,4)
 assert.equal(ctx.white,!transparent)
 const n=Math.round(s.total*(transparent?s.gifFps:s.mp4Fps))
 render(ctx,s,(n-1)/n)
 assert.deepEqual(ctx.draws,[[0,270,960,540]],'The last frame is sharp even with no hold')
 assert.equal(JSON.stringify(source),json)
}
