import {baseline} from './marker.js'
import {pose,footprint,knots,snapTime} from './camera.js'

const clamp=(v,min,max)=>Math.max(min,Math.min(max,v))
const home=()=>({az:.52,el:.45,zoom:1,x:0,y:0})
const orange='#ed5400'

// Orthographic editor camera. Its orbit never changes the shot camera.
export function studio(root,{seek,change,checkpoint,repaint}){
 const canvas=root.querySelector('canvas')
 const ctx=canvas.getContext('2d')
 const fields=[...root.querySelectorAll('input')]
 const reset=root.querySelector('#home')
 let orbit=home(),drag,frame
 const locate=e=>{
  const r=canvas.getBoundingClientRect()
  return [e.clientX-r.left,e.clientY-r.top]
 }
 function draw(s,t,view){
  const w=canvas.clientWidth,h=canvas.clientHeight
  if(!w||!h)return
  const dpr=Math.min(devicePixelRatio,3)
  if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
   canvas.width=Math.round(w*dpr)
   canvas.height=Math.round(h*dpr)
  }
  ctx.setTransform(dpr,0,0,dpr,0,0)
  const k=w*.00028*orbit.zoom
  const ca=Math.cos(orbit.az),sa=Math.sin(orbit.az),se=Math.sin(orbit.el),ce=Math.cos(orbit.el)
  function screen([x,y,z]){
   x-=960;y-=540;z-=495
   return [w*.445+orbit.x+k*(ca*x-sa*y),h*.53+orbit.y+k*(se*(sa*x+ca*y)-ce*z)]
  }
  function path(points,color,width=1,fill){
   ctx.beginPath()
   for(const point of points)ctx.lineTo(...screen(point))
   if(fill){ctx.closePath();ctx.fillStyle=fill;ctx.fill()}
   ctx.strokeStyle=color
   ctx.lineWidth=width
   ctx.stroke()
  }
  ctx.fillStyle='#f7f7f5'
  ctx.fillRect(0,0,w,h)
  path([[0,0,0],[1920,0,0],[1920,1080,0],[0,1080,0]],'#aaa',1,'white')
  for(let i=1;i<16;i++)path([[120*i,0,0],[120*i,1080,0]],'#ecece9')
  for(let i=1;i<9;i++)path([[0,120*i,0],[1920,120*i,0]],'#ecece9')
  ctx.save()
  ctx.transform(k*ca,k*se*sa,-k*sa,k*se*ca,...screen([0,0,0]))
  ctx.font='500 '+s.size+'px Areal, Arial'
  ctx.fillStyle='#111'
  ctx.fillText(s.word,s.leftEdge,s.centerY+s.size*.34)
  if(t>1&&s.marker){
   ctx.beginPath()
   for(let x=0;x<=(t-1)*s.length;x+=2)ctx.lineTo(s.lineX+x,s.centerY+baseline(x,s.length))
   ctx.strokeStyle='#222';ctx.lineWidth=s.thickness;ctx.stroke()
  }
  ctx.restore()
  const corners=footprint(view)
  path(corners,orange,1,'#ff6b0b0f')
  for(const point of corners)path([view.eye,point],'#ec530066')
  const times=knots(s.path,s.marker)
  const curve=Array.from({length:s.marker?401:201},(_,i)=>pose(s,i/200).eye)
  path(curve,'#242420',2)
  const nodes=times.map(at=>({at,xy:screen(pose(s,at).eye)}))
  const active=screen(view.eye)
  const direction=drag?.mode==='height'?drag.direction:(active[1]<55?1:-1)
  const tip=[active[0],active[1]+direction*Math.min(46,h*.15)]
  function dot([x,y],r,fill,stroke){
   ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2)
   ctx.fillStyle=fill;ctx.fill()
   ctx.strokeStyle=stroke;ctx.lineWidth=2;ctx.stroke()
  }
  for(const node of nodes)dot(node.xy,5,'white','#242420')
  const [tx,ty]=tip
  ctx.beginPath()
  ctx.moveTo(...active);ctx.lineTo(tx,ty)
  ctx.lineTo(tx-5,ty-7*direction);ctx.moveTo(tx,ty);ctx.lineTo(tx+5,ty-7*direction)
  ctx.strokeStyle=orange;ctx.lineWidth=2;ctx.stroke()
  dot(active,7,orange,'white')
  fields.forEach((field,i)=>{
   if(document.activeElement!==field)field.value=Math.round(view.eye[i])
  })
  frame={k,ca,sa,se,ce,w,h,nodes,curve:curve.map(screen),active,tip,direction,t,view,s}
 }
 function hit(x,y){
  const {active,tip,nodes,curve,t}=frame
  const d=([a,b])=>Math.hypot(x-a,y-b)
  if(Math.abs(x-tip[0])<11&&y>=Math.min(active[1],tip[1])-8&&y<=Math.max(active[1],tip[1])+8&&Math.abs(y-active[1])>10)return {mode:'height',at:t}
  const nearest=nodes.reduce((a,b)=>d(a.xy)<d(b.xy)?a:b)
  if(d(nearest.xy)<11)return {mode:'point',at:nearest.at}
  if(d(active)<11)return {mode:'point',at:t}
  const index=curve.reduce((best,p,i)=>d(p)<d(curve[best])?i:best,0)
  if(d(curve[index])<9)return {mode:'point',at:index/200}
  return {mode:'orbit'}
 }
 canvas.oncontextmenu=e=>e.preventDefault()
 canvas.onpointerdown=e=>{
  if(drag||!frame)return
  e.preventDefault()
  document.activeElement?.blur()
  const [x,y]=locate(e)
  const pick=e.button!==0||e.shiftKey?{mode:'pan'}:hit(x,y)
  drag={...pick,x,y,direction:frame.direction,initial:{...orbit},id:e.pointerId}
  if(pick.at!==undefined){
   drag.at=snapTime(frame.s.path,pick.at)
   drag.eye=pose(frame.s,drag.at).eye
   seek(drag.at)
  }
  canvas.setPointerCapture(e.pointerId)
  canvas.style.cursor=pick.mode==='height'?'ns-resize':'grabbing'
 }
 canvas.onpointermove=e=>{
  if(!frame)return
  const [x,y]=locate(e)
  if(!drag){
   const {mode}=hit(x,y)
   canvas.style.cursor=e.shiftKey?'move':mode==='height'?'ns-resize':mode==='point'?'move':'grab'
   return
  }
  if(e.pointerId!==drag.id)return
  const dx=x-drag.x,dy=y-drag.y
  const {k,ca,sa,se,ce}=frame
  const {initial}=drag
  if(drag.mode==='orbit'){
   orbit.az=initial.az+dx*.009
   orbit.el=clamp(initial.el+dy*.008,.12,1.46)
  }else if(drag.mode==='pan'){
   orbit.x=initial.x+dx;orbit.y=initial.y+dy
  }else{
   if(!drag.moved){
    if(Math.hypot(dx,dy)<2)return
    checkpoint()
    drag.moved=true
   }
   const target=drag.eye.slice()
   if(drag.mode==='height')target[2]=clamp(target[2]-dy/(k*ce),73,5000)
   else{
    // Invert the projection onto the horizontal plane at this knot's height.
    target[0]+=(ca*dx+sa*dy/se)/k
    target[1]+=(-sa*dx+ca*dy/se)/k
   }
   change(drag.at,target)
   return
  }
  repaint()
 }
 canvas.onlostpointercapture=()=>{drag=null;canvas.style.cursor='grab'}
 canvas.addEventListener('wheel',e=>{
  e.preventDefault()
  if(!frame||drag)return
  const [x,y]=locate(e)
  const zoom=clamp(orbit.zoom*Math.exp(-e.deltaY*(e.deltaMode ? .035 : .0016)),.25,6)
  orbit.x+=(x-frame.w*.445-orbit.x)*(1-zoom/orbit.zoom)
  orbit.y+=(y-frame.h*.53-orbit.y)*(1-zoom/orbit.zoom)
  orbit.zoom=zoom
  repaint()
 },{passive:false})
 reset.onclick=()=>{orbit=home();repaint()}
 fields.forEach((field,i)=>{
  field.onfocus=()=>{seek(snapTime(frame.s.path,frame.t));field.value=Math.round(frame.view.eye[i]);field.select()}
  field.onkeydown=e=>{
   if(e.key==='Escape')field.value=Math.round(frame.view.eye[i])
   if(e.key==='Enter'||e.key==='Escape')field.blur()
  }
  field.onchange=()=>{
   if(!field.value||!field.validity.valid)return
   const target=frame.view.eye.slice()
   target[i]=+field.value
   checkpoint()
   change(snapTime(frame.s.path,frame.t),target)
  }
  field.onblur=()=>{field.value=Math.round(frame.view.eye[i])}
 })
 return draw
}
