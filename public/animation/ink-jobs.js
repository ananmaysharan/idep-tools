// One batch in flight, one replaceable request. Show completed batches during
// long drags without making the user wait for every intermediate slider value.
export function latestJob(build,apply,element){
 let pending,busy=false,done=Promise.resolve()
 async function drain(){
  try{
   while(pending){
    const request=pending
    pending=null
    const result=await build(request)
    apply(result,request)
   }
  }finally{
   busy=false
   element.removeAttribute('aria-busy')
  }
 }
 return {
  request(value){
   pending=value
   if(busy)return
   busy=true
   element.setAttribute('aria-busy','true')
   done=drain()
  },
  ready:()=>done
 }
}

// Reuse a small pool per open editor. A worker owns one job at a time.
export const lanes=Math.max(1,Math.min(4,(globalThis.navigator?.hardwareConcurrency||4)-1))
const workers=[]
let fallback=false
export async function runInk(job,lane=0){
 if(!fallback){
  try{
   const worker=workers[lane]??=new Worker(new URL('./ink-worker.js?v=3',import.meta.url),{type:'module'})
   return await new Promise((resolve,reject)=>{
    worker.onmessage=e=>resolve(e.data)
    worker.onerror=reject
    worker.onmessageerror=reject
    worker.postMessage(job)
   })
  }catch(error){
   console.warn('Ink worker unavailable, rendering locally',error)
   fallback=true
  }
 }
 const {prepare}=await import('./ink-worker.js?v=3')
 return prepare(job)
}
