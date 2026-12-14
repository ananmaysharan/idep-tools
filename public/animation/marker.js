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
 pressure:72,bend:50,taper:85,dryness:72,split:78,roughness:65,grain:64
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
export function nibRadius(x,length,width,{pressure,taper}=strokeDefaults){
 const t=clamp(x/length)
 const lift=smooth((t-.9)/.1)
 const variation=.25*noise(x/97,3)+.07*noise(x/25,5)+.025*noise(x/7,7)
 return width*.5*(1+variation*pressure/100)*(1-.96*taper/100*lift)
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
export function markerColumn(x,length,width,style=strokeDefaults){
 const t=clamp(x/length),radius=nibRadius(x,length,width,style)
 const dry=style.dryness/100,rough=style.roughness/100,grain=style.grain/100
  const lift=smooth((t-.9)/.1)
  // Local breaks along the grain of the nib, with ink pooled at touchdown.
  const wear=dry*smooth(x/14)
  const split=style.split/100*smooth(x/14)
  const channel=split*(.93*noise(x/96,31)+.45*noise(x/39,42)+.3+lift*.95)
  const sideTrack=split*Math.exp(-(((t-.19)/.058)**2))
  const groove=.31*noise(x/85,14)+.1*noise(x/32,34)
  const top=.18*noise(x/2.6,16)+.08*noise(x/.85,29)
  const bottom=.19*noise(x/3.8,11)+.1*noise(x/.95,27)
  const fibers=.27*noise(x/13,21)+.16*noise(x/4,8)
  return {radius,sample(dy,i,j){
   const v=dy/radius
   const grit=speck(i,j)
   const tooth=speck(i>>1,j>>1)
   const edge=Math.hypot(dy,Math.max(0,-x,x-length))
   const bleed=radius-edge+rough*((dy>0?bottom:top)+.44*(tooth-.5)+.22*(grit-.5))
   if(bleed<=0)return 0
   const strand=dy*2.4+fibers
   const fiber=noise(strand,23)
   const skip=speck(Math.floor(x/2.2),Math.floor(strand*1.6))
   const ridge=Math.max(channel-Math.abs(v-groove)*1.65,
    sideTrack-Math.abs(v+.46+.12*groove)*2.4)
   const streak=ridge+split*(.23*fiber+.15*(skip-.5))
   const gap=smooth((streak-.13)*4)
   const scuff=wear*(.31+.39*Math.abs(v)+.4*lift+.18*noise(x/14,11))
   const pits=smooth((tooth+.24*grit+.16*skip-1.4+scuff*.52)*9)
   const ink=17+grain*(grit*17+tooth*16+fiber*5+16*skip*skip)
   const alpha=255*smooth(bleed*3+.25)*(1-gap)*(1-pits*.94)
   return (Math.round(alpha)<<8)|Math.round(ink)
  }}
}
