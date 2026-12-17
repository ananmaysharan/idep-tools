import assert from 'node:assert/strict'
import {retime} from '../public/animation/playback.js'
import {latestJob} from '../public/animation/ink-jobs.js'

const old=[1,1.8,1,16,2.4,1.5]
const next=[1,1.8,1,26,2.4,1.5]
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' vs '+b)
near(retime(0,old,next),0)
near(retime(1.7,old,next),1.7)
near(retime(11.8,old,next),16.8)
near(retime(21,old,next),31)
near(retime(23.7,old,next),33.7)
near(retime(3,[0,6,0],[2,4,1]),4)
near(retime(4,[1,6,2],[1,0,2]),1)
near(retime(2,[1,1,0],[1,1,2]),4)

// Hold the first render open while the next 99 slider values arrive.
// Finish the in-flight image and the final value, with no stale backlog.
let busy=false,release
const stage={setAttribute(){busy=true},removeAttribute(){busy=false}}
const started=[],shown=[]
const jobs=latestJob(async value=>{
 started.push(value)
 if(value===1)await new Promise(resolve=>{release=resolve})
 return value*2
},(result,value)=>shown.push([result,value]),stage)
for(let i=1;i<=100;i++)jobs.request(i)
assert.equal(busy,true)
assert.deepEqual(started,[1])
release()
await jobs.ready()
assert.deepEqual(started,[1,100])
assert.deepEqual(shown,[[2,1],[200,100]])
assert.equal(busy,false)
jobs.request(101)
await jobs.ready()
assert.deepEqual(shown.at(-1),[202,101])
