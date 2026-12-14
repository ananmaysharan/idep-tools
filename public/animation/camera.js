// The camera looks straight down at the slide throughout the move.
export const focal=1450
const smooth=t=>t*t*(3-2*t)

// 0–1 is the original zoom. 1–2 follows the stroke at the landing height.
export function pose(s,position){
 const t=Math.min(1,position)
 // Interpolate magnification in log space. Equal steps of eased time
 // change the apparent size by equal ratios, even close to the slide.
 const distance=s.scale**(-t)
 // Let the pan lead slightly, but keep moving through the entire push.
 // The two motions share one clock and come to rest together.
 const turn=t+.5*(1-1/s.scale)*t*(1-t)
 const inset=s.leftEdge+(19.2*s.left-s.leftEdge)*turn
 const x=s.leftEdge+(960-inset)*distance
 const y=s.centerY+(540-s.centerY)*distance
 const eye=[x,y,focal*distance]
 // Each edit adds a smooth displacement that vanishes at its neighbours.
 // Subdividing a segment leaves the existing path unchanged.
 for(const {at,from,to,offset} of s.path??[]){
  const t=at>1?position:Math.min(position,1)
  if(t<from||t>to)continue
  const weight=smooth(t===at?1:t<at?(t-from)/(at-from):(to-t)/(to-at))
  for(let axis=0;axis<3;axis++)eye[axis]+=weight*offset[axis]
 }
 eye[2]=Math.max(focal/20,eye[2])
 if(position>1){
  // Let the nib lead. Match its speed after it travels across the left third.
  const distance=(position-1)*s.length
  const lead=Math.max(0,960+1920*.16-s.left*19.2)/s.scale-(s.lineX-s.leftEdge)
  const lag=Math.max(1,Math.min(s.length*.42,lead))
  eye[0]+=distance-lag*(1-Math.exp(-distance/lag))
 }
 return {eye}
}

export function footprint({eye:[x,y,z]}){
 return [[-960,-540],[960,-540],[960,540],[-960,540]].map(([dx,dy])=>
  [x+dx*z/focal,y+dy*z/focal,0])
}

// For a parallel image plane, every point has the same depth.
export function project({eye:[x,y,z]},ratio,scale){
 const k=ratio*focal/z
 return `matrix(${k/scale},0,0,${k/scale},${960*ratio-x*k},${540*ratio-y*k})`
}

export function knots(path,includeDraw=false){
 return [...new Set([0,.5,1,...(includeDraw?[1.5,2]:[]),...path.map(edit=>edit.at).filter(t=>includeDraw||t<=1)])].sort((a,b)=>a-b)
}

// Inverting easing or using the scrubber can land just beside a knot.
// Reuse that knot instead of inserting an almost instantaneous detour.
export function snapTime(path,t){
 return knots(path,t>1).find(k=>Math.abs(k-t)<.015)??t
}

export function movePoint(s,at,target){
 const times=knots(s.path,at>1)
 const from=times.filter(t=>t<at).at(-1)??0
 const to=times.find(t=>t>at)??1
 const current=pose(s,at).eye
 const offset=target.map((n,i)=>n-current[i])
 const last=s.path.at(-1)
 if(last?.at===at&&last.from===from&&last.to===to){
  last.offset=last.offset.map((n,i)=>n+offset[i])
 }else s.path.push({at,from,to,offset})
}
