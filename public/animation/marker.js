// Small, repeatable changes in direction and pressure keep the ink fixed to
// the slide. Only the revealed length changes when scrubbing.
function noise(x,seed=0){
 const hash=n=>{
  const a=Math.sin(n*127.1+seed*311.7)*43758.5453
  return 2*(a-Math.floor(a))-1
 }
 const n=Math.floor(x),t=x-n
 return hash(n)+(hash(n+1)-hash(n))*t*t*(3-2*t)
}
export const strokeDefaults={
 pressure:72,bend:50,taper:85,dryness:72,split:78,roughness:65,grain:64,
 // How far a hand-drawn circle strays from round (Zoom only).
 wobble:50
}

// One wrist sweep, with a shallow bow and a small correction as the hand
// reaches the far end. Keep the fine surface texture out of the trajectory.
export function baseline(x,length=1000,{bend}=strokeDefaults){
 const t=Math.max(0,Math.min(1,x/length)),u=1-t
 const sweep=3*u*u*t*(-9)+3*u*t*t*5+t*t*t*1.6
 const drift=.83*(noise(x/132,4)-noise(0,4))+.36*(noise(x/49,6)-noise(0,6))
  +.12*(noise(x/21,9)-noise(0,9))
 return (sweep*Math.min(1,length/640)+drift)*bend/50
}

// Integrate a smoothstep velocity ramp at each end of a steady pull.
// Velocity and acceleration are continuous where the ramps meet the cruise.
const enter=.18,leave=.23,area=1-(enter+leave)/2
function ramp(t,duration){
 const u=t/duration
 return duration*u*u*u*(1-u/2)
}
export function strokeProgress(t){
 if(t<enter)return ramp(t,enter)/area
 if(t>1-leave)return 1-ramp(1-t,leave)/area
 return (t-enter/2)/area
}

// A pen has its own pressure rhythm. Measure it in pixels of travel so
// playback speed, scrubbing and export frame rate never change the marks.
export function variedWidth(s,width,jitter,seed){
 if(!jitter)return width
 const k=seed%100003
 const drift=.53*noise(s/86,k+101)+.26*noise(s/27,k+211)+.095*noise(s/8,k+307)
 return width*(1+drift*jitter/100)
}

// A broad felt tip can ride on one edge, open into two tracks under
// light pressure, then fill back in. Keep these changes in slide space.
const clamp=v=>Math.max(0,Math.min(1,v))
function smooth(v){
 const t=clamp(v)
 return t*t*(3-2*t)
}
// Given the distances where the pen slows (Zoom's circle), ink also pools: a
// broad, light swell across each slow stretch, a narrow pool where it is
// slowest, and a fuller touchdown dot. Without them the nib is unchanged.
// A held nib (held: true) carries on at full weight instead of lifting off.
export function nibRadius(x,length,width,{pressure,taper,held}=strokeDefaults,stops){
 const t=clamp(x/length)
 const lift=held?0:smooth((t-.9)/.1)
 const variation=.25*noise(x/97,3)+.07*noise(x/25,5)+.025*noise(x/7,7)
 const pool=stops?.14*Math.exp(-((x/5)**2))+stops.reduce((sum,d)=>sum+.07*Math.exp(-(((x-d)/55)**2))+.1*Math.exp(-(((x-d)/4)**2)),0):0
 return width*.5*(1+variation*pressure/100)*(1-.96*taper/100*lift)*(1+pool)
}

// Deterministic flecks in the ink. Adjacent texels share a grain, so
// highlights survive downsampling and don't shimmer when the camera moves.
function speck(x,y){
 let n=Math.imul(x,1597334677)^Math.imul(y,3812015801)
 n=Math.imul(n^(n>>>16),0x45d9f3b)
 return ((n^(n>>>16))>>>0)/4294967296
}
export const markerPadding=8
let cached
export function markerImage(length,width,style=strokeDefaults){
 const key=[length,width,...Object.keys(strokeDefaults).map(k=>style[k])].join('/')
 if(cached?.key===key)return cached
 const surface=document.createElement('canvas')
 const res=6,pad=markerPadding,height=32
 surface.width=(length+2*pad)*res
 surface.height=height*res
 const ctx=surface.getContext('2d')
 const image=ctx.createImageData(surface.width,surface.height)
 for(let i=0;i<surface.width;i++){
  const x=i/res-pad
  const y=height/2+baseline(x,length,style)
  const column=markerColumn(x,length,width,style),radius=column.radius
  for(let j=Math.floor((y-radius-1)*res);j<(y+radius+1)*res;j++){
   const dy=j/res-y
   const pixel=column.sample(dy,i,j)
   if(!pixel)continue
   const ink=pixel&255
   const p=(j*surface.width+i)*4
   image.data[p]=ink
   image.data[p+1]=ink-3
   image.data[p+2]=ink+2
   image.data[p+3]=pixel>>8
  }
 }
 ctx.putImageData(image,0,0)
 cached={key,pad,height,src:surface.toDataURL()}
 return cached
}
// Sample the same felt tip across a straight strip or along a moving
// normal. Each column shares its pressure, split and edge noise.
// These strands reuse the same few lattice points across every column.
const fiberLattice=Array.from({length:128},(_,i)=>noise(i-64,23))
function fiberNoise(x){
 const i=Math.floor(x),t=x-i
 if(i< -64||i>=63)return noise(x,23)
 const a=fiberLattice[i+64],b=fiberLattice[i+65]
 return a+(b-a)*t*t*(3-2*t)
}
export function markerColumn(x,length,width,style=strokeDefaults,stops){
 const t=clamp(x/length),radius=nibRadius(x,length,width,style,stops)
 const dry=style.dryness/100,rough=style.roughness/100,grain=style.grain/100
  const lift=style.held?0:smooth((t-.9)/.1)
  // Local breaks along the grain of the nib, with ink pooled at touchdown.
  const wear=dry*smooth(x/14)
  const split=style.split/100*smooth(x/14)
  const channel=split*(.93*noise(x/96,31)+.45*noise(x/39,42)+.3+lift*.95)
  const sideTrack=split*Math.exp(-(((t-.19)/.058)**2))
  const groove=.31*noise(x/85,14)+.1*noise(x/32,34)
  const top=.18*noise(x/2.6,16)+.08*noise(x/.85,29)
  const bottom=.19*noise(x/3.8,11)+.1*noise(x/.95,27)
  const scuffNoise=.18*noise(x/14,11)
  const cap=Math.max(0,-x,x-length)
  const fibers=.27*noise(x/13,21)+.16*noise(x/4,8)
  return {radius,sample(dy,i,j){
   const v=dy/radius
   const grit=speck(i,j)
   const tooth=speck(i>>1,j>>1)
   const edge=cap?Math.hypot(dy,cap):Math.abs(dy)
   const bleed=radius-edge+rough*((dy>0?bottom:top)+.44*(tooth-.5)+.22*(grit-.5))
   if(bleed<=0)return 0
   const strand=dy*2.4+fibers
   const fiber=fiberNoise(strand)
   const skip=speck(Math.floor(x/2.2),Math.floor(strand*1.6))
   const ridge=Math.max(channel-Math.abs(v-groove)*1.65,
    sideTrack-Math.abs(v+.46+.12*groove)*2.4)
   const streak=ridge+split*(.23*fiber+.15*(skip-.5))
   const gap=smooth((streak-.13)*4)
   const scuff=wear*(.31+.39*Math.abs(v)+.4*lift+scuffNoise)
   const pits=smooth((tooth+.24*grit+.16*skip-1.4+scuff*.52)*9)
   const ink=17+grain*(grit*17+tooth*16+fiber*5+16*skip*skip)
   const alpha=255*smooth(bleed*3+.25)*(1-gap)*(1-pits*.94)
   return (Math.round(alpha)<<8)|Math.round(ink)
  }}
}

// Bake the stroke along its path into short tiles, each owning one stretch
// of the stroke. Where the line crosses itself, each tile still holds only
// its own ink, so revealing a later stretch never uncovers ink early.
export const markerResolution=6
const res=markerResolution,tileLength=48,step=2
// Cache one path per worker. Only path edits need another nearest-segment
// search. Pigment changes reuse the texel positions and signed distances.
let geometry
export function* tileGeometry(path,width,stops,lane=0,count=1){
 const length=path.length,reach=width+4
 let tile=-1
 // Only the compact arrays survive each iteration.
 let best=new Float32Array(),along,across
 for(let from=-reach;from<length+reach;from+=tileLength){
  if(++tile%count!==lane)continue
  const to=Math.min(length+reach,from+tileLength)
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity
  for(let d=from;d<=to;d+=2){
   const p=path.at(d)
   x0=Math.min(x0,p.x);y0=Math.min(y0,p.y);x1=Math.max(x1,p.x);y1=Math.max(y1,p.y)
  }
  const gx=Math.floor((x0-reach)*res),gy=Math.floor((y0-reach)*res)
  const w=Math.ceil((x1+reach)*res)-gx,h=Math.ceil((y1+reach)*res)-gy
  // Maximum inked distance at any pressure or taper. The two edge noise
  // terms contribute at most .29 and the two grain terms at most .33.
  let band=0
  for(let q=Math.floor(from*res);q<=Math.ceil(to*res);q++){
   band=Math.max(band,nibRadius(q/res,length,width,{pressure:0,taper:0},stops),
     nibRadius(q/res,length,width,{pressure:100,taper:0},stops))
  }
  band=Math.min(reach,band+.63)
  if(best.length<w*h){
   const capacity=Math.ceil(w*h*1.25)
   best=new Float32Array(capacity)
   along=new Float32Array(capacity)
   across=new Float32Array(capacity)
  }
  best.fill(Infinity,0,w*h)
  for(let d=from-reach;d<to+reach;d+=step){
   const p=path.at(d),q=path.at(d+step)
   const vx=q.x-p.x,vy=q.y-p.y,l2=vx*vx+vy*vy||1,len=Math.sqrt(l2)
   const i0=Math.max(0,Math.floor((Math.min(p.x,q.x)-band)*res)-gx),i1=Math.min(w-1,Math.ceil((Math.max(p.x,q.x)+band)*res)-gx)
   const j0=Math.max(0,Math.floor((Math.min(p.y,q.y)-band)*res)-gy),j1=Math.min(h-1,Math.ceil((Math.max(p.y,q.y)+band)*res)-gy)
   for(let j=j0;j<=j1;j++){
    const Y=(gy+j+.5)/res
    for(let i=i0;i<=i1;i++){
     const X=(gx+i+.5)/res
     const t=Math.max(0,Math.min(1,((X-p.x)*vx+(Y-p.y)*vy)/l2))
     const ex=X-p.x-vx*t,ey=Y-p.y-vy*t,k=j*w+i
     const squared=ex*ex+ey*ey
     if(squared>band*band||squared>=best[k]*best[k])continue
     const e=Math.sqrt(squared)
     if(e<best[k]){best[k]=e;along[k]=d+t*len;across[k]=Math.sign(vx*ey-vy*ex)*e}
    }
   }
  }
  // Compact the sparse tile so even a large loop keeps a bounded working set.
  let n=0
  for(let k=0;k<w*h;k++){
   if(best[k]>band||along[k]<from||along[k]>=to)continue
   best[n]=k
   along[n]=Math.round(along[k]*res)
   across[n]=across[k]
   n++
  }
  yield {from,to,gx,gy,w,h,indices:best.slice(0,n),columns:along.slice(0,n),across:across.slice(0,n)}
 }
}

export function bakeTiles(path,style,stops,lane,count,version){
 const width=style.thickness
 if(!geometry||geometry.version!==version||geometry.lane!==lane){
  geometry={version,lane,tiles:[...tileGeometry(path,width,stops,lane,count)]}
 }
 const columns=[]
 return geometry.tiles.map(({from,to,gx,gy,w,h,indices,columns:qs,across})=>{
  const canvas=new OffscreenCanvas(w,h)
  const ctx=canvas.getContext('2d')
  const image=ctx.createImageData(w,h)
  for(let n=0;n<indices.length;n++){
   const q=qs[n]
   const c=columns[q]??=markerColumn(q/res,path.length,width,style,stops)
   if(Math.abs(across[n])>c.radius+.63)continue
   const k=indices[n],i=k%w,j=(k-i)/w
   const pixel=c.sample(across[n],gx+i,gy+j)
   if(!pixel)continue
   const shade=pixel&255,o=k*4
   image.data[o]=shade;image.data[o+1]=shade-3;image.data[o+2]=shade+2;image.data[o+3]=pixel>>8
  }
  ctx.putImageData(image,0,0)
  return {canvas:canvas.transferToImageBitmap(),from,to,x:gx/res,y:gy/res,w:w/res,h:h/res}
 })
}

// A felt nib is a domed bundle of fibres held at a tilt, so it meets the
// paper in an oval that keeps its angle on the page as the stroke turns,
// with a ragged rim where fibres catch the tooth. The rim shifts slowly
// with distance, never from frame to frame, so the leading edge reads as
// ink rather than a stencil.
const tilt=-.6
function footprint(ctx,x,y,r,d){
 const points=[]
 for(let i=0;i<56;i++){
  const a=i/56*2*Math.PI
  const rim=1+.07*Math.sin(3*a+d/37+1.1)+.045*Math.sin(7*a-d/23+.4)+.03*Math.sin(13*a+d/11+2.3)
  const u=1.22*r*rim*Math.cos(a),v=.86*r*rim*Math.sin(a)
  points.push([x+u*Math.cos(tilt)-v*Math.sin(tilt),y+u*Math.sin(tilt)+v*Math.cos(tilt)])
 }
 // Same winding as the rest of the clip, so the two shapes add up.
 const area=points.reduce((sum,[ax,ay],i)=>{const [bx,by]=points[(i+1)%points.length];return sum+(ax-x)*(by-y)-(bx-x)*(ay-y)},0)
 if(area<0)points.reverse()
 points.forEach(([px,py],i)=>i?ctx.lineTo(px,py):ctx.moveTo(px,py))
 ctx.closePath()
}

// Add a closed shape to the current path, wound the same way as every other
// shape in the clip so overlapping shapes add up instead of cancelling.
function polygon(ctx,points){
 const area=points.reduce((sum,[ax,ay],i)=>{const [bx,by]=points[(i+1)%points.length];return sum+ax*by-bx*ay},0)
 const ordered=area>0?points:[...points].reverse()
 ordered.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y))
 ctx.closePath()
}

// Draw the revealed stroke for each shutter sample. Samples add up with
// equal weight, like the lettering, so moving ink blurs the same way.
export function inkLayer(parent){
 const canvas=parent.appendChild(document.createElement('canvas'))
 const ctx=canvas.getContext('2d')
 let still
 return (s,path,stroke,samples,ratio,focal)=>{
  const w=Math.min(4096,Math.round(1920*ratio*Math.max(2,devicePixelRatio)))
  // No ink is visible before touchdown. Clear once when looping back.
  const blank=!stroke||samples.every(({tip,grow})=>tip<=-s.thickness||grow<=0)
  const key=blank?'blank'+w:samples.map(({tip,view})=>[tip,...view.frame].join(',')).join('/')+'|'+w+'|'+stroke.key
  if(key===still)return
  still=key
  if(canvas.width!==w){
   canvas.width=w
   canvas.height=Math.round(w*9/16)
  }
  ctx.setTransform(1,0,0,1,0,0)
  ctx.globalCompositeOperation='source-over'
  ctx.clearRect(0,0,canvas.width,canvas.height)
  if(blank)return
  ctx.globalCompositeOperation='lighter'
  ctx.imageSmoothingQuality='high'
  for(const {tip,view,grow=1} of samples){
   if(tip<=-s.thickness||grow<=0)continue
   const [x,y,z]=view.frame
   const k=w/1920*focal/z
   ctx.setTransform(k,0,0,k,w/2-x*k,canvas.height/2-y*k)
   ctx.globalAlpha=1/samples.length
   const p=path.at(tip)
   const r=nibRadius(tip,path.length,s.thickness,s,s.stopLengths)+.15
   const o=path.at(0)
   const r0=nibRadius(0,path.length,s.thickness,s,s.stopLengths)+.15
   for(const tile of stroke.tiles){
    if(tile.from>=tip+r)break
    if(Math.abs(tile.x+tile.w/2-x)>tile.w/2+w/(2*k)+2||
       Math.abs(tile.y+tile.h/2-y)>tile.h/2+canvas.height/(2*k)+2)continue
    // The stretch holding the start keeps the dot's own shape as the line's
    // first end, so the line grows out of the dot without the baked round
    // cap appearing around it.
    const start=tile.from<0
    const whole=tile.to<=tip-r||tip>=path.length+s.thickness
    // At touchdown the ink soaks out from the nib, and keeps spreading as
    // the line pulls away, so the dot and the line are one motion.
    if(whole&&!start&&grow>=1){
     ctx.drawImage(tile.canvas,tile.x,tile.y,tile.w,tile.h)
     continue
    }
    ctx.save()
    ctx.beginPath()
    const big=tileLength*4
    if(start&&whole)polygon(ctx,[[o.x-o.ty*big,o.y+o.tx*big],[o.x-o.ty*big+o.tx*big,o.y+o.tx*big+o.ty*big],[o.x+o.ty*big+o.tx*big,o.y-o.tx*big+o.ty*big],[o.x+o.ty*big,o.y-o.tx*big]])
    else if(start){
     // Between the dot and the nib. While the dot is still spreading, keep
     // this no wider than the dot so no sliver of stroke shows beside it.
     const span=grow<1?Math.min(r,r0)*grow:big
     polygon(ctx,[[o.x-o.ty*span,o.y+o.tx*span],[p.x-p.ty*span,p.y+p.tx*span],[p.x+p.ty*span,p.y-p.tx*span],[o.x+o.ty*span,o.y-o.tx*span]])
    }
    else polygon(ctx,[[p.x-p.ty*big,p.y+p.tx*big],[p.x-p.ty*big-p.tx*big,p.y+p.tx*big-p.ty*big],[p.x+p.ty*big-p.tx*big,p.y-p.tx*big-p.ty*big],[p.x+p.ty*big,p.y-p.tx*big]])
    if(start)footprint(ctx,o.x,o.y,r0*grow,0)
    if(!whole)footprint(ctx,p.x,p.y,r*grow,tip)
    ctx.clip()
    ctx.drawImage(tile.canvas,tile.x,tile.y,tile.w,tile.h)
    ctx.restore()
   }
  }
 }
}
