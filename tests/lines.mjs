import assert from 'node:assert/strict'
import {origin,layer,pathFor} from '../public/animation/line-path.js'
import {prepareLine,makeRenderer} from '../public/animation/line-ink.js'

const lead=layer(0)
for(let i=0;i<12;i++){
 const l=layer(i)
 for(const loops of [1,2,4,5,8,12]){
  const {tips,points}=pathFor({...l,loops})
  assert.equal(tips.length,loops)
  assert.deepEqual(points[0].xy,origin)
  assert.deepEqual(points.at(-1).xy,[l.x,l.y])
  assert.equal(points.at(-1).t,1)
  assert(points.every(({t,xy:[x,y]},j)=>x>=0&&x<=1920&&y>=0&&y<=1080&&(!j||t>=points[j-1].t)))
 }
}
const {tips}=pathFor(lead)
const moved=pathFor({...lead,edits:{0:[-20,30]}})
assert.deepEqual(moved.tips[0],[tips[0][0]-20,tips[0][1]+30])
assert.deepEqual(moved.tips.slice(1),tips.slice(1))
assert.deepEqual(moved.points.at(-1).xy,[lead.x,lead.y])
const lines=[lead,layer(1)]
const prepared=lines.map(l=>prepareLine(l,{width:5}))
const image={data:new Uint8ClampedArray(1920*1080*4)}
const render=makeRenderer(image,prepared)
const frame=t=>render(lines,t).data
assert(frame(0).every(v=>v===255))
const midway=frame(2).slice()
const held=frame(4.12).slice()
assert.deepEqual(held,frame(4.43))
assert(frame(9).some((v,i)=>v<held[i]))
assert.deepEqual(frame(2),midway,'seeking backwards should restore exactly the same ink')
assert.deepEqual(frame(4.12),held)
assert(makeRenderer(image,prepared,true)(lines,0).data.every(v=>v===0))

// Cone geometry, editing and scene compatibility.
const {endpoint,setEndpoint,defaultCone,rimPoint}=await import('../public/animation/line-path.js')
const {linePalette}=await import('../public/animation/line-palette.js')
const surface={...defaultCone,mode:'surface'}
const angles=new Set()
for(let i=0;i<12;i++){
 const l=layer(i)
 angles.add(l.rim)
 for(const loops of [1,5,12]){
  for(const [length,opening] of [[480,160],[1500,800],[1560,960]]){
   for(const mode of ['free','surface']){
    const cone={length,opening,mode}
    const path=pathFor({...l,loops},cone)
    assert.equal(path.tips.length,loops)
    assert.deepEqual(path.points[0].xy,origin)
    assert.deepEqual(path.points.at(-1).xy,endpoint(l,cone))
    assert.equal(path.points.at(-1).t,1)
    assert(path.points.every(({xy:[x,y],s,t},j)=>x>=0&&x<=1920&&y>=0&&y<=1080&&
      (!j||s>=path.points[j-1].s&&t>=path.points[j-1].t)))
   }
  }
 }
}
assert.equal(angles.size,12)
const small={mode:'free',length:480,opening:160}
const edit=layer(1)
for(const [x,y] of [[400,12],[1280,920],[1908,1068]]){
 setEndpoint(edit,small,x,y)
 assert.deepEqual(pathFor(edit,small).points.at(-1).xy,[x,y])
}
const before=pathFor(edit,small)
for(const angle of [0,42,90,180,279,359]){
 setEndpoint(edit,surface,...rimPoint(surface,angle))
 assert.equal(edit.rim,angle)
 assert.deepEqual(pathFor(edit,surface).points.at(-1).xy,rimPoint(surface,angle))
}
edit.wrapEdits[1]=[12,23]
assert.deepEqual(pathFor(edit,small),before)
assert.notDeepEqual(pathFor(edit,surface).tips,pathFor({...edit,wrapEdits:{}},surface).tips)
const regular={...lead,variation:0,scale:100}
const helix=pathFor(regular,surface)
for(let i=1;i<helix.points.length;i+=19){
 const u=i/(helix.points.length-1),[x,y]=helix.points[i].xy
 const dx=(x-origin[0]-u*surface.length)/(.17*surface.opening*u)
 const dy=(y-origin[1]-(540-origin[1])*u)/(.5*surface.opening*u)
 assert(Math.abs(dx**2+dy**2-1)<1e-8)
}

// Colored marker samples are independent of frame rate and seek direction.
const colored=[{...layer(0),color:'#ee5422'},{...layer(1),start:.5,color:'#2660c9'}]
const pens=linePalette(colored)
assert(pens.palette.length<=256)
for(const rgb of [[238,84,34],[38,96,201]])assert.deepEqual(pens.palette[pens.nearest(...rgb)],rgb)
const wraps=colored.map(l=>prepareLine(l,{width:5},surface))
for(const transparent of [false,true]){
 const draw=makeRenderer(image,wraps,transparent)
 const final=draw(colored,5).data.slice()
 assert(final.some((v,i)=>i%4===0&&v>final[i+2]+80))
 assert(final.some((v,i)=>i%4===0&&v+80<final[i+2]))
 draw(colored,.2)
 draw(colored,2.7)
 assert.deepEqual(draw(colored,5).data,final)
}

// Both export formats call lineRenderer. Compare its sampled image directly
// with the preview after a mid-animation seek, including mixed crossings.
const {lineRenderer}=await import('../public/animation/line-ink.js')
const settings={lines:colored,cone:surface,ink:{width:5},total:5}
let output
const ctx={
 createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
 putImageData:img=>{output=img.data}
}
const exportFrame=lineRenderer(ctx,settings)
exportFrame(ctx,settings,.63)
assert.deepEqual(output,makeRenderer(image,wraps)(colored,5*.63).data)

// The cone face is an editable disk. Dragging across the center must
// neither rotate earlier turns nor disturb the independent Free endpoint.
const inside=layer(3)
const unedited=pathFor(inside,surface)
const freeEnd=endpoint(inside,defaultCone)
for(const [x,y,percent] of [[1692,540,0],[1760,540,50],[1692,240,75],[1556,540,100]]){
 setEndpoint(inside,surface,x,y)
 assert.equal(inside.reach,percent)
 const moved=pathFor(inside,surface)
 assert.deepEqual(moved.points.at(-1).xy,[x,y])
 assert.deepEqual(moved.tips,unedited.tips)
 assert.deepEqual(endpoint(inside,defaultCone),freeEnd)
 assert(moved.points.every(({t},i)=>!i||t>=moved.points[i-1].t))
}
setEndpoint(inside,surface,1910,540)
assert.equal(inside.reach,100)
assert.deepEqual(endpoint(inside,surface),[1828,540])
setEndpoint(inside,surface,1692,640)
assert.deepEqual(endpoint(inside,{...surface,length:900,opening:400}),[1092,590])
assert.deepEqual(endpoint(JSON.parse(JSON.stringify(inside)),surface),[1692,640])

// Jitter varies width along the stroke and never re-rolls between frames.
const {variedWidth}=await import('../public/animation/marker.js')
const widths=Array.from({length:800},(_,i)=>variedWidth(i,5,100,inside.seed))
assert(Math.min(...widths)>0&&Math.min(...widths)<4&&Math.max(...widths)>6)
assert.equal(variedWidth(113,5,0,17),5)
assert.notEqual(variedWidth(113,5,80,17),variedWidth(113,5,80,18))
const ink={width:5,jitter:60}
const samples=prepareLine(inside,ink,surface)
assert.deepEqual(samples.times,prepareLine(inside,{width:5},surface).times)
const preview=makeRenderer(image,[samples])
const expected=preview([inside],inside.start+inside.duration).data.slice()
preview([inside],inside.start)
assert.deepEqual(preview([inside],inside.start+inside.duration).data,expected)
const jitterSettings={lines:[inside],ink,cone:surface,total:inside.start+inside.duration}
lineRenderer(ctx,jitterSettings)(ctx,jitterSettings,1)
assert.deepEqual(output,expected)

// Free has its own cone target without moving any of the notebook turns.
const {moveInOval,endControls}=await import('../public/animation/line-path.js')
const {stickerPose,paperDot}=await import('../public/animation/line-dot.js')
const freeLine=layer(0)
const originalPath=pathFor(freeLine),surfaceEnd=endpoint(freeLine,surface)
for(const angle of [0,90,153,270,359]){
 for(const reach of [0,35,100]){
  moveInOval(freeLine,defaultCone,...rimPoint(defaultCone,angle,reach))
  const shape=pathFor(freeLine)
  assert.equal(endControls(freeLine,defaultCone).reach,reach)
  assert.deepEqual(shape.points.at(-1).xy,rimPoint(defaultCone,angle,reach))
  assert.deepEqual(shape.tips,originalPath.tips)
  assert.deepEqual(shape.points.slice(0,shape.tail),originalPath.points.slice(0,originalPath.tail))
  assert.deepEqual(endpoint(freeLine,surface),surfaceEnd)
  assert.deepEqual(endpoint(freeLine,small),rimPoint(small,angle,reach))
 }
}
setEndpoint(freeLine,defaultCone,600,850)
assert.deepEqual(endpoint(freeLine,defaultCone),[600,850])
const centerDot={...layer(0),dot:true,reach:0}
const rimDot={...centerDot,reach:100,rim:0}
// Position alone changes when a sticker moves across the flat base.
for(const cone of [defaultCone,surface,{...surface,length:480,opening:960}]){
 const [,cy]=rimPoint(cone,0)
 const aspect=(rimPoint(cone,0)[0]-rimPoint(cone,180)[0])/(2*(rimPoint(cone,90)[1]-cy))
 const {light}=stickerPose(centerDot,cone)
 for(const rim of [0,45,90,135,180,225,270,315]){
  for(const reach of [0,50,100]){
   const dot={...rimDot,rim,reach,freeEnd:{rim,reach}}
   const pose=stickerPose(dot,cone)
   assert.deepEqual([pose.x,pose.y],rimPoint(cone,rim,reach))
   assert.equal(pose.tilt,0)
   assert.equal(pose.wide,1)
   assert(Math.abs(pose.thin/pose.wide-aspect)<1e-12)
   assert.equal(pose.light,light)
  }
 }
}
assert.deepEqual(paperDot(rimDot,surface),paperDot(rimDot,surface))
const dotPalette=linePalette([rimDot])
assert.deepEqual(dotPalette.palette[dotPalette.nearest(255,107,11)],[255,107,11])

// Stickers appear on pen lift, are composited once per frame even in
// overlapping areas, and are absent when scrubbing before the pen lifts.
for(const cone of [defaultCone,surface]){
 const first={...centerDot,start:0,duration:1}
 const second={...first,start:.5,dotColor:'#29beff'}
 const stacked=[first,second]
 const inkPaths=stacked.map(l=>prepareLine(l,ink,cone))
 for(const transparent of [false,true]){
  const paint=makeRenderer(image,inkPaths,transparent,cone)
  const intro=paint(stacked,.99).data.slice()
  const one=paint(stacked,1).data.slice()
  const both=paint(stacked,1.5).data.slice()
  const [x,y]=endpoint(first,cone).map(Math.round),p=4*(y*1920+x)
  assert(one[p]>one[p+2]+90)
  assert(both[p+2]>both[p]+90)
  assert.deepEqual(paint(stacked,2).data,both)
  assert.deepEqual(paint(stacked,.99).data,intro)
  assert.deepEqual(paint(stacked,1.5).data,both)
  const options={lines:stacked,ink,cone,total:1.5,transparent,format:'gif',gifFps:25}
  lineRenderer(ctx,options)(ctx,options,37/38)
  assert.deepEqual(output,both)
 }
}
