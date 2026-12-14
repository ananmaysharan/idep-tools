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
// One wrist sweep, with a shallow bow and a small correction as the hand
// reaches the far end. Keep the fine surface texture out of the trajectory.
export function baseline(x,length=1000){
 const t=Math.max(0,Math.min(1,x/length)),u=1-t
 const sweep=3*u*u*t*(-9)+3*u*t*t*5+t*t*t*1.6
 const drift=.83*(noise(x/132,4)-noise(0,4))+.36*(noise(x/49,6)-noise(0,6))
  +.12*(noise(x/21,9)-noise(0,9))
 return sweep*Math.min(1,length/640)+drift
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

// Locate each ink sample along the same motion curve. The nib settles
// under pressure, runs slightly narrower at speed, then lifts at the end.
export function nibRadius(x,length,width){
 const t=Math.max(0,Math.min(1,x/length))
 const fast=Math.min(1,t*area*2/enter,(1-t)*area*2/leave)
 const pressure=1.035-.06*fast*(2-fast)+.05*noise(x/104,3)+.024*noise(x/32,5)+.012*noise(x/12,7)
 return width*.5*pressure
}

export const markerPadding=8
let cached
export function markerImage(length,width){
 if(cached?.length===length&&cached.width===width)return cached
 const surface=document.createElement('canvas')
 const res=6,pad=markerPadding,height=32
 surface.width=(length+2*pad)*res
 surface.height=height*res
 const ctx=surface.getContext('2d')
 const image=ctx.createImageData(surface.width,surface.height)
 let seed=42
 const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
 for(let i=0;i<surface.width;i++){
  const x=i/res-pad
  const y=height/2+baseline(x,length)
  const radius=nibRadius(x,length,width)
  const dry=(.5+.5*noise(x/54,12))*(1-.65*Math.exp(-Math.min(Math.abs(x),Math.abs(length-x))/11))
  for(let j=Math.floor((y-radius-1)*res);j<(y+radius+1)*res;j++){
   const dy=j/res-y
   const edge=Math.hypot(dy,Math.max(0,-x,x-length))
   const bleed=radius-edge+.19*(random()-.5)+.075*noise(x/1.4,dy>0?15:17)
   if(bleed<=0)continue
   const fiber=noise(dy*3+.12*noise(x/15),21)
   const ink=12+random()*21+dry*12+Math.max(0,fiber-.35)*dry*76+noise(x/3,Math.floor(dy*2))*5
   const p=(j*surface.width+i)*4
   image.data[p]=ink
   image.data[p+1]=ink
   image.data[p+2]=ink+2
   image.data[p+3]=255*Math.min(1,bleed*res)
  }
 }
 ctx.putImageData(image,0,0)
 cached={length,width,pad,height,src:surface.toDataURL()}
 return cached
}
