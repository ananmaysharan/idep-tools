import {dotOverlay} from './line-dot.js'
import {pathFor,defaultColor,defaultCone} from './line-path.js'
import {markerColumn,strokeDefaults,variedWidth} from './marker.js'

// Cache ink in drawing order. A spatial wipe would uncover the return
// stroke at each crossing before the hand has actually drawn it.
export function prepareLine(line,ink,cone){
 return prepareStroke(pathFor(line,cone),ink,line.seed)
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
export function makeRenderer(image,prepared,transparent=false,cone=defaultCone,base=null){
 const {data}=image
 const coverage=new Uint32Array(1920*1080)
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
   sums?.fill(0)
   cursors.fill(0)
  }
  previous=seconds
  prepared.forEach(({times,offsets,pixels},i)=>{
   const {start,duration}=lines[i]
   const [red,green,blue]=colors[i]
   const progress=(seconds-start)/duration
   const f=lines[i].ease?lines[i].ease(progress):progress
   let k=cursors[i]
   const from=offsets[k]
   while(k<times.length&&times[k]<=f)k++
   cursors[i]=k
   for(let j=from;j<offsets[k];j++){
    const pixel=pixels[j],index=pixel>>>8,o=index*4
    // Nine samples per pixel. Cap overlap at the darkest part of the nib.
    const density=pixel&255,total=coverage[index]+=density
    const alpha=Math.min(1,total/2160)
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
 const render=makeRenderer(ctx.createImageData(1920,1080),s.lines.map(l=>prepareLine(l,s.ink,s.cone)),s.transparent,s.cone)
 return (_,settings,f)=>{
  const fps=settings.format==='gif'?settings.gifFps:settings.mp4Fps
  const frames=Math.max(1,Math.round(settings.total*fps))
  const last=f>=(frames-1)/frames&&settings.lines.some(l=>l.dot)
  ctx.putImageData(render(settings.lines,settings.total*(last?1:f)),0,0)
 }
}
