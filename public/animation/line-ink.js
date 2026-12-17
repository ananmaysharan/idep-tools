import {dotOverlay} from './line-dot.js'
import {pathFor,defaultColor,defaultCone} from './line-path.js'
import {coneVolume} from './cone-volume.js'
import {track} from './circle.js'
import {markerColumn,strokeDefaults,variedWidth,tileGeometry,markerResolution} from './marker.js?v=tiles2'
import {linesTarget,handover} from './tilt.js'

// Cache ink in drawing order. A spatial wipe would uncover the return
// stroke at each crossing before the hand has actually drawn it.
// The first line picks up where Transition leaves it: drawn through its
// first loop before the clock starts.
export function prepareLine(line,ink,cone,path=pathFor(line,cone)){
 const prepared=cone?.strokeOpening?feltStroke(path,ink,line.seed,cone):prepareStroke(path,ink,line.seed)
 if(line.first){
  const reach=handover(linesTarget(path.points.map(p=>p.xy)))
  prepared.drawn=path.points.find(p=>p.s>=reach)?.t??1
 }
 return prepared
}

// Project a 3D stroke through the same camera as the wall. Retain the
// depth and the exact subpixel for occlusion when two loops cross.
function feltStroke({points,tips},ink,seed,cone){
 const volume=coneVolume(cone),res=markerResolution
 const space=points.map(p=>volume.lift(...p.xy,p.t*tips.length,seed))
 const projected=space.map(p=>volume.project(p.point))
 const path=track(projected)
 const style={...strokeDefaults,...ink}
 const stops=tips.map(([x,y])=>path.nearest(x,y))
 const count=Math.ceil(path.length*res)+1
 const contrast=new Float32Array(count),depth=new Float32Array(count)
 const times=new Float32Array(count),offsets=new Uint32Array(count+1)
 const pixels=[],subpixels=[]
 let j=1
 for(let q=0;q<count;q++){
  const s=Math.min(path.length,q/res)
  while(j<points.length-1&&points[j].s<s)j++
  const a=points[j-1],b=points[j]
  times[q]=a.t+(b.t-a.t)*(s-a.s)/(b.s-a.s||1)
  const f=(s-a.s)/(b.s-a.s||1)
  depth[q]=projected[j-1][2]*(1-f)+projected[j][2]*f
  const distance=space[j-1].distance*(1-f)+space[j].distance*f
  contrast[q]=Math.exp(-distance/940)
 }
 const width=ink.width,band=width*(1+(ink.jitter||0)/100)
 let next=0
 for(const {gx,gy,w,indices,columns,across} of tileGeometry(path,band,stops)){
  const buckets=new Map()
  for(let n=0;n<indices.length;n++){
   const q=columns[n],s=q/res
   let bucket=buckets.get(q)
   if(!bucket){
    bucket={column:markerColumn(s,path.length,variedWidth(s,width,ink.jitter,seed),style,stops),samples:[]}
    buckets.set(q,bucket)
   }
   const k=indices[n],i=k%w,x=gx+i,y=gy+(k-i)/w
   if(x<0||y<0||x>=1920*res||y>=1080*res)continue
   const pixel=bucket.column.sample(across[n],x,y)
   const density=Math.round((pixel>>8)*(255-(pixel&255))/255)
   if(density)bucket.samples.push(((Math.floor(y/res)*1920+Math.floor(x/res))<<8)|density,(y%res)*res+x%res)
  }
  for(const q of [...buckets.keys()].sort((a,b)=>a-b)){
   const index=Math.max(0,Math.min(count-1,q))
   while(next<=index)offsets[next++]=pixels.length
   const samples=buckets.get(q).samples
   for(let i=0;i<samples.length;i+=2){
    pixels.push(samples[i])
    subpixels.push(samples[i+1])
   }
  }
 }
 offsets.fill(pixels.length,next)
 return {tips,times,offsets,pixels:Uint32Array.from(pixels),samplesPerPixel:res*res,contrast,depth,subpixels:Uint8Array.from(subpixels)}
}

export function prepareStroke({points,length,tips},ink,seed,dash=null){
 // Fit a whole number of repeats to each stroke to close the oval cleanly.
 const period=dash?length/Math.max(1,Math.round(length/(dash.dash+dash.gap))):0
 const on=dash?period*dash.dash/(dash.dash+dash.gap):0
 const style={...strokeDefaults,...ink}
 const count=Math.ceil(length*3),step=length/count
 const times=new Float32Array(count),offsets=new Uint32Array(count+1)
 const samples=[]
 let j=1
 for(let k=0;k<count;k++){
  const s=(k+.5)*step
  while(j<points.length-1&&points[j].s<s)j++
  const p=points[j-1],q=points[j],ds=q.s-p.s||1,f=(s-p.s)/ds
  const dx=(q.xy[0]-p.xy[0])/ds,dy=(q.xy[1]-p.xy[1])/ds
  const x=p.xy[0]+dx*(s-p.s),y=p.xy[1]+dy*(s-p.s)
  times[k]=p.t+f*(q.t-p.t)
  if(dash&&(s+on/2)%period>on){
   offsets[k+1]=samples.length
   continue
  }
  const width=variedWidth(s,ink.width,ink.jitter,seed)
  const column=markerColumn(s,length,width,style)
  const edge=Math.ceil((column.radius+.6)*3)
  for(let m=-edge;m<=edge;m++){
   const u=Math.floor(x-dy*m/3),v=Math.floor(y+dx*m/3)
   if(u<0||u>=1920||v<0||v>=1080)continue
   const pixel=column.sample(m/3,k*2+seed,96+m*2)
   const density=Math.round((pixel>>8)*(255-(pixel&255))/255)
   if(density)samples.push(((v*1920+u)<<8)|density)
  }
  offsets[k+1]=samples.length
 }
 return {tips,times,offsets,pixels:Uint32Array.from(samples)}
}
// Allocate depth samples only for pixels touched by ink. Each word stores
// a 20-bit camera depth, a 4-bit line index, and the visible ink density.
function depthBuffer(cone){
 const volume=coneVolume(cone)
 const ids=new Uint32Array(1920*1080),blocks=[]
 const size=markerResolution**2,transmission=[]
 let count=0
 function allocate(index){
  const id=++count
  if(!blocks[id>>10])blocks[id>>10]=new Uint32Array(size*1024)
  ids[index]=id
  const x=index%1920+.5,y=Math.floor(index/1920)+.5
  const hit=volume.ray(x,y)
  let light=1
  if(hit){
   const h=2*(y-cone.tip[1])/cone.opening
   const rim=cone.tip[0]+cone.length-cone.depth*cone.opening/200*Math.sqrt(Math.max(0,1-h*h))
   // The translucent wall sits in front of *all* the ink, including overlaps.
   // The opening is unobstructed, with a thin highlight on the cut edge.
   if(!hit.open)light=.84-.12*(1-hit.normal)-.045*hit.vertical
   light*=1-.6*Math.exp(-(((x-rim)/4)**2))
  }
  transmission[id]=light
  return id
 }
 return {
  reset(){
   ids.fill(0)
   for(const block of blocks)block.fill(0)
   count=0
  },
  write(index,sample,z,line,density){
   const id=ids[index]||allocate(index),block=blocks[id>>10],at=(id&1023)*size+sample
   const old=block[at],level=Math.max(1,Math.min(1048575,Math.round(z*64)+524288))
   const next=((level<<12)|(line<<8)|density)>>>0
   if(next<=old)return -1
   block[at]=next
   return old
  },
  light:index=>transmission[ids[index]]
 }
}

export function makeRenderer(image,prepared,transparent=false,cone=defaultCone,base=null){
 const {data}=image
 const coverage=new Uint32Array(1920*1080)
 const buffer=base&&prepared[0]?.depth?depthBuffer(cone):null
 // Accumulate pigment as integers so overlaps are identical after seeking,
 // regardless of the number of frames used to reach a given time.
 let colors,sums,dots
 const cursors=prepared.map(()=>0)
 let previous=Infinity
 return function render(lines,seconds){
  if(!colors){
   dots=dotOverlay(lines,cone,data)
   colors=lines.map(l=>(l.color||defaultColor).slice(1).match(/../g).map(v=>parseInt(v,16)))
   if(new Set(lines.map(l=>l.color||defaultColor)).size>1)sums=new Uint32Array(coverage.length*3)
  }
  dots.restore()
  if(seconds<previous){
   if(base)data.set(base.data)
   else data.fill(transparent?0:255)
   coverage.fill(0)
   buffer?.reset()
   sums?.fill(0)
   cursors.fill(0)
  }
  previous=seconds
  prepared.forEach(({times,offsets,pixels,drawn,samplesPerPixel,contrast,depth,subpixels},i)=>{
   const full=samplesPerPixel?255*samplesPerPixel:2160
   const {start,duration}=lines[i]
   const [red,green,blue]=colors[i]
   const progress=(seconds-start)/duration
   const eased=lines[i].ease?lines[i].ease(progress):progress
   // The rest of a line that opens part drawn spans its whole draw time.
   const f=drawn?drawn+(1-drawn)*Math.max(0,eased):eased
   let k=cursors[i]
   const from=offsets[k]
   let column=k
   while(k<times.length&&times[k]<=f)k++
   cursors[i]=k
   for(let j=from;j<offsets[k];j++){
    const pixel=pixels[j],index=pixel>>>8,o=index*4
    // Cap overlap at the darkest part of the nib.
    let density=pixel&255
    if(buffer){
     while(offsets[column+1]<=j)column++
     density=Math.round(density*contrast[column])
     if(!density)continue
     const old=buffer.write(index,subpixels[j],depth[column],i,density)
     if(old<0)continue
     if(old){
      const amount=old&255
      coverage[index]-=amount
      if(sums){
       const previousColor=colors[(old>>>8)&15]
       for(let c=0;c<3;c++)sums[index*3+c]-=previousColor[c]*amount
      }
     }
    }
    const total=coverage[index]+=density
    const alpha=Math.min(1,total/full)*(buffer?buffer.light(index):1)
    let r=red,g=green,b=blue
    if(sums){
     const p=index*3
     r=(sums[p]+=red*density)/total
     g=(sums[p+1]+=green*density)/total
     b=(sums[p+2]+=blue*density)/total
    }
    if(base){
     const back=base.data[o+3]/255*(1-alpha),a=back+alpha
     data[o]=(r*alpha+base.data[o]*back)/a
     data[o+1]=(g*alpha+base.data[o+1]*back)/a
     data[o+2]=(b*alpha+base.data[o+2]*back)/a
     data[o+3]=255*a
    }else if(transparent){
     data[o]=r;data[o+1]=g;data[o+2]=b;data[o+3]=alpha*255
    }else{
     data[o]=255-(255-r)*alpha
     data[o+1]=255-(255-g)*alpha
     data[o+2]=255-(255-b)*alpha
    }
   }
  })
  dots.paint(seconds)
  return image
 }
}
export function lineRenderer(ctx,s){
 const render=makeRenderer(ctx.createImageData(1920,1080),s.lines.map(l=>prepareLine(l,s.ink,s.cone)),s.transparent,s.cone,s.base)
 return (_,settings,f)=>{
  const fps=settings.format==='gif'?settings.gifFps:settings.mp4Fps
  const frames=Math.max(1,Math.round(settings.total*fps))
  const last=f>=(frames-1)/frames&&settings.lines.some(l=>l.dot)
  ctx.putImageData(render(settings.lines,settings.total*(last?1:f)),0,0)
 }
}
