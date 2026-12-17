import {inspect,compressImage,compressVideo,UserError} from './engine.js'
const $=id=>document.getElementById(id)
const {file,drop,settings,amount,unit,format,fields,mute}=Object.fromEntries(
 ['file','drop','settings','amount','unit','format','fields','mute'].map(id=>[id,$(id)]))
let current, resultURL, job, generation=0
const multipliers={KB:1e3,MB:1e6,GB:1e9}
const target=()=>Math.floor(amount.valueAsNumber*multipliers[unit.value]+1e-7)
const bytes=n=>{
  const u=n>=1e9?'GB':n>=1e6?'MB':n>=1e3?'KB':'B'
  return Number((n/(multipliers[u]||1)).toFixed(2))+' '+u
}
function message(id,text=''){
  $(id).hidden=!text
  $(id).textContent=text
}
function theme(dark) {
  document.documentElement.classList.toggle('dark',dark)
  $('theme').querySelector('use').setAttribute('href',dark?'#sun':'#moon')
  $('theme').ariaLabel=$('theme').title='Switch to '+(dark?'light':'dark')+' mode'
}
try {theme(localStorage.getItem('sizely-theme')==='dark')} catch {}
$('theme').onclick=()=>{
  const dark=!document.documentElement.classList.contains('dark')
  theme(dark)
  try{localStorage.setItem('sizely-theme',dark?'dark':'light')}catch{}
}
const guide=document.querySelector('dialog')
$('guide').onclick=()=>guide.showModal()
$('dismiss').onclick=()=>guide.close()
guide.onclick=e=>{const r=guide.getBoundingClientRect();if(e.target===guide && (e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))guide.close()}
function setFormats(kind) {
  const options=[new Option('Auto (recommended)','auto')]
  const add=(name,items)=>{
    const group=document.createElement('optgroup')
    group.label=name
    for(const [label,value] of items)group.append(new Option(label,value))
    options.push(group)
  }
  if(kind!=='video')add('Image',[['JPG','jpg'],['PNG','png'],['WebP','webp']])
  if(kind!=='image')add('Video',[['MP4','mp4'],['WebM','webm']])
  const last=format.value
  format.replaceChildren(...options)
  if(Array.from(format.options).some(o=>o.value===last)) format.value=last
}
setFormats()
function display(url,name,size,info){
  const media=document.createElement(current.kind==='video'?'video':'img')
  if(current.kind==='video'){
    media.controls=true
    media.playsInline=true
    media.preload='metadata'
    media.setAttribute('aria-label',name)
    media.onerror=()=>{
      if(media.parentNode && media.error?.code===4) $('preview').textContent='Preview unavailable for this codec.'
    }
  }else media.alt=name
  media.src=url
  $('preview').replaceChildren(media)
  $('filename').textContent=name
  $('filename').title=name
  $('fileinfo').textContent=bytes(size)+' · '+info.width+' × '+info.height+(current.kind==='video'?' · '+Math.ceil(current.info.duration)+' s':'')
}
function original(){
  if(current?.info) display(current.url,current.file.name,current.file.size,current.info)
}
function forgetResult(){
  if(resultURL){
    URL.revokeObjectURL(resultURL)
    resultURL=null
    original()
  }
  $('save').removeAttribute('href')
  $('save').hidden=$('result').hidden=$('reset').hidden=true
  $('start').hidden=!!job
}
function settingsChanged(){
  if(job)return
  forgetResult()
  message('error')
  for(const button of $('presets').children){
    const [n,u]=button.textContent.split(' ')
    button.setAttribute('aria-pressed',target()===Number(n)*multipliers[u])
  }
  let note=''
  if(current?.info){
    if(format.value==='auto' && current.file.size<=target() && !mute.checked) note='Already within the limit. Auto will keep your original file.'
    else if(format.value==='jpg' && current.info.ext!=='jpg') note='JPG replaces transparent areas with white.'
    else if(format.value==='png') note='PNG may need smaller dimensions to fit the limit.'
  }
  message('note',note)
}
fields.oninput=settingsChanged
for(const button of $('presets').children) button.onclick=()=>{
  const [n,u]=button.textContent.split(' ')
  amount.value=n
  unit.value=u
  settingsChanged()
}
function clearFile(){
  if(job)return
  generation++
  if(current){
    current.info?.input?.dispose()
    URL.revokeObjectURL(current.url)
    current=null
  }
  file.value=''
  $('preview').replaceChildren()
  $('selected').hidden=$('sound').hidden=true
  mute.checked=false
  $('empty').hidden=false
  drop.classList.remove('loaded')
  $('start').disabled=false
  setFormats()
  settingsChanged()
}
async function loadFile(list,run=false){
  if(!list.length || job)return
  if(list.length>1){message('error','Choose one file at a time.');return}
  const item=list[0]
  const kind=/\.(jpg|jpeg|png|webp)$/i.test(item.name) || /^image\/(jpeg|png|webp)$/.test(item.type)?'image':
    /\.(mp4|mov|webm)$/i.test(item.name) || /^video\/(mp4|webm|quicktime)$/.test(item.type)?'video':null
  if(!kind || !item.size){message('error',item.size?'Use a JPG, PNG, WebP, MP4, MOV or WebM file.':'This file is empty.');return}
  clearFile()
  const ticket=generation, url=URL.createObjectURL(item)
  current={file:item,kind,url}
  $('start').disabled=true
  message('note','Reading file…')
  try{
    const info=await inspect(item,kind,url)
    if(ticket!==generation){info.input?.dispose();return}
    current.info=info
    setFormats(kind)
    original()
    $('empty').hidden=true
    $('selected').hidden=false
    $('sound').hidden=!info.audio
    drop.classList.add('loaded')
    $('start').disabled=false
    settingsChanged()
    if(run) settings.requestSubmit()
  }catch(e){
    if(ticket!==generation)return
    clearFile()
    message('error',e instanceof UserError?e.message:'Could not read this '+kind+'. Check the file or try another format.')
  }
}
function pick(run=false){
  file.value=''
  file.onchange=()=>loadFile(file.files,run)
  file.click()
}
drop.onclick=e=>{if(!current && e.target!==file) pick()}
$('change').onclick=()=>pick()
$('clear').onclick=e=>{e.stopPropagation();clearFile()}
$('reset').onclick=()=>{clearFile();$('browse').focus()}
for(const event of ['dragover','drop'])window.addEventListener(event,e=>e.preventDefault())
drop.ondragover=e=>{e.preventDefault();if(!job)drop.classList.add('drag')}
drop.ondragleave=e=>{if(!drop.contains(e.relatedTarget))drop.classList.remove('drag')}
drop.ondrop=e=>{e.preventDefault();drop.classList.remove('drag');loadFile(e.dataTransfer.files)}
function busy(active){
  fields.disabled=$('change').disabled=$('clear').disabled=active
  $('cancel').hidden=$('progress').hidden=!active
  $('start').hidden=active||!!resultURL
}
function progress(label,p){
  $('stage').textContent=label
  $('percent').textContent=Math.round(p*100)+'%'
  $('progress').querySelector('progress').value=p
}
$('cancel').onclick=()=>job?.abort()
settings.onsubmit=async e=>{
  e.preventDefault()
  if(job)return
  const limit=target()
  if(!Number.isSafeInteger(limit)||limit<1){
    message('error','Enter a positive target size of at least 1 byte.')
    amount.focus()
    return
  }
  if(!current){pick(true);return}
  if(!current.info)return
  const {file:item,info,kind}=current
  const choice=format.value
  job=new AbortController()
  const {signal}=job
  message('error')
  message('note')
  progress('Preparing file',0)
  busy(true)
  $('preview').querySelector('video')?.pause()
  try {
    const keep=choice==='auto' && item.size<=limit && !mute.checked
    const output=keep?{blob:item,width:info.width,height:info.height}:
      kind==='image'?await compressImage(info,limit,choice,signal,progress):
      await compressVideo(info,limit,choice,mute.checked,signal,progress)
    signal.throwIfAborted()
    const {blob,ext}=output
    if(!blob.size||blob.size>limit) throw new UserError('Could not meet this size. Try a larger limit.')
    const filename=keep?item.name:item.name.replace(/\.[^.]+$/,'')+'-sizely.'+ext
    const savings=(1-blob.size/item.size)*100
    resultURL=URL.createObjectURL(blob)
    display(resultURL,filename,blob.size,output)
    $('outsize').textContent=keep?'Already within target':bytes(blob.size)+' · '+ext.toUpperCase()
    $('details').textContent=keep?'Original file kept without changes.':bytes(item.size)+' original · '+(Math.abs(savings)<.05?'Similar size':Number(Math.min(99.9,Math.abs(savings)).toFixed(1))+'% '+(savings>=0?'smaller':'larger'))
    $('save').href=resultURL
    $('save').download=filename
    $('save').hidden=$('result').hidden=$('reset').hidden=false
  }catch(e){
    if(signal.aborted)message('note','Compression canceled. Your original is unchanged.')
    else message('error',e instanceof UserError?e.message:'Could not encode this file. Try another output format or browser.')
  }finally{
    job=null
    busy(false)
  }
}

$('support').onclick=()=>{
  message('copied')
  $('supportPanel').showModal()
}
$('shareTool').onclick=async()=>{
  const url=new URL('/sizely/',location.origin).href
  try {
    await navigator.clipboard.writeText(url)
    message('copied','Link copied.')
  } catch {
    message('copied',url)
  }
}
