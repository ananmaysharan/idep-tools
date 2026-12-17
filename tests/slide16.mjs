import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {initial,parse} from '../public/animation/line-scene.js'
import {pathFor,endpoint,rimPoint,moveInOval,endControls,setEndpoint} from '../public/animation/line-path.js'
import {prepareLine,makeRenderer,lineRenderer} from '../public/animation/line-ink.js'
import {linesTarget,strokeOnLines,handover} from '../public/animation/tilt.js'
import {coneVolume} from '../public/animation/cone-volume.js'
import {slideCone,slideScene,shadeCone} from '../public/animation/slide16.js'

test('slide 16 keeps all four labels and both pen modes share its tip and rim',()=>{
 const svg=readFileSync(new URL('../public/animation/slide16.svg',import.meta.url),'utf8')
 for(const label of ['intention','outcome','capability','possibility-space'])assert.ok(svg.includes('id="'+label+'"'))
 for(const mode of ['free','surface']){
  const scene=initial()
  const cone=slideCone({...scene.cone,mode})
  assert.deepEqual(cone.tip,[345.164,540])
  assert.deepEqual(rimPoint(cone,90),[1483.907,940])
  assert.ok(Math.abs(rimPoint(cone,0)[0]-1574.833)<.001)
  for(const line of scene.lines){
   moveInOval(line,cone,...rimPoint(cone,255,74))
   assert.deepEqual(endControls(line,cone),{rim:255,reach:74})
   const path=pathFor(line,cone)
   assert.deepEqual(path.points[0].xy,cone.tip)
   assert.deepEqual(path.points.at(-1).xy,endpoint(line,cone))
   const target=linesTarget(path.points.map(p=>p.xy))
   const warp=strokeOnLines(300,1800,target)
   assert.deepEqual(warp(0),cone.tip)
   const end=target.at(handover(target))
   assert.ok(warp(2100).every((v,i)=>Math.abs(v-end[i])<1e-8))
  }
 }
})

test('free endpoints round-trip between slide pixels and saved notebook coordinates',()=>{
 for(const length of [480,1500,1560])for(const opening of [160,540,960]){
  const scene=initial()
  Object.assign(scene.cone,{length,opening})
  const cone=slideCone(scene.cone)
  for(const xy of [[400,12],[1505,565],[1908,1068]]){
   setEndpoint(scene.lines[0],cone,...xy)
   const saved=parse(JSON.stringify(scene))
   assert.deepEqual(endpoint(saved.lines[0],cone),xy)
  }
 }
})

test('the first Lines frame matches the Transition landing with a persistent diagram',()=>{
 const {cone:source,lines,ink}=slideScene(),cone=slideCone(source)
 lines[0].first=true
 const createImageData=()=>({data:new Uint8ClampedArray(1920*1080*4)})
 const base=createImageData()
 base.data.fill(255)
 base.data[0]=33
 const first=prepareLine(lines[0],ink,cone)
 const frame=makeRenderer(createImageData(),[first],false,cone,base)([lines[0]],0)
 let output
 const ctx={createImageData,putImageData(image){output=image.data}}
 const s={lines,ink,cone,format:'mp4',mp4Fps:60,total:11,base}
 const draw=lineRenderer(ctx,s)
 for(const f of [0,.5,1,0]){
  draw(ctx,s,f)
  assert.equal(output[0],33)
  if(f===0)assert.deepEqual(output,frame.data)
 }
})

test('early loops can cross either side slightly and settle inside the cone',()=>{
 const {cone:source,lines}=slideScene(),cone=slideCone(source)
 const [x0,y0]=cone.tip,rx=cone.opening*cone.depth/200
 const slope=cone.opening/2/Math.sqrt(cone.length**2-rx**2)
 let above=false,below=false
 for(const line of lines){
  const {points}=pathFor(line,cone)
  const loop=linesTarget(points.map(p=>p.xy))
  assert.ok(Math.abs(loop.angle)<45&&loop.loop>0)
  for(const {xy:[x,y]} of points){
   const dx=x-x0
   const inside=dx<=cone.length-rx**2/cone.length
    ? Math.abs(y-y0)<=slope*dx
    : ((dx-cone.length)/rx)**2+((y-y0)*2/cone.opening)**2<=1
   if(!inside&&line.seed&&dx<cone.length*.35&&Math.abs(y-y0)-slope*dx<30){
    if(y<y0)above=true
    else below=true
    continue
   }
   assert.ok(inside,`Stroke ${line.seed} outside cone at ${x}, ${y}`)
  }
  assert.deepEqual(points.at(-1).xy,endpoint(line,cone))
 }
 assert.ok(above&&below)
})

test('later strokes explore both sides with the preset seeds and no end circles',()=>{
 const preset=JSON.parse(readFileSync(new URL('../public/animation/presets/neha.json',import.meta.url),'utf8'))
 const {cone:source,lines}=slideScene(),cone=slideCone(source)
 const tips=lines.map((line,i)=>{
  assert.equal(line.dot,false)
  const saved=preset.lines.lines[i]
  assert.equal(saved.seed,line.seed)
  assert.equal(saved.variation,line.variation)
  const path=pathFor(line,cone)
  assert.deepEqual(path.points,pathFor({...saved,dot:false},cone).points)
  return path.tips
 })
 for(const turn of [1,2,3,4]){
  const xs=tips.slice(1).map(t=>t[turn][0])
  assert.ok(Math.max(...xs)-Math.min(...xs)>100)
 }
 for(const stroke of tips.slice(1)){
  assert.ok(stroke.some(([,y])=>y>570)&&stroke.some(([,y])=>y<510))
 }
})

test('Lines adopts the Zoom nib and preserves later pen edits',()=>{
 const scene=slideScene(null,{thickness:8,split:67})
 assert.equal(scene.ink.width,8)
 assert.equal(scene.ink.split,24)
 scene.ink.split=35
 assert.equal(scene.ink.taper,85)
 scene.ink.width=5
 assert.deepEqual(slideScene(JSON.stringify(scene)),scene)
 const ink=prepareLine(scene.lines[0],scene.ink,slideCone(scene.cone))
 assert.equal(ink.samplesPerPixel,36)
 assert.ok(ink.pixels.length>0)
 assert.equal(ink.offsets.at(-1),ink.pixels.length)
 assert.ok(ink.times.every((t,i)=>!i||t>=ink.times[i-1]))
})

test('the translucent wall stays within the original outline and fades with the diagram',()=>{
 const scene=slideScene(),cone=slideCone(scene.cone)
 const createImageData=(w=1920,h=1080)=>({data:new Uint8ClampedArray(w*h*4),width:w})
 let alpha
 shadeCone({createImageData,putImageData(image,x,y){
  alpha=(u,v)=>image.data[4*((v-y)*image.width+u-x)+3]
 }},cone,true)
 assert.equal(alpha(400,300),0)
 assert.equal(alpha(1575,540),0)
 assert.ok(alpha(1000,700)>alpha(1000,540))
 assert.ok(alpha(1400,540)>alpha(1520,540))
 const first={...scene.lines[0],first:true}
 const prepared=[prepareLine(first,scene.ink,cone)]
 const white=createImageData()
 white.data.fill(255)
 const before=makeRenderer(createImageData(),prepared,false,cone)([first],0)
 const after=makeRenderer(createImageData(),prepared,false,cone,white)([first],0)
 // The front wall veils the stroke when the diagram appears.
 const shift=after.data.reduce((max,v,i)=>Math.max(max,v-before.data[i]),0)
 assert.ok(shift>=40&&shift<=130,`Opening ink contrast changed by ${shift}`)
})

test('the 3D paths project back to the artwork at every opening',()=>{
 const scene=slideScene()
 for(const opening of [160,800,960]){
  const cone=slideCone({...scene.cone,opening})
  const volume=coneVolume(cone)
  const [x,y]=cone.tip
  assert.ok(volume.ray(x+cone.length,y).open)
  assert.ok(!volume.ray(x+cone.length/2,y).open)
  for(const line of scene.lines){
   const {points}=pathFor(line,cone)
   for(const {xy,t} of points){
    const {point,distance}=volume.lift(...xy,t*line.loops,line.seed)
    const [u,v,z]=volume.project(point)
    assert.ok(Math.hypot(u-xy[0],v-xy[1])<1e-8&&Number.isFinite(z))
    assert.ok(distance>=0)
    const ray=volume.ray(...xy)
    if(ray)assert.ok(point[2]>=ray.far-1e-7&&point[2]<=ray.near+1e-7)
   }
  }
 }
})

test('near ink occludes far ink regardless of drawing order and seeking',()=>{
 const cone=slideCone(slideScene().cone)
 const index=540*1920+960
 const sample=z=>({times:[.5],offsets:[0,36],pixels:Array(36).fill((index<<8)|255),
  samplesPerPixel:36,contrast:[1],depth:[z],subpixels:Array.from({length:36},(_,i)=>i)})
 const image=()=>({data:new Uint8ClampedArray(1920*1080*4).fill(255)})
 const line=color=>({start:0,duration:1,color,dot:false})
 for(const reverse of [true,false]){
  const lines=[line('#ff0000'),line('#0000ff')],strokes=[sample(220),sample(10)]
  if(reverse){lines.reverse();strokes.reverse()}
  const render=makeRenderer(image(),strokes,false,cone,image())
  for(const t of [1,0,1]){
   const {data}=render(lines,t)
   assert.equal(data[index*4],255)
   if(t)assert.ok(data[index*4+2]<100)
   else assert.equal(data[index*4+2],255)
  }
 }
})
