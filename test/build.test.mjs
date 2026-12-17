import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {compressVideo,UserError} from '../tools/sizely/engine.js'

for (const path of ['/','/sizely/']) test('Local assets resolve at '+path,()=>{
  const page=readFileSync('dist'+path+'index.html','utf8')
  for(const [,url] of page.matchAll(/(?:src|href)="([^"]+)"/g)){
    if(url.startsWith('#')||url.startsWith('https:')) continue
    const file='dist'+new URL(url,'https://localhost'+path).pathname
    assert.ok(existsSync(file),file)
  }
})
test('Browser codecs and fonts are served locally',()=>{
  for(const name of ['mediabunny.min.mjs','aac.mjs','dmsans.woff2'])
    assert.ok(readFileSync('dist/sizely/'+name).length>30000)
  const aac=readFileSync('dist/sizely/aac.mjs','utf8')
  assert.ok(aac.includes('./mediabunny.min.mjs'))
  assert.ok(!aac.includes('from"mediabunny"'))
})
test('A target that cannot fit a full video gives a useful error',async()=>{
  globalThis.VideoEncoder=class {}
  try{
    await assert.rejects(compressVideo({video:{canDecode:async()=>true},duration:60},1000,'auto',false,new AbortController().signal,()=>{}),e=>e instanceof UserError && e.message.includes('too small'))
  }finally{delete globalThis.VideoEncoder}
})
