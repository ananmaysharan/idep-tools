import {focal} from './camera.js'

// Rasterize each piece of type once at high resolution. Re-laying out live
// glyphs at every camera scale can snap the baseline to whole device pixels.
export function lettering(parent){
 const canvas=parent.appendChild(document.createElement('canvas'))
 const ctx=canvas.getContext('2d')
 const measurer=document.createElement('canvas').getContext('2d')
 const sprites=new Map(),widths=new Map()
 let pixels=0
 let res=8,dirty,still
 const font=(weight,size,scale)=>weight+' '+size*scale+'px Areal, Arial'
 function measure(text,weight,size,tracking){
  const key=[text,weight,size,tracking].join('|')
  if(widths.has(key))return widths.get(key)
  measurer.font=font(weight,size,1)
  measurer.letterSpacing=size*tracking+'px'
  const width=measurer.measureText(text).width
  if(widths.size>=256)widths.clear()
  widths.set(key,width)
  return width
 }
 // The sprite's left padding is half the size, and its baseline sits 0.34
 // of the size below the item's centre line.
 function sprite({text,weight,size,tracking,color='#000'}){
  const key=[text,weight,size,tracking,color,res].join('|')
  let made=sprites.get(key)
  if(made){
   sprites.delete(key)
   sprites.set(key,made)
   return made
  }
  const width=measure(text,weight,size,tracking)
  const scale=Math.max(1,Math.min(res,Math.floor(15000/(width+size)),Math.floor(Math.sqrt(14000000/((width+size)*size*1.6)))))
  const source=new OffscreenCanvas(Math.ceil((width+size)*scale),Math.ceil(size*1.6*scale))
  const type=source.getContext('2d')
  type.font=font(weight,size,scale)
  type.letterSpacing=size*scale*tracking+'px'
  type.fillStyle=color
  type.fillText(text,size*.5*scale,size*1.14*scale)
  // Keep recent sizes across a drag, bounded by texture memory.
  pixels+=source.width*source.height
  while(pixels>32000000&&sprites.size){
   const oldest=sprites.keys().next().value
   const {source}=sprites.get(oldest)
   pixels-=source.width*source.height
   source.close()
   sprites.delete(oldest)
  }
  made={source:source.transferToImageBitmap(),width,scale}
  sprites.set(key,made)
  return made
 }
 function prepare(s){
  const next=Math.max(8,Math.ceil(s.scale*2))
  if(next!==res){res=next;still=null}
  return measure(s.word,500,s.size,-.02)
 }
 function draw(items,views,ratio){
  const w=Math.min(4096,Math.round(1920*ratio*Math.max(2,devicePixelRatio)))
  const key=[w,JSON.stringify(items),...views.map(v=>v.frame.join(','))].join('/')
  if(key===still)return
  still=key
  if(w!==canvas.width||canvas.height!==Math.round(w*9/16)){
   canvas.width=w
   canvas.height=Math.round(w*9/16)
   dirty=null
  }
  ctx.globalCompositeOperation='source-over'
  ctx.filter='none'
  if(dirty)ctx.clearRect(...dirty)
  ctx.imageSmoothingQuality='medium'
  ctx.globalCompositeOperation='lighter'
  let l=w,r=0,top=canvas.height,bottom=0
  for(const {frame:[x,y,z]} of views){
   const k=w/1920*focal/z
   for(const item of items){
    if(item.alpha<=0)continue
    const width=measure(item.text,item.weight,item.size,item.tracking)
    const left=item.align==='center'?item.x-width/2:item.x
    const dx=w/2+(left-item.size*.5-x)*k
    const dy=canvas.height/2+(item.y+(item.dy||0)-item.size*.8-y)*k
    if(dx>w||dy>canvas.height||dx+(width+item.size+1)*k<0||dy+(item.size*1.6+1)*k<0)continue
    const {source,scale}=sprite(item)
    const sw=source.width*k/scale,sh=source.height*k/scale
    if(dx+sw<0||dx>w||dy+sh<0||dy>canvas.height)continue
    ctx.globalAlpha=item.alpha/views.length
    ctx.filter=item.blur?'blur('+item.blur*k+'px)':'none'
    // Optional mask to a band of the slide, and a vertical squash about the
    // item's centre line for words rolling over.
    if(item.clip){
     ctx.save()
     ctx.beginPath()
     ctx.rect(0,canvas.height/2+(item.clip[0]-y)*k,w,(item.clip[1]-item.clip[0])*k)
     ctx.clip()
    }
    const squash=item.scaleY??1
    const middle=canvas.height/2+(item.y+(item.dy||0)-y)*k
    ctx.drawImage(source,dx,middle+(dy-middle)*squash,sw,sh*squash)
    if(item.clip)ctx.restore()
    const spread=item.blur?item.blur*k*3:0
    l=Math.min(l,dx-spread);r=Math.max(r,dx+sw+spread)
    top=Math.min(top,dy-spread);bottom=Math.max(bottom,dy+sh+spread)
   }
  }
  ctx.filter='none'
  dirty=r>l?[Math.floor(l)-1,Math.floor(top)-1,Math.ceil(r-l)+3,Math.ceil(bottom-top)+3]:null
 }
 return {prepare,measure,draw}
}
