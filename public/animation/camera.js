// The camera looks straight down at the slide throughout the move.
export const focal=1450
const smooth=t=>t*t*(3-2*t)
const clamp=t=>Math.max(0,Math.min(1,t))

// One hand-held push in, shaped after a phone moved down over a desk. Each
// curve is the running integral of a velocity bump x^p (1-x)^q on [a,b], so
// speed rises and falls without corners.
function bump(a,b,p,q){
 const n=1024,table=new Float64Array(n+1)
 let sum=0
 for(let i=1;i<=n;i++){
  const x=((i-.5)/n-a)/(b-a)
  if(x>0&&x<1)sum+=x**p*(1-x)**q
  table[i]=sum
 }
 for(let i=0;i<=n;i++)table[i]/=sum
 return u=>{
  const f=clamp(u)*n,i=Math.floor(f)
  return i>=n?1:table[i]+(table[i+1]-table[i])*(f-i)
 }
}
// The zoom sets off gently, is quickest about a third of the way in, and
// takes longer to settle than to start.
const push=bump(0,1,1.25,2.4)
// The hand aims first. The word glides once to its framing ahead of the zoom.
export const glide=bump(0,.55,1.5,1.8)

// Magnification over the move, interpolated in log space so equal steps
// read as equal ratios even close to the slide.
export const zoomAt=(s,u)=>s.scale**push(u)

// −1 to 1 is the move, linear in time. 1 to 2 follows the ink.
function base(s,position){
 const u=clamp((position+1)/2)
 const m=zoomAt(s,u)
 const q=glide(u)
 // Where the word sits on screen. It starts where the slide puts it.
 const sx=s.leftEdge+(19.2*s.left-s.leftEdge)*q
 const sy=s.centerY+(540-s.centerY)*q
 return [s.leftEdge-(sx-960)/m,s.centerY-(sy-540)/m,focal/m]
}

export function pose(s,position){
 const eye=base(s,position)
 const plain=eye[2]
 // Each edit adds a smooth displacement that vanishes at its neighbours.
 // Subdividing a segment leaves the existing path unchanged.
 for(const {at,from,to,offset} of s.path??[]){
  const t=at>1?position:Math.min(position,1)
  if(t<from||t>to)continue
  const weight=smooth(t===at?1:t<at?(t-from)/(at-from):(to-t)/(to-at))
  for(let axis=0;axis<3;axis++)eye[axis]+=weight*offset[axis]
 }
 eye[2]=Math.max(focal/20,eye[2])
 // While drawing, the camera follows the pen around the circle. Its spring
 // keeps running through the zoom out, which then blends away from it.
 let fx=0,fy=0,plainZ=plain
 if(position>1&&s.follow){
  const span=s.drawSpan??s.drawTime
  const t=position<=2?(position-1)*span:span+Math.min(1,position-2)*s.pullOut
  ;[fx,fy]=s.follow(t)
 }
 eye[0]+=fx
 eye[1]+=fy
 if(position>2&&s.wide){
  // Pull back to the whole diagram: a gentle start and a long settle, with
  // the view drifting to the diagram's centre ahead of the zoom.
  const q=Math.min(1,position-2),p=push(q),g=glide(q)
  plainZ=focal/(s.scale**(1-p)*s.wide.zoom**p)
  eye[0]+=(s.wide.x-eye[0])*g
  eye[1]+=(s.wide.y-eye[1])*g
  eye[2]+=plainZ-plain
 }
 // The editor keeps the actual knot coordinates. When a knot's height
 // changes, scale the view around the word instead of letting the word
 // slide sideways, so the edit reads as nearer or farther.
 const ratio=eye[2]/plainZ
 const anchorX=s.leftEdge+fx,anchorY=s.centerY+fy
 const frame=[
  anchorX+(eye[0]-anchorX)*ratio,
  anchorY+(eye[1]-anchorY)*ratio,
  eye[2]
 ]
 return {eye,frame}
}

// A slow, unrepeated drift like a hand holding a phone. It fades in as the
// camera closes in, so the opening still reads as a flat slide and the
// sheet's edge never shows. Offsets are in screen pixels at 1920 wide, with
// a small breathing in magnification.
const waves=[[.31,1.7,.55],[.73,4.1,.3],[1.57,2.3,.15]]
export function handheld(s,time,view){
 const [x,y,z]=view.frame
 const amount=(s.handheld??0)/100*smooth(clamp((focal/z-1)/.05))
 if(!amount)return view
 const at=(k,shift)=>waves.reduce((sum,[f,phase,a])=>sum+a*Math.sin(2*Math.PI*f*(time+shift)*k+phase),0)
 const dx=4*amount*at(1,0),dy=4*amount*at(1.13,3.7)
 const zoom=Math.exp(.005*amount*at(.87,9.1))
 return {eye:view.eye,frame:[x-dx*z/focal,y-dy*z/focal,z/zoom]}
}

export function footprint({frame:[x,y,z]}){
 return [[-960,-540],[960,-540],[960,540],[-960,540]].map(([dx,dy])=>
  [x+dx*z/focal,y+dy*z/focal,0])
}

// For a parallel image plane, every point has the same depth.
export function project({frame:[x,y,z]},ratio,scale){
 const k=ratio*focal/z
 return `matrix(${k/scale},0,0,${k/scale},${960*ratio-x*k},${540*ratio-y*k})`
}

export function knots(path,includeDraw=false){
 return [...new Set([-1,-.5,0,.5,1,...(includeDraw?[1.5,2,2.5,3]:[]),...path.map(edit=>edit.at).filter(t=>includeDraw||t<=1)])].sort((a,b)=>a-b)
}

// Using the scrubber can land just beside a knot. Reuse that knot instead
// of inserting an almost instantaneous detour.
export function snapTime(path,t){
 return knots(path,t>1).find(k=>Math.abs(k-t)<.015)??t
}

export function movePoint(s,at,target){
 const times=knots(s.path,at>1)
 const from=times.filter(t=>t<at).at(-1)??at
 const to=times.find(t=>t>at)??at
 const current=pose(s,at).eye
 const offset=target.map((n,i)=>n-current[i])
 const last=s.path.at(-1)
 if(last?.at===at&&last.from===from&&last.to===to){
  last.offset=last.offset.map((n,i)=>n+offset[i])
 }else s.path.push({at,from,to,offset})
}
