import assert from 'node:assert/strict'
import {pose,footprint,focal,movePoint,knots,snapTime,zoomAt,handheld} from '../public/animation/camera.js'
import {nibRadius,strokeDefaults} from '../public/animation/marker.js'
import {dragInPlane} from '../public/animation/studio.js'

const shot={leftEdge:175,centerY:539.76,scale:3,left:14,lineX:330,path:[]}
// Where the word's left edge and centre land on a 1920 wide screen.
function anchor(s,t){
 const [[x,y],[right]]=footprint(pose(s,t))
 const k=1920/(right-x)
 return [(s.leftEdge-x)*k,(s.centerY-y)*k]
}
const close=(a,b,e=1e-7)=>assert.ok(Math.abs(a-b)<e,a+' vs '+b)

// The move opens on the slide exactly filling the frame.
const opening=pose(shot,-1)
assert.deepEqual(opening.eye,[960,540,focal])
assert.deepEqual(footprint(opening),[[0,0,0],[1920,0,0],[1920,1080,0],[0,1080,0]])

// One push in: the zoom never backs off, its speed rises and falls once,
// and it settles more slowly than it sets off.
const frames=Array.from({length:241},(_,i)=>zoomAt(shot,i/240))
const speed=frames.slice(1).map((m,i)=>Math.log(m/frames[i]))
assert.ok(speed.every(v=>v>=0))
const rising=speed.slice(1).map((v,i)=>v>speed[i])
assert.equal(rising.slice(1).filter((r,i)=>r!==rising[i]).length,1,'one peak')
close(frames.at(-1),3,1e-9)
const peak=speed.indexOf(Math.max(...speed))
assert.ok(peak<240-peak)
// The view never strays off the sheet, so its edge never shows.
for(const scale of [3,5,10]){
 for(let i=0;i<=480;i++){
  const [[x,y],[r],[,b]]=footprint(pose({...shot,scale},-1+i/240))
  assert.ok(Math.min(x,y,1920-r,1080-b)>-1e-6,'edge at '+scale+' '+i)
 }
}

// The word glides once to its framing, never doubling back.
let last=anchor(shot,-1)[0]
for(let i=1;i<=240;i++){
 const [x,y]=anchor(shot,-1+i/120)
 assert.ok(x>=last-1e-9,'word reversed at '+i)
 close(y,540,1)
 last=x
}
close(anchor(shot,1)[0],19.2*shot.left)
close(focal/pose(shot,1).eye[2],shot.scale)

// Edits are local: a knot moves exactly, its neighbours stay put.
const edited={...shot,path:[]}
const mid=pose(edited,0).eye
movePoint(edited,0,[800,500,1200])
assert.deepEqual(pose(edited,0).eye,[800,500,1200])
assert.deepEqual(pose(edited,-.5),pose(shot,-.5))
assert.deepEqual(pose(edited,.5),pose(shot,.5))
assert.deepEqual(pose(edited,-.25).eye,pose(shot,-.25).eye.map((v,i)=>v+([800,500,1200][i]-mid[i])/2))
assert.equal(snapTime(edited.path,.00000000000017),0)
movePoint(edited,.25,[900,505,1250])
assert.deepEqual(knots(edited.path),[-1,-.5,0,.25,.5,1])
assert.deepEqual(pose(edited,.25).eye,[900,505,1250])
for(const at of [-1,-.5,0,.5,1,1.5,2]){
 const track={...shot,path:[]}
 const [x,y,z]=pose(track,at).eye
 movePoint(track,at,[x+50,y,z-20])
 assert.deepEqual(pose(track,at).eye,[x+50,y,z-20])
}

// Raising a knot reads as nearer or farther, not as a sideways slide.
const raised={...shot,path:[]}
const [mx,my,mz]=pose(raised,0).eye
movePoint(raised,0,[mx,my,mz+25])
last=anchor(raised,-1)[0]
for(let i=1;i<=240;i++){
 const t=-1+i/120
 const projected=anchor(raised,t)
 close(projected[0],anchor(shot,t)[0])
 close(projected[1],anchor(shot,t)[1])
 assert.ok(projected[0]>=last-1e-9)
 last=projected[0]
}
// Horizontal edits stay visible, and later height edits keep them.
movePoint(raised,0,[mx+30,my,mz+25])
const panned=anchor(raised,0)
assert.ok(panned[0]<anchor(shot,0)[0])
movePoint(raised,0,[mx+30,my,mz-40])
close(anchor(raised,0)[0],panned[0])

// Handheld drift is off on the opening slide, small, and smooth.
const timed={...shot,handheld:100}
const still=pose(timed,-1)
assert.deepEqual(handheld(timed,.5,still),still)
let offset=0,jump=0,before
for(let i=0;i<=600;i++){
 const time=2+i/60
 const view=pose(timed,1)
 const [x]=handheld(timed,time,view).frame
 const screen=(view.frame[0]-x)*focal/view.frame[2]
 offset=Math.max(offset,Math.abs(screen))
 if(before!==undefined)jump=Math.max(jump,Math.abs(screen-before))
 before=screen
}
assert.ok(offset>1&&offset<5,'drift '+offset)
assert.ok(jump<.5,'frame to frame '+jump)
assert.deepEqual(handheld({...timed,handheld:0},3,pose(timed,0)),pose(timed,0))

// The nib swells and thins smoothly, and pools a little where the pen rests.
for(let x=1;x<1000;x++){
 const radius=nibRadius(x,1000,7)
 assert.ok(radius>0&&radius<4.5)
 assert.ok(Math.abs(radius-nibRadius(x-1,1000,7))<.08)
 if(x>30)assert.equal(nibRadius(x,1000,7,{pressure:0,taper:0}),3.5)
}
// In Zoom's circle the touchdown dot holds a little more ink than the line
// leaving it. Other tabs, which pass no slow points, keep the plain nib.
assert.ok(nibRadius(0,1000,7,{pressure:0,taper:0},[])>3.5*1.1)
assert.equal(nibRadius(0,1000,7,{pressure:0,taper:0}),3.5)
assert.ok(nibRadius(400,1000,7,strokeDefaults,[400])>nibRadius(400,1000,7)*1.1)
assert.ok(nibRadius(1000,1000,7)<1)
assert.ok(nibRadius(1000,1000,7,{...strokeDefaults,taper:0})>2.5)

// A point drag stays in its X/height plane, regardless of editor orbit.
const origin=[600,515,890]
for(const az of [0,.7,2.7,Math.PI/2]){
 for(const el of [.23,.8,1.46]){
  const k=.2,ca=Math.cos(az),sa=Math.sin(az),ce=Math.cos(el),se=Math.sin(el)
  const frame={k,ca,sa,ce,se}
  const [x,y,z]=dragInPlane(origin,30,-16,frame)
  assert.equal(y,origin[1])
  assert.ok(Math.abs(x-origin[0])<=600&&Number.isFinite(z))
  if(Math.abs(ca)>.25&&ce>.25){
   assert.ok(Math.abs(k*ca*(x-origin[0])-30)<1e-8)
   assert.ok(Math.abs(k*(se*sa*(x-origin[0])-ce*(z-origin[2]))+16)<1e-8)
  }
  const height=dragInPlane(origin,30,20,frame,true)
  assert.deepEqual(height.slice(0,2),origin.slice(0,2))
  assert.ok(height[2]<origin[2])
 }
}
