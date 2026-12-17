// The camera leans over the page until Zoom's circle looks like the first
// loop of the Lines tab: a tall, narrow oval leaning to the right, small and
// low on the left of the frame.
import {overshoot} from './circle.js'
const clamp=v=>Math.max(0,Math.min(1,v))

// The first closed loop of a line, from where it first crosses itself to
// where it crosses back: its centre, the angle of its long axis (degrees,
// up and to the right positive), its length and its width over length.
export function firstLoop(points){
 const crosses=(a,b,c,d)=>{
  const s=(p,q,r)=>(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0])
  return s(a,b,c)*s(a,b,d)<0&&s(c,d,a)*s(c,d,b)<0
 }
 let loop=points,start=0,end=points.length-1
 search:for(let j=2;j<points.length-1;j++)for(let i=0;i<j-5;i++){
  if(crosses(points[i],points[i+1],points[j],points[j+1])){loop=points.slice(i,j+2);start=i;end=j+1;break search}
 }
 const n=loop.length
 const mx=loop.reduce((s,p)=>s+p[0],0)/n,my=loop.reduce((s,p)=>s+p[1],0)/n
 let xx=0,yy=0,xy=0
 for(const [x,y] of loop){xx+=(x-mx)**2;yy+=(y-my)**2;xy+=(x-mx)*(y-my)}
 const a=.5*Math.atan2(2*xy,xx-yy),ux=Math.cos(a),uy=Math.sin(a)
 let u0=Infinity,u1=-Infinity,v0=Infinity,v1=-Infinity
 for(const [x,y] of loop){
  const u=(x-mx)*ux+(y-my)*uy,v=(y-my)*ux-(x-mx)*uy
  u0=Math.min(u0,u);u1=Math.max(u1,u);v0=Math.min(v0,v);v1=Math.max(v1,v)
 }
 // Screen y points down; report the lean as a person would read it.
 let angle=-a*180/Math.PI
 if(angle<=-90)angle+=180
 if(angle>90)angle-=180
 return {x:mx,y:my,angle,length:u1-u0,squash:(v1-v0)/(u1-u0),start,end}
}

// The Lines tab's first line as a track along its length, with the stretch
// before its first loop (the entry) and the loop itself measured out.
export function linesTarget(points){
 const loop=firstLoop(points)
 const lengths=[0]
 for(let i=1;i<points.length;i++)lengths.push(lengths[i-1]+Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]))
 const n=points.length-1
 function at(d){
  d=Math.max(0,Math.min(lengths[n],d))
  let lo=0,hi=n
  while(hi-lo>1){const mid=(lo+hi)>>1;if(lengths[mid]<=d)lo=mid;else hi=mid}
  const f=(d-lengths[lo])/((lengths[hi]-lengths[lo])||1)
  return [points[lo][0]+(points[hi][0]-points[lo][0])*f,points[lo][1]+(points[hi][1]-points[lo][1])*f]
 }
 return {...loop,entry:lengths[loop.start],loop:lengths[loop.end]-lengths[loop.start],at}
}

// Zoom's stroke, distance by distance, laid onto that line: its lead-in from
// the word onto the entry, one turn of its circle onto the loop, and the bit
// that runs past the start on along the line beyond the loop.
export function strokeOnLines(lead,ring,target,at=target.at){
 const turn=ring*360/(360+overshoot)
 return d=>at(d<lead&&lead>0?d/lead*target.entry:target.entry+(d-lead)/turn*target.loop)
}
// How far along that line the stroke reaches: the entry, the loop and the
// overshoot. Lines' first line opens already drawn this far.
export const handover=target=>target.entry+target.loop*(360+overshoot)/360

// A hand-held move: sets off gently, quickest a little before halfway,
// settles slowly. The running integral of x^1.4 (1-x)^2.
const table=(()=>{
 const n=512,t=new Float64Array(n+1)
 let sum=0
 for(let i=1;i<=n;i++){const x=(i-.5)/n;sum+=x**1.4*(1-x)**2;t[i]=sum}
 return t.map(v=>v/sum)
})()
export function ease(u){
 const f=clamp(u)*512,i=Math.floor(f)
 return i>=512?1:table[i]+(table[i+1]-table[i])*(f-i)
}

// Where the camera is at progress e (0 to 1), in 1920 × 1080 frame pixels.
// The circle starts centred at from=[x, y] with radius r, flat on screen.
// It ends centred on target, its long axis `length` long and leaning
// `angle` degrees, its width `squash` of its length, seen from `depth`.
export function tiltAt(e,{from,r,target,length,angle,squash,depth}){
 return {
  dx:(target[0]-from[0])*e,
  dy:(target[1]-from[1])*e,
  scale:(length/(2*r))**e,
  // Lean about the loop's long axis, so the circle narrows across it.
  axis:-angle,
  tilt:Math.acos(Math.max(.02,Math.min(1,squash)))*180/Math.PI*e,
  depth,e
 }
}
// The same as a CSS transform, about the circle's starting centre.
export function tiltCSS(t,ratio){
 return `translate(${t.dx*ratio}px,${t.dy*ratio}px) perspective(${t.depth*ratio}px) rotate(${t.axis}deg) rotateX(${t.tilt}deg) rotate(${-t.axis}deg) scale(${t.scale})`
}
// Where a frame point lands under that transform, in frame pixels.
export function tiltPoint(t,origin){
 const m=new DOMMatrix().translate(...origin).multiply(new DOMMatrix(tiltCSS(t,1))).translate(-origin[0],-origin[1])
 return (x,y)=>{
  const p=m.transformPoint(new DOMPoint(x,y,0,1))
  return [p.x/p.w,p.y/p.w]
 }
}

// Pick up the pen during the last part of the turn. Ramp its speed to
// real time so the same clock can continue straight through the diagram fade.
export function lineTime(time,o){
 const ramp=Math.min(.2,o.turn*.08)
 const t=Math.max(0,time-(o.tiltHold+o.fadeText+o.turn-ramp))
 return t<ramp?t*t/(2*ramp):t-ramp/2
}
