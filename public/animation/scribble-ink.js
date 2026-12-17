import {markerColumn,nibRadius} from './marker.js'

// The same felt tip as Zoom's circle, baked along a path into short tiles.
// A tile holds every texel its own stretch inks, so a later lap crossing an
// earlier one never uncovers ink early. Seen from the wide view, three
// texels per slide pixel is plenty and keeps a long scribble's memory small.
const step=2
// Short tiles bend smoothly when a warp reshapes the stroke.
// Tiles that end before `start` are left empty.
export function bakeInk(path,style,stops,res=3,tileLength=48,start=-Infinity){
 const width=style.thickness,length=path.length,reach=width+4
 const columns=new Map(),tiles=[]
 for(let from=-reach;from<length+reach;from+=tileLength){
  const to=Math.min(length+reach,from+tileLength)
  if(to<=start){tiles.push({from,to,empty:true});continue}
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity
  for(let d=from;d<=to;d+=2){
   const p=path.at(d)
   x0=Math.min(x0,p.x);y0=Math.min(y0,p.y);x1=Math.max(x1,p.x);y1=Math.max(y1,p.y)
  }
  const gx=Math.floor((x0-reach)*res),gy=Math.floor((y0-reach)*res)
  const w=Math.ceil((x1+reach)*res)-gx,h=Math.ceil((y1+reach)*res)-gy
  let band=0
  for(let d=Math.floor(from);d<=Math.ceil(to);d++){
   band=Math.max(band,nibRadius(d,length,width,{pressure:0,taper:0},stops),nibRadius(d,length,width,{pressure:100,taper:0},stops))
  }
  band=Math.min(reach,band+.63)
  const best=new Float32Array(w*h).fill(Infinity),along=new Float32Array(w*h),across=new Float32Array(w*h)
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
     const e=Math.sqrt(ex*ex+ey*ey)
     if(e>band||e>=best[k])continue
     best[k]=e;along[k]=d+t*len;across[k]=Math.sign(vx*ey-vy*ex)*e
    }
   }
  }
  const canvas=new OffscreenCanvas(w,h)
  const ctx=canvas.getContext('2d')
  const image=ctx.createImageData(w,h)
  let inked=false
  for(let k=0;k<w*h;k++){
   if(best[k]>band||along[k]<from||along[k]>=to)continue
   // Sample the nib in slide pixels, so grain matches Zoom's circle.
   const q=Math.round(along[k]*6)
   let c=columns.get(q)
   if(!c){c=markerColumn(q/6,length,width,style,stops);columns.set(q,c)}
   if(Math.abs(across[k])>c.radius+.63)continue
   const i=k%w,j=(k-i)/w
   const pixel=c.sample(across[k],Math.floor((gx+i)*6/res),Math.floor((gy+j)*6/res))
   if(!pixel)continue
   const shade=pixel&255,o=k*4
   image.data[o]=shade;image.data[o+1]=shade-3;image.data[o+2]=shade+2;image.data[o+3]=pixel>>8
   inked=true
  }
  if(columns.size>4000)columns.clear()
  if(!inked){tiles.push({from,to,empty:true});continue}
  ctx.putImageData(image,0,0)
  tiles.push({canvas:canvas.transferToImageBitmap(),from,to,x:gx/res,y:gy/res,w:w/res,h:h/res})
 }
 return tiles
}

// The felt nib's tilted, ragged oval where it meets the paper, as in Zoom.
const tilt=-.6
function footprint(ctx,x,y,r,d){
 const points=[]
 for(let i=0;i<56;i++){
  const a=i/56*2*Math.PI
  const rim=1+.07*Math.sin(3*a+d/37+1.1)+.045*Math.sin(7*a-d/23+.4)+.03*Math.sin(13*a+d/11+2.3)
  const u=1.22*r*rim*Math.cos(a),v=.86*r*rim*Math.sin(a)
  points.push([x+u*Math.cos(tilt)-v*Math.sin(tilt),y+u*Math.sin(tilt)+v*Math.cos(tilt)])
 }
 polygon(ctx,points)
}
function polygon(ctx,points){
 const area=points.reduce((sum,[ax,ay],i)=>{const [bx,by]=points[(i+1)%points.length];return sum+ax*by-bx*ay},0)
 const ordered=area>0?points:[...points].reverse()
 ordered.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y))
 ctx.closePath()
}

// Build a single outline in frame coordinates. Compressing separate raster
// tiles along the curve leaves seams as the circle turns edge-on.
function projectedStroke(ctx,{path,style,stops},warp,px){
 const n=Math.ceil(path.length/2),points=[]
 for(let i=0;i<=n;i++){
  const d=path.length*i/n
  const radius=nibRadius(d,path.length,style.thickness,style,stops)
  const r=radius*warp.flat*(1-warp.held)+warp.endRadius(d)*warp.held
  points.push([...warp.at(path,d),r])
 }
 ctx.setTransform(px,0,0,px,0,0)
 ctx.fillStyle='#242126'
 ctx.beginPath()
 for(const side of [1,-1]){
  for(let j=0;j<=n;j++){
   const i=side===1?j:n-j
   const [x,y,r]=points[i],a=points[Math.max(0,i-1)],b=points[Math.min(n,i+1)]
   const dx=b[0]-a[0],dy=b[1]-a[1],k=side*r/(Math.hypot(dx,dy)||1)
   ctx.lineTo(x-dy*k,y+dx*k)
  }
 }
 ctx.closePath()
 // The advancing pen in Lines has a flat leading edge.
 for(const i of [0,n]){
  const [x,y,r]=points[i]
  ctx.moveTo(x+r,y)
  ctx.arc(x,y,i?r*(1-warp.held):r,0,2*Math.PI,true)
 }
 ctx.fill()
}

export function inkCanvas(parent,focal){
 const canvas=parent.appendChild(document.createElement('canvas'))
 const ctx=canvas.getContext('2d')
 let still
 return (strokes,view,ratio,key='',warp=null)=>{
  const w=Math.min(4096,Math.round(1920*Math.max(warp?1:0,ratio*Math.max(2,devicePixelRatio))))
  const [x,y,z]=view.frame
  const next=[w,x,y,z,key,...strokes.map(s=>s.tip)].join('/')
  if(next===still)return
  still=next
  if(canvas.width!==w){canvas.width=w;canvas.height=Math.round(w*9/16)}
  ctx.setTransform(1,0,0,1,0,0)
  ctx.clearRect(0,0,canvas.width,canvas.height)
  const k=w/1920*focal/z
  ctx.setTransform(k,0,0,k,w/2-x*k,canvas.height/2-y*k)
  ctx.imageSmoothingQuality='high'
  const halfW=w/(2*k),halfH=canvas.height/(2*k)
  const px=w/1920
  if(warp){
   const mix=Math.min(1,warp.held/.12)
   if(mix>0){
    ctx.globalAlpha=mix
    projectedStroke(ctx,strokes[0],warp,px)
    ctx.globalAlpha=1
   }
   if(mix===1)return
   // Retain the original grain at the start, while the projection is
   // still nearly flat and each tile covers several screen pixels.
   const {path,tiles}=strokes[0]
   ctx.globalCompositeOperation='lighter'
   ctx.globalAlpha=1-mix
   for(const tile of tiles??[]){
    if(tile.empty)continue
    const d=(tile.from+tile.to)/2,m=path.at(d)
    const a=warp.at(path,d-3),b=warp.at(path,d+3),F=warp.at(path,d)
    const T=[(b[0]-a[0])/6,(b[1]-a[1])/6],len=Math.hypot(...T)||1
    const N=[-T[1]/len*warp.across,T[0]/len*warp.across]
    const A=T[0]*m.tx-N[0]*m.ty,C=T[0]*m.ty+N[0]*m.tx
    const B=T[1]*m.tx-N[1]*m.ty,D=T[1]*m.ty+N[1]*m.tx
    ctx.setTransform(A*px,B*px,C*px,D*px,(F[0]-A*m.x-C*m.y)*px,(F[1]-B*m.x-D*m.y)*px)
    ctx.drawImage(tile.canvas,tile.x,tile.y,tile.w,tile.h)
   }
   ctx.globalAlpha=1
   ctx.globalCompositeOperation='source-over'
   return
  }
  for(const {path,tiles,tip,style,stops} of strokes){
   if(!tiles||tip<=0)continue
   const r=nibRadius(tip,path.length,style.thickness,style,stops)+.15
   const p=path.at(tip)
   const done=tip>=path.length+style.thickness
   for(const tile of tiles){
    if(tile.from>=tip+r)break
    if(tile.empty)continue
    if(Math.abs(tile.x+tile.w/2-x)>tile.w/2+halfW+2||Math.abs(tile.y+tile.h/2-y)>tile.h/2+halfH+2)continue
    if(done||tile.to<=tip-r){
     ctx.drawImage(tile.canvas,tile.x,tile.y,tile.w,tile.h)
     continue
    }
    // Ink behind the nib, plus the nib's own footprint.
    const big=192
    ctx.save()
    ctx.beginPath()
    polygon(ctx,[[p.x-p.ty*big,p.y+p.tx*big],[p.x-p.ty*big-p.tx*big,p.y+p.tx*big-p.ty*big],[p.x+p.ty*big-p.tx*big,p.y-p.tx*big-p.ty*big],[p.x+p.ty*big,p.y-p.tx*big]])
    footprint(ctx,p.x,p.y,r,tip)
    ctx.clip()
    ctx.drawImage(tile.canvas,tile.x,tile.y,tile.w,tile.h)
    ctx.restore()
   }
  }
 }
}
