import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'

const saved=JSON.parse(await readFile(new URL('../public/animation/presets/neha.json',import.meta.url),'utf8'))
const normal=await import('../public/animation/sequence-settings.js?normal')
const data=new Map(Object.values(normal.keys).map(key=>[key,'unrelated work']))
globalThis.localStorage={getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value)}
assert.throws(()=>normal.seedPreset(saved,localStorage))
globalThis.location={search:'?mode=dots&preset=neha'}
const {keys,seedPreset,sequenceSettings}=await import('../public/animation/sequence-settings.js')
const {readLong}=await import('../public/animation/long-cone.js')
const {validShots}=await import('../public/animation/dots-render.js')

function read(){
 const {scene,outline,warning}=readLong()
 assert.equal(warning,'')
 const dots=JSON.parse(localStorage.getItem(keys.dots))
 assert(validShots(dots))
 return sequenceSettings(scene,outline,dots)
}
seedPreset(saved,localStorage)
assert.deepEqual(read(),saved)
localStorage.setItem(keys.lineZoom,JSON.stringify({...saved.lineZoom,zoom:3}))
seedPreset(saved,localStorage)
assert.equal(read().lineZoom.zoom,3)
seedPreset(saved,localStorage,true)
assert.deepEqual(read(),saved)
for(const key of Object.values(normal.keys))assert.equal(localStorage.getItem(key),'unrelated work')
