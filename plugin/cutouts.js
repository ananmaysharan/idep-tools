// Bias the origins of chains, leaving spacing, overlap and diameter to arrange().
function cornerOrigin(corner){
 if(!corner)return
 return rand=>{
  let x=rand(),y=rand()
  // Leave some outliers away from the chosen corner.
  const candidates=rand()<.025?1:16
  for(let i=1;i<candidates;i++){
   const u=rand(),v=rand()
   if(u*u+v*v<x*x+y*y){x=u;y=v}
  }
  return [corner.endsWith('right')?1-x:x,corner.startsWith('bottom')?1-y:y]
 }
}

// Start with solid stock. Keep the least opaque sample wherever punches overlap,
// including the contact shadow, so a second hole never paints over the first.
function punch(frame,scale,dots,color,opacity,finish,seed){
 const {width:w,height:h,data}=frame
 const [red,green,blue]=rgb(color),alpha=Math.round(255*opacity)
 const {base,grain,shadow,direction,variation}=finish
 const r=base/2,rand=grainRandom(seed)
 for(let i=0;i<data.length;i+=4){
  data[i]=red;data[i+1]=green;data[i+2]=blue;data[i+3]=alpha
 }
 const pad=2+.7/scale
 for(const dot of dots){
  const offset=Math.floor(rand()*262144)
  const angle=direction+(rand()-.5)*variation*1.5
  const strength=clamp(shadow*(1+variation*(rand()-.5)))
  const nx=Math.cos(angle),ny=Math.sin(angle)
  const left=Math.max(0,Math.floor((dot.x-r-pad)*scale))
  const right=Math.min(w,Math.ceil((dot.x+r+pad)*scale))
  const top=Math.max(0,Math.floor((dot.y-r-pad)*scale))
  const bottom=Math.min(h,Math.ceil((dot.y+r+pad)*scale))
  for(let y=top;y<bottom;y++){
   const dy=(y+.5)/scale-dot.y
   for(let x=left,i=4*(y*w+left);x<right;x++,i+=4){
    if(!data[i+3])continue
    const dx=(x+.5)/scale-dot.x
    const dist=Math.sqrt(dx*dx+dy*dy)
    if(dist>r+pad)continue
    if(dist<r-pad-4){data[i+3]=0;continue}
    // Only the cut fibers carry grain. Keep the broad frame the exact chosen color.
    const edge=grain*(.83*sample(dx*.26,dy*.26,offset)+.62*sample(dx*1.3,dy*1.3,offset+219))
    const inset=r-dist+edge
    const paper=clamp(.5-inset*scale)
    if(paper===1)continue
    const facing=clamp(-(dx*nx+dy*ny)/dist)
    const shade=(1-paper)*strength*(.15+.72*facing)*clamp(1-inset/(1.35+2.2*facing))**2
    const value=Math.round(alpha*(paper+shade))
    if(value>=data[i+3])continue
    data[i+3]=value
    if(!value)continue
    const mix=paper/(paper+shade)
    data[i]=red*mix+20*(1-mix)
    data[i+1]=green*mix+18*(1-mix)
    data[i+2]=blue*mix+16*(1-mix)
   }
  }
 }
}
function drawCutouts(target,preview=false){
 const [width,height]=dimensions()
 const finish=finishSettings(+$('#size').value)
 const dots=arrange(width,height,finish.base,+$('#count').value,$('#group').value/100,cornerOrigin($('#corner').value))
 $('main').style.setProperty('--ratio',width/height)
 const scale=preview ? .5 : 1
 target.width=width*scale
 target.height=height*scale
 const ctx=target.getContext('2d'),frame=ctx.createImageData(target.width,target.height)
 punch(frame,scale,dots,$('#framePicker').value,$('#frameAlpha').value/100,finish,patterns[index-1].positions[0][0])
 ctx.putImageData(frame,0,0)
}
async function outputCutouts(download){
 if(busy)return
 if(!$('#frameHex').reportValidity())return
 lock(true)
 statusLine.textContent='Preparing PNG…'
 try{
  const color=$('#framePicker').value.toUpperCase()
  drawCutouts(tile)
  const blob=await new Promise(resolve=>tile.toBlob(resolve,'image/png'))
  if(!blob)throw Error()
  if(download){
   const a=document.createElement('a')
   a.href=URL.createObjectURL(blob)
   a.download='Cutouts-'+tile.width+'x'+tile.height+'.png'
   document.body.append(a)
   a.click()
   a.remove()
   setTimeout(()=>URL.revokeObjectURL(a.href),30000)
   lock(false)
   statusLine.textContent=''
  }else{
   post({type:'cutouts',width:tile.width,height:tile.height,color,png:new Uint8Array(await blob.arrayBuffer())})
  }
 }catch{
  fail('Could not create the PNG. Try again.')
 }finally{
  tile.width=tile.height=1
 }
}
