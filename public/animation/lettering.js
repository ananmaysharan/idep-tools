import {focal} from './camera.js'

// Rasterize the editable type once at high resolution. Re-laying out live
// glyphs at every camera scale can snap the baseline to whole device pixels.
export function lettering(parent){
 const canvas=parent.appendChild(document.createElement('canvas'))
 const ctx=canvas.getContext('2d')
 const source=document.createElement('canvas')
 const type=source.getContext('2d')
 let cached,res,dirty,width,still
 function prepare(s){
  const key=[s.word,s.size,s.scale].join('|')
  if(key===cached)return width
  cached=key
  still=null
  res=Math.max(8,Math.ceil(s.scale*2))
  function setFont(){
   type.font='500 '+s.size*res+'px Areal, Arial'
   type.letterSpacing=-s.size*res*.02+'px'
  }
  setFont()
  width=type.measureText(s.word).width/res
  // Cap the texture for very long words.
  res=Math.max(1,Math.min(res,Math.floor(15000/(width+s.size)),Math.floor(Math.sqrt(14000000/((width+s.size)*s.size*1.6)))))
  source.width=Math.ceil((width+s.size)*res)
  source.height=Math.ceil(s.size*1.6*res)
  setFont()
  type.fillText(s.word,s.size*.5*res,s.size*1.14*res)
  return width
 }
 function draw(s,views,ratio){
  const w=Math.min(4096,Math.round(1920*ratio*Math.max(2,devicePixelRatio)))
  const key=views.length===1?[w,s.leftEdge,s.centerY,...views[0].eye].join('/'):null
  if(key&&key===still)return
  still=key
  if(w!==canvas.width||canvas.height!==Math.round(w*9/16)){
   canvas.width=w
   canvas.height=Math.round(w*9/16)
   ctx.imageSmoothingQuality='medium'
   ctx.globalCompositeOperation='lighter'
  }
  if(dirty)ctx.clearRect(...dirty)
  let l=w,r=0,top=canvas.height,bottom=0
  ctx.globalAlpha=1/views.length
  for(const {eye:[x,y,z]} of views){
   const k=w/1920*focal/z
   const dx=w/2+(s.leftEdge-s.size*.5-x)*k
   const dy=canvas.height/2+(s.centerY-s.size*.8-y)*k
   const width=source.width*k/res,height=source.height*k/res
   if(dx+width<0||dx>w||dy+height<0||dy>canvas.height)continue
   ctx.drawImage(source,dx,dy,width,height)
   l=Math.min(l,dx);r=Math.max(r,dx+width)
   top=Math.min(top,dy);bottom=Math.max(bottom,dy+height)
  }
  dirty=r>l?[Math.floor(l)-1,Math.floor(top)-1,Math.ceil(r-l)+3,Math.ceil(bottom-top)+3]:null
 }
 return {prepare,draw}
}
