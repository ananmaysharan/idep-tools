import {endpoint,baseAspect} from './line-path.js'

// Every sticker lies on the same flat end face. Its center follows the
// endpoint, while its projection and lighting stay parallel to the base.
export function stickerPose(line,cone){
 const [x,y]=endpoint(line,cone)
 return {x,y,tilt:0,thin:baseAspect,wide:1,light:.94+.06*baseAspect}
}

// The sticker generator's seeded pulp and fiber field, sampled in paper
// coordinates rather than screen coordinates so the grain tilts too.
function random(seed){
 return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
}
let noise
function sample(x,y,offset){
 const u=Math.floor(x),v=Math.floor(y),a=x-u,b=y-v,j=offset+u+v*512
 return (noise[j&262143]*(1-a)+noise[(j+1)&262143]*a)*(1-b)
       +(noise[(j+512)&262143]*(1-a)+noise[(j+513)&262143]*a)*b
}
const clamp=t=>Math.max(0,Math.min(1,t))
export function paperDot(line,cone,pose=stickerPose(line,cone)){
 if(!noise){
  const rand=random(634)
  noise=new Float32Array(512*512)
  for(let i=0;i<noise.length;i++)noise[i]=rand()+rand()+rand()-1.5
 }
 const {x,y,tilt,thin,wide,light}=pose
 const c=Math.cos(tilt),s=Math.sin(tilt),r=line.dotSize/2,grain=.66
 const base=line.dotColor.slice(1).match(/../g).map(v=>parseInt(v,16))
 const rand=random(3127+line.seed),offset=rand()*262144|0,angle=rand()*Math.PI*2
 const cos=Math.cos(angle),sin=Math.sin(angle)
 const pad=Math.ceil(r+6),left=Math.max(0,Math.floor(x)-pad),top=Math.max(0,Math.floor(y)-pad)
 const w=Math.min(1920,Math.ceil(x)+pad)-left,h=Math.min(1080,Math.ceil(y)+pad)-top
 const pixels=new Uint8ClampedArray(w*h*4)
 for(let v=0;v<h;v++)for(let u=0;u<w;u++){
  const dx=left+u+.5-x,dy=top+v+.5-y,i=(v*w+u)*4
  const px=(dx*c+dy*s)/thin,py=(dy*c-dx*s)/wide
  const distance=Math.hypot(px,py)
  const grad=Math.hypot(px/thin,py/wide)/(distance||1)||1
  if((distance-r)/grad>5)continue
  const a=px*cos+py*sin,b=py*cos-px*sin
  const pulp=sample(a*.28,b*.36,offset),fiber=sample(a*.5,b*2.2,offset+342)
  const fine=noise[(offset+v*512+u)&262143]
  const cut=(r-distance+grain*(pulp*.15+fiber*.075))/grad
  const normal=(.34*(px*c/thin-py*s/wide)+.94*(px*s/thin+py*c/wide))/(r*grad)
  const face=clamp(.5+cut/1.18),cover=clamp(.5+(cut+grain*Math.max(0,normal))/1.18)
  const falloff=clamp(.5+(cut+1.7*normal)/3.4)
  const shadow=.24*(1-cover)*falloff**2*(3-2*falloff)
  const alpha=cover*.9+shadow
  if(!alpha)continue
  const edge=grain*clamp(1-Math.abs(cut-.34)/.83)
  const wear=edge*clamp((a/r-.91)*13)*clamp(.36+fiber*.7+pulp*.36)
  const detail=12*fine+10*fiber+7*pulp+6*sample(a/13,b/11,offset+739)
  const glint=edge*Math.max(0,-normal)*.48+wear*.72
  const shade=edge*(.09+.33*Math.max(0,normal))
  for(let k=0;k<3;k++){
   const dye=base[k]*light*(1-shade)+(252-base[k])*glint+grain*detail
   const paper=184-8*k+grain*(20*fiber+15*fine)-normal*23
   pixels[i+k]=(.9*(face*dye+paper*(cover-face))+24*shadow)/alpha
  }
  pixels[i+3]=255*alpha
 }
 return {left,top,w,h,pixels}
}

// Restore only the small rectangles covered by paper before drawing more
// ink. This avoids baking stickers into future frames or darkening on hold.
export function dotOverlay(lines,cone,data){
 const dots=lines.filter(l=>l.dot).map(l=>{
  const sprite=paperDot(l,cone)
  return {...sprite,at:l.start+l.duration,under:new Uint8ClampedArray(sprite.pixels.length)}
 }).sort((a,b)=>a.at-b.at)
 let count=0
 return {
  restore(){
   while(count){
    const {left,top,w,h,under}=dots[--count]
    for(let v=0;v<h;v++)data.set(under.subarray(v*w*4,(v+1)*w*4),((top+v)*1920+left)*4)
   }
  },
  paint(seconds){
   while(count<dots.length&&dots[count].at<=seconds+1e-8){
    const {left,top,w,h,under,pixels}=dots[count++]
    for(let v=0;v<h;v++){
     const start=((top+v)*1920+left)*4
     under.set(data.subarray(start,start+w*4),v*w*4)
     for(let u=0;u<w;u++){
      const i=(v*w+u)*4,j=start+u*4,a=pixels[i+3]/255
      if(!a)continue
      const back=data[j+3]/255*(1-a),total=a+back
      for(let k=0;k<3;k++)data[j+k]=(pixels[i+k]*a+data[j+k]*back)/total
      data[j+3]=255*total
     }
    }
   }
  }
 }
}
