import { cpSync, rmSync, readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const read = path => readFileSync(path, 'utf8')
const copy = (src,dest) => cpSync(src,dest,{recursive:true})
const out = 'dist/sizely'
rmSync('dist', {recursive:true,force:true})
for(const entry of readdirSync('tools',{withFileTypes:true})) {
  if(!entry.isDirectory()) continue
  if(!/^[a-z0-9-]+$/.test(entry.name) || !existsSync(join('tools',entry.name,'index.html'))) {
    throw Error('Each tool needs a lowercase slug and index.html')
  }
  copy(join('tools',entry.name),join('dist',entry.name))
}

// Pin and serve codecs and fonts from our own origin.
const font='node_modules/@fontsource-variable/dm-sans'
const encoder='node_modules/@mediabunny/aac-encoder'
const media='node_modules/mediabunny'
copy(font+'/files/dm-sans-latin-wght-normal.woff2',out+'/dmsans.woff2')
copy(font+'/LICENSE',out+'/dmsans-license.txt')
copy(media+'/dist/bundles/mediabunny.min.mjs',out+'/mediabunny.min.mjs')
copy(media+'/LICENSE',out+'/mediabunny-license.txt')
copy(encoder+'/licenses',out+'/licenses')
copy(encoder+'/README.md',out+'/licenses/aac-build.txt')
const aac=read(encoder+'/dist/bundles/mediabunny-aac-encoder.min.mjs')
writeFileSync(out+'/aac.mjs',aac.replaceAll('from"mediabunny"','from"./mediabunny.min.mjs"'))

// Keep the first tool immediately usable at the root as well as its stable URL.
writeFileSync('dist/index.html',read(out+'/index.html').replaceAll('="./','="/sizely/'))
