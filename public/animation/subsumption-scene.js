// Figma, December review. Rectangles on the 1920 x 1080 opening slide.
// Each row starts with its vertical caption. The source doubles as a sprite
// sheet so the very first frame and the objects in flight use the same pixels.
const rows=[
 [[82,162,82,122],[212,99,186,248],[440,109,130,228],[612,100,137,246],[791,111,92,224],
  [925,126,82,194],[1049,103,179,240],[1270,108,261,230],[1573,131,229,184]],
 [[82,447,82,207],[234,452,119,189],[379,450,217,193],[622,447,171,199],[819,473,318,147],
  [1163,447,203,199],[1392,491,213,111],[1631,498,206,97]],
 [[82,810,82,115],[217,777,255,181],[509,754,212,227],[758,754,173,227],[968,763,163,209],
  [1168,765,164,205],[1369,765,217,205],[1623,765,205,205]]
]
// Right to left, interleaved across the rows. The hand closes the sequence.
const order=[[21,18,14,12,10,7,3,1],[19,15,13,9,5,4,0],[20,17,16,11,8,6,2]]
export const pieces=rows.flatMap(([caption,...items],row)=>items.map(([x,y,w,h],i)=>({
 row,rank:order[row][i],x:x+w/2,y:y+h/2,w,h,
 // Deterministic variations let the very same path be scrubbed backwards.
 bank:Math.sin(2.35*i+3.4*row+.7),lift:Math.cos(4.2*i+row*2.5)
})))
export const defaults={before:.55,fade:.6,shift:1,draw:2.45,settle:.85,after:1.1,
 stagger:68,arc:65,turn:17,blur:7}
export const spans=s=>[s.before,s.fade,s.shift,s.draw,s.settle,s.after]
const motionStart=s=>s.before+s.fade
export const duration=s=>spans(s).reduce((a,b)=>a+b,0)
// Allow the first pieces to break away as the computer arrives, but never
// let a long flight shorten the opening hold or start before the shift.
const overlap=s=>Math.min(.1*s.draw,.34*s.shift)
export function flightWindow(p,s){
 const wave=p.rank/(pieces.length-1)
 const end=s.shift+s.draw*(1-(1-wave)*s.stagger/100)
 const start=Math.max(s.shift-overlap(s),end-s.draw*(.38+.30*wave+.038*p.bank))
 return {start,end}
}
// On very long shifts the computer waits offstage for the rows to clear.
const entrance=s=>Math.max(.12*s.shift,s.shift-.56*s.draw)
export function tracks(s){
 const start=Math.min(...pieces.map(p=>flightWindow(p,s).start))
 const at=motionStart(s)
 return [['Fade',s.before,s.fade],['Shift',at,s.shift+.14*s.draw],
  ['Pull',at+start,s.shift+s.draw-start],
  ['Glide',at+entrance(s),s.shift+s.draw+s.settle-entrance(s)]]
}
const sat=x=>Math.min(1,Math.max(0,x))
const mix=(a,b,u)=>a+(b-a)*u
function smooth(v){
 const u=sat(v)
 return u*u*u*(10+u*(6*u-15))
}

// Integrate a smoothstep velocity ramp at each end. Between them the
// computer carries the same momentum through the entire stream of objects.
function glide(time,s){
 const start=entrance(s)
 const length=s.shift+s.draw+s.settle-start
 const t=time-start
 if(t<=0)return 0
 if(t>=length)return 1
 const rise=Math.min(s.shift*.68,length*.28)
 const fall=Math.min(s.settle+.17*s.draw,length*.48)
 const distance=length-(rise+fall)/2
 const ramp=u=>u*u*u*(1-.5*u)
 if(t<rise)return rise*ramp(t/rise)/distance
 if(t>length-fall)return 1-fall*ramp((length-t)/fall)/distance
 return (t-rise/2)/distance
}

export function frameAt(t,s){
 const time=t-motionStart(s)
 const sweep=smooth(time/(s.shift+.14*s.draw))
 const flow=(time-s.shift)/s.draw
 const mac={x:mix(2079.5,978.5,glide(time,s)),y:539.5}
 const objects=[]
 for(const piece of pieces){
  const {x,y,row,rank,bank,lift}=piece
  const wave=rank/(pieces.length-1)
  const {start,end}=flightWindow(piece,s)
  const u=sat((time-start)/(end-start))
  if(u>=1)continue
  const curl=s.arc/100
  const gather=smooth((flow+.23)/1.15)*sweep
  const wind=smooth((time/s.shift-.24-.14*wave)/1.08)
  // Translate every column equally. The leading prints clear the left
  // edge and keep following their flight paths outside the canvas.
  const ox=x-510*sweep
  const oy=540+(y-540)*(1-.087*sweep)+wind*curl*(lift*58+(row-1)*27)
  // A moving target keeps the silhouettes travelling behind the case.
  // The outer rows bank inward, still large enough to read at the edge.
  const pull=u*u
  const bend=Math.sin(Math.PI*pull)
  const offset=curl*bend*((row-1)*(90-46*wave)+lift*48)
  const startSize=1-.17*sweep-.074*gather
  const hiddenSize=Math.min(.4,132/Math.hypot(piece.w+6,piece.h+6))
  objects.push({piece,
   x:mix(ox,mac.x,pull)-curl*bank*39*bend-64*bend*(1-wave)*Math.abs(row-1),
   y:mix(oy,mac.y-20,pull)+offset,
   angle:s.turn*Math.PI/180*(.29*bank*wind+bend*(bank+.39*(1-row))+.68*bank*pull),
   scale:mix(startSize,hiddenSize,pull**1.3)*(1+.07*bend)
  })
 }
 return {mac,objects,labels:time>=0?1:smooth((t-s.before)/s.fade)}
}

// Back out the white matte once. In motion the white margins of the line
// drawings should never obscure a neighbouring object or the monitor.
function cutout(img,x,y,w,h,ink){
 const c=document.createElement('canvas')
 c.width=w;c.height=h
 const ctx=c.getContext('2d')
 ctx.drawImage(img,x,y,w,h,0,0,w,h)
 const pixels=ctx.getImageData(0,0,w,h),d=pixels.data
 for(let i=0;i<d.length;i+=4){
  const low=Math.min(d[i],d[i+1],d[i+2])
  const a=ink?255-low:Math.min(255,(255-low)*9)
  d[i+3]=a
  if(a>0&&a<255)for(let j=i;j<i+3;j++)d[j]=255-(255-d[j])*255/a
 }
 ctx.putImageData(pixels,0,0)
 return c
}
export async function artwork(){
 const [slide,computer]=await Promise.all(['rows','computer'].map(async name=>{
  const img=new Image()
  img.src=new URL('./subsumption/'+name+'.png',import.meta.url).href
  await img.decode()
  return img
 }))
 const tiles=new Map()
 for(const p of pieces){
  const {x,y,w,h}=p
  tiles.set(p,cutout(slide,x-w/2-3,y-h/2-3,w+6,h+6,p.row!==2))
 }
 return {slide,computer,tiles}
}
function sprite(ctx,img,obj,weight){
 ctx.save()
 ctx.globalAlpha=weight
 ctx.translate(obj.x,obj.y)
 ctx.rotate(obj.angle)
 ctx.scale(obj.scale,obj.scale)
 ctx.drawImage(img,-img.width/2,-img.height/2)
 ctx.restore()
}
export function renderer(assets,buffer=document.createElement('canvas')){
 const {slide,computer,tiles}=assets
 buffer.width=buffer.height=512
 const blur=buffer.getContext('2d')
 return function draw(ctx,t,s){
  if(t<=s.before){ctx.drawImage(slide,0,0);return}
  ctx.fillStyle='#fff'
  ctx.fillRect(0,0,1920,1080)
  const {mac,objects,labels}=frameAt(t,s)
  if(t<=motionStart(s)){
   // Preserve the exact artwork pixels throughout the title fade.
   ctx.drawImage(slide,0,0)
   ctx.globalAlpha=labels
   ctx.fillRect(60,100,122,880)
   ctx.globalAlpha=1
   return
  }
  // A centred exposure keeps the print at its actual position as blur
  // builds. A trailing shutter used to shift it back 1.5 px at engagement.
  const shutter=s.blur/1000
  const previous=shutter?new Map(frameAt(t-shutter,s).objects.map(o=>[o.piece,o])):null
  for(const obj of objects){
   const img=tiles.get(obj.piece)
   const prev=previous?.get(obj.piece)
   const distance=prev?Math.hypot(prev.x-obj.x,prev.y-obj.y):0
   const radius=Math.ceil(Math.hypot(img.width,img.height)*obj.scale/2+distance/2+3)
   if(obj.x+radius<0||obj.x-radius>=1920)continue
   if(distance<=1){
    sprite(ctx,img,obj,1)
    continue
   }
   const size=Math.min(512,2*radius)
   const x=Math.round(obj.x-size/2),y=Math.round(obj.y-size/2)
   blur.clearRect(0,0,size,size)
   blur.globalCompositeOperation='lighter'
   const n=distance>12?9:5
   const exposure=smooth((distance-1)/2)
   for(let j=0;j<n;j++){
    const q=exposure*((j+.5)/n-.5)
    sprite(blur,img,{x:mix(obj.x,prev.x,q)-x,y:mix(obj.y,prev.y,q)-y,
     angle:mix(obj.angle,prev.angle,q),scale:mix(obj.scale,prev.scale,q)},1/n)
   }
   ctx.drawImage(buffer,0,0,size,size,x,y,size,size)
  }
  // Draw the real transparent silhouette last, including its keyboard.
  ctx.drawImage(computer,mac.x-152.5,mac.y-144.5)
 }
}
