import assert from 'node:assert/strict'
import {initial} from '../public/animation/line-scene.js'
import {coneGeometry,origin} from '../public/animation/line-path.js'
import {defaults,outlinePaths,runtime} from '../public/animation/cone-render.js'
import {zoomDefaults,framing} from '../public/animation/line-zoom-render.js'
import {fitLong,longDefaults} from '../public/animation/long-cone.js'
import {dotDefaults,validShots,flights,shotTime,target,place,pose,extensionRenderer} from '../public/animation/dots-render.js'

const scene=initial()
const outline=defaults(scene)
const lineZoom={...zoomDefaults}
const source={...scene,outline,lineZoom}
const o=longDefaults(source)
assert.deepEqual(o.tip,[96,616])
assert(o.length>outline.length/lineZoom.zoom)
const shots=dotDefaults()
assert(validShots(shots))
assert(!validShots({...shots,speed:0}))
assert(!validShots({...shots,dots:[]}))
for(const zoom of [1,2,3.65,8]){
 for(const panX of [-960,-480,0,480,960]){
  const z={...lineZoom,zoom,panX,panY:136}
  const {x,y,scale}=framing(z,runtime(z))
  const cone=longDefaults({...source,lineZoom:z})
  assert.deepEqual(cone.tip,[x+origin[0]*scale,y+origin[1]*scale])
  for(const depth of [10,34,85]){
   for(const radius of [40,430,520]){
    const c={...cone,depth,radius}
    const limits=fitLong(c)
    assert(limits.maxLength>=limits.minLength)
    const {cx,center,rx,ry}=coneGeometry(c)
    assert(cx+rx<=1906&&center-ry>=14&&center+ry<=1066)
    assert.equal(ry,c.radius)
    for(const edge of outlinePaths(c).slice(0,2)){
     assert.deepEqual(edge.points[0].xy,c.tip)
     const [u,v]=edge.points.at(-1).xy
     assert(Math.abs((u-c.tip[0])*(u-cx)/rx**2+(v-c.tip[1])*(v-center)/ry**2)<1e-8)
    }
    const d={...shots.dots[0],size:180}
    for(const [dx,dy] of [[0,0],[10,60],[3000,20],[-100,-2500]]){
     place(c,d,cx+dx,center+dy)
     const end=target(c,d)
     for(let a=0;a<2*Math.PI;a+=.1){
      const r=end.size/2
      assert(Math.hypot((end.x+r*end.aspect*Math.cos(a)-cx)/rx,(end.y+r*Math.sin(a)-center)/ry)<=1)
     }
    }
   }
  }
 }
}
shots.speed=1.25
shots.dots[1].rate=2
const tracks=flights(o,shots)
assert.equal(tracks[1].duration,tracks[0].duration/2)
assert.equal(tracks[1].start,shots.delay+shots.interval)
for(const f of tracks){
 assert.equal(pose(o.tip,f,f.start),null)
 const mid=pose(o.tip,f,f.start+f.duration/2)
 assert(mid.x>o.tip[0]&&mid.x<f.end.x)
 for(const t of [f.land,f.land+.03,shotTime(tracks,shots)]){
  const p=pose(o.tip,f,t)
  assert.equal(p.x,f.end.x)
  assert.equal(p.y,f.end.y)
  assert.ok(p.sx>=f.end.aspect&&p.sx<=1)
  if(t>=f.land+.12)assert.equal(p.sx,f.end.aspect)
 }
}

// Record the transforms in place of browser rasterization. The ink,
// dashed paths and dot geometry are produced by the actual renderers.
const ctx={
 createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
 putImageData(frame){this.frame=frame;this.draws=[]},
 getImageData(){return this.background},
 save(){},restore(){},clearRect(){this.draws=[]},fillRect(){},
 drawImage(canvas,...args){this.draws.push(args)},
 beginPath(){},clip(){},fill(){this.draws.push(this.shape)},ellipse(x,y,rx,ry){this.shape=[x,y,rx,ry]}
}
globalThis.OffscreenCanvas=class {
 constructor(width,height){this.width=width;this.height=height}
 getContext(){return {createImageData:ctx.createImageData,putImageData(){}}}
}
source.lines=source.lines.slice(0,1)
source.lines[0].dot=true
for(const transparent of [false,true]){
 ctx.background=ctx.createImageData(1920,1080)
 if(!transparent)ctx.background.data.fill(255)
 const s={...source,transparent,format:transparent?'gif':'mp4',gifFps:25,mp4Fps:60,longCone:o,total:runtime(o)}
 const render=extensionRenderer(ctx,s)
 assert.deepEqual(ctx.draws,[[0,270,960,540]])
 render(ctx,s,0)
 assert.deepEqual(ctx.frame.data,ctx.background.data)
 render(ctx,s,1)
 const both=ctx.frame.data.slice()
 assert(both.some((v,i)=>v!==ctx.background.data[i]))
 const settings={...s,shots,total:shotTime(tracks,shots)}
 const shoot=extensionRenderer(ctx,settings)
 shoot(ctx,settings,0)
 assert.deepEqual(ctx.frame.data,both)
 assert.equal(ctx.draws.length,0)
 const n=Math.round(settings.total*(transparent?25:60))
 shoot(ctx,settings,(n-1)/n)
 assert.equal(ctx.draws.length,shots.dots.length)
 ctx.draws.forEach(([x,y,w,h],i)=>{
  assert.equal(x,tracks[i].end.x)
  assert.equal(y,tracks[i].end.y)
  assert.ok(Math.abs(w/h-tracks[i].end.aspect)<1e-8)
 })
 shoot(ctx,settings,0)
 assert.deepEqual(ctx.frame.data,both)
 assert.equal(ctx.draws.length,0)
}
