// The pen keeps going round the finished circle, many times over the same
// ring, like scribbling a shape again and again. Each lap strays a little
// in or out of the drawn ring, with a shifted centre and a faint oval, and
// may brush the words beside it.
const clamp=v=>Math.max(0,Math.min(1,v))
const smooth=v=>{const t=clamp(v);return t*t*(3-2*t)}
function noise(x,seed){
 const hash=n=>{
  const a=Math.sin(n*127.1+seed*311.7)*43758.5453
  return 2*(a-Math.floor(a))-1
 }
 const n=Math.floor(x),t=x-n
 return hash(n)+(hash(n+1)-hash(n))*t*t*(3-2*t)
}
export const perLap=1440

// path is the circle from circlePath. spread is how far laps stray, as a
// share of the radius. The scribble starts where the circle ends and keeps
// turning the same way.
export function scribblePath(path,{laps=5,spread=16}){
 const [cx,cy]=path.center,R=path.R
 // The drawn ring's radius at each angle, from the circle part of the path
 // (a lead-in from the word comes first and is left out).
 const ring=path.points.slice(-3001)
 const bins=720,sum=new Float64Array(bins),count=new Float64Array(bins)
 for(const [x,y] of ring){
  const a=(Math.atan2(y-cy,x-cx)+2*Math.PI)%(2*Math.PI)
  const k=Math.floor(a/(2*Math.PI)*bins)%bins
  sum[k]+=Math.hypot(x-cx,y-cy)
  count[k]++
 }
 const table=Array.from({length:bins},(_,k)=>count[k]?sum[k]/count[k]:NaN)
 for(let k=0;k<bins;k++)if(Number.isNaN(table[k])){
  let j=1
  while(Number.isNaN(table[(k+j)%bins])&&j<bins)j++
  table[k]=table[(k+j)%bins]||R
 }
 const ringAt=a=>{
  const f=((a%(2*Math.PI)+2*Math.PI)%(2*Math.PI))/(2*Math.PI)*bins
  const i=Math.floor(f)%bins,g=f-Math.floor(f)
  return table[i]+(table[(i+1)%bins]-table[i])*g
 }
 const end=path.at(path.length)
 const a0=Math.atan2(end.y-cy,end.x-cx)
 const turn=Math.sign((end.x-cx)*end.ty-(end.y-cy)*end.tx)||1
 const amount=spread/100
 const n=Math.max(2,Math.round(laps*perLap))
 const points=[]
 for(let i=0;i<=n;i++){
  const theta=i/perLap*2*Math.PI,u=i/perLap
  const a=a0+turn*theta
  // Leave the end of the circle on it, then let the hand wander.
  const wander=amount*smooth(theta/(1.3*Math.PI))
  // In or out of the drawn ring by about the same amount, drifting lap to
  // lap, with a faint oval and a wandering centre.
  const radial=.6*noise(u*.85+.3,1)+.12*noise(u*3.1,2)-.08
  const oval=.3*noise(u*.6,3)*Math.cos(2*(a-2.4*noise(u*.4,4)))
  const ox=R*wander*.35*noise(u*.7,5),oy=R*wander*.35*noise(u*.7+9,6)
  const r=ringAt(a)*(1+wander*(radial+oval))
  const x=cx+ox+r*Math.cos(a),y=cy+oy+r*Math.sin(a)
  points.push([x,y])
 }
 return points
}

// Laps per second rise from the start speed to the top speed over the first
// share of the laps, smoothly, then hold. Returns the pen's distance along
// the scribble at any time, and how long it takes.
export function scribbleTiming(points,{laps=5,startSpeed=.35,topSpeed=2.5,speedUp=70}){
 const n=points.length-1
 const lengths=new Float64Array(n+1),times=new Float64Array(n+1)
 const ramp=clamp(speedUp/100)
 const speed=f=>startSpeed+(topSpeed-startSpeed)*(ramp?smooth(f/ramp):1)
 for(let i=1;i<=n;i++){
  lengths[i]=lengths[i-1]+Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1])
  const f=(i-.5)/n
  times[i]=times[i-1]+1/perLap/Math.max(.01,speed(f))
 }
 const duration=times[n]
 function pen(t){
  if(t<=0)return 0
  if(t>=duration)return lengths[n]
  let lo=0,hi=n
  while(hi-lo>1){const mid=(lo+hi)>>1;if(times[mid]<=t)lo=mid;else hi=mid}
  const g=(t-times[lo])/(times[lo+1]-times[lo])
  return lengths[lo]+(lengths[lo+1]-lengths[lo])*g
 }
 return {duration,pen,length:lengths[n],laps}
}
